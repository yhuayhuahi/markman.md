# Implementation Plan: Vistas de Edición/Lectura, Auto-Guardado y Panel de Enlaces (`005-ui-editor-views`)

**Branch**: `005-ui-editor-views` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-ui-editor-views/spec.md`

## Summary

Implementar la experiencia principal de lectura y escritura de notas en Markdown (`src/components/editor/`) y el panel de relaciones de la nota activa (`src/components/backlinks/`) consumiendo exclusivamente `src/services/ipc.ts` y `src/types/contracts.ts` (operando sobre los mocks congelados de `001-core-foundation` y el contrato HTML real de `003-markdown-and-links`). La arquitectura separa toda la lógica reactiva —sesión de edición, doble *debounce* (120 ms para `previsualizar_md` en Vista Dividida y 500 ms para `guardar_nota`), guardas anti-carreras por versión/época, gestión completa de `ExternalChangeEvent` (`Modified`, `Renamed`, `Deleted` y refresco silencioso de relaciones) y *flush* seguro al navegar— en controladores TypeScript puros probables con `node --test`, sobre los que se montan componentes React 19 con estética estilo Obsidian y paleta cómoda oscura (One Dark Pro / Gemini Chat), incluyendo barra de estado discreta en la esquina inferior derecha.

## Technical Context

**Language/Version**: TypeScript `7.0.2` (strict mode) + React `19.3.1` sobre Node.js `26.2.0` LTS (fijado en `.nvmrc` y `package.json`)
**Primary Dependencies**: Exclusivamente las ya presentes en `package.json` (`react 19.3.1`, `react-dom 19.3.1`, `vite 8.4.2`, `typescript 7.0.2`); **0 dependencias nuevas** y **0 cambios en `package.json`** (`FR-001`, `SC-006`)
**Storage**: N/A en frontend — persistencia delegada 100 % a `src/services/ipc.ts` (`leer_nota`, `guardar_nota`, `crear_nota`, `previsualizar_md`, `subscribeVaultChanged`)
**Testing**: `npm run typecheck` (`tsc --noEmit`), `npm run build` (`vite build`), `npm test` (`src/services/ipc.test.ts`), y pruebas dedicadas de `005` con `node --test src/components/editor/*.test.ts src/components/backlinks/*.test.ts` (incluyendo un *loader hook* local `src/components/editor/tsxTestLoader.mjs` basado en `vite.transformWithOxc` + `node:module` `register` para transpilar `.tsx` y omitir `.css` al verificar marcado JSX con `react-dom/server` `renderToStaticMarkup`, sin tocar `package.json`)
**Target Platform**: Aplicación de escritorio Linux y Windows (WebView Tauri v2)
**Project Type**: Módulo de interfaz React/TypeScript dentro de monorepo Tauri + Rust
**Performance Goals**: Vista previa HTML en Vista Dividida `< 200 ms` tras dejar de teclear (`SC-001`, debounce 120 ms); auto-guardado completo `< 700 ms` tras pausa de 500 ms (`SC-002`); conmutación entre los 3 modos `< 50 ms` (`SC-003`)
**Constraints**:
- Carpetas exclusivas: `src/components/editor/` y `src/components/backlinks/` (0 archivos modificados fuera de ellas).
- Prohibido implementar WYSIWYG / Live Preview híbrido en línea (Principio VII).
- Prohibido renderizar HTML sin sanitizar o acceder a archivos locales desde el frontend (Principios I y IV).
- Prohibido cachear HTML de toda la bóveda en RAM (Principio V: solo el HTML de la nota activa).
**Scale/Scope**: 2 módulos de componentes públicos desacoplados (`EditorView` y `BacklinksPanel`), 3 modos de vista (`edit`, `preview`, `split`), 4 variantes de `ExternalChangeEvent`, 6 códigos de `VaultError` manejados sin bloqueo.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check Status | How `005-ui-editor-views` Complies |
|-----------|--------------|------------------------------------|
| **I. Separación Estricta Core vs. UI** | PASS | La UI no contiene lógica de dominio (ni parsing Markdown ni resolución de rutas ni acceso a disco); consume únicamente `src/services/ipc.ts` y `src/types/contracts.ts`. |
| **II. Aislamiento *Zero-Collision*** | PASS | Todo el código reside estrictamente en `src/components/editor/` y `src/components/backlinks/`, sin modificar `crates/`, `src-tauri/`, `src/services/ipc.ts`, `src/types/contracts.ts`, `src/App.tsx` ni `src/components/sidebar/`. |
| **III. Arquitectura Híbrida de 3 Capas** | PASS | El renderizado HTML y resolución de enlaces se invocan vía `previsualizar_md` / `leer_nota` / `guardar_nota`; el frontend solo mantiene estado visual efímero de la nota activa. |
| **IV. Integridad y Seguridad** | PASS | Renderiza exclusivamente HTML sanitizado provisto por IPC, intercepta con `preventDefault()` todos los `<a>` (incluidos enlaces externos), maneja `VaultError` sin perder borradores y cancela navegación si falla el guardado saliente (`FR-008`). |
| **V. Rendimiento y Huella Mínima de RAM** | PASS | Solo mantiene en memoria el `NoteDocument` y `previewHtml` de la única nota abierta actualmente; cero caché global de HTML de la bóveda. |
| **VI. Contratos y Pruebas Paralelas** | PASS | Opera al 100 % contra los mocks congelados de `src/services/ipc.ts` y el contrato HTML verificado de `003`; incluye suite automatizada de lógica y renderizado sin alterar contratos congelados. |
| **VII. Exclusiones de Alcance Global** | PASS | Implementa estrictamente 3 modos separados (Edición en `<textarea>` Markdown puro, Lectura HTML y Vista Dividida); cero WYSIWYG/Live Preview en línea, plugins, nube, colaboración ni soporte móvil. |

*Post-Design Re-check*: Todos los artefactos de Fase 1 (`data-model.md`, `contracts/component-contracts.md`, `quickstart.md`) mantienen cumplimiento 100 % de los Principios I–VII y de las 4 clarificaciones de la sesión `2026-12-13`.

## Project Structure

### Documentation (this feature)

```text
specs/005-ui-editor-views/
├── plan.md                             # Este archivo (/speckit-plan)
├── research.md                         # Decisiones técnicas y visuales (Fase 0)
├── data-model.md                       # Entidades de estado local y transiciones (Fase 1)
├── quickstart.md                       # Guía ejecutable de validación (Fase 1)
├── contracts/
│   └── component-contracts.md          # Props/callbacks públicos, contratos consumidos y tokens CSS
└── tasks.md                            # Desglose de tareas (/speckit-tasks — T001–T027)
```

### Source Code (exclusivo de `005-ui-editor-views`)

```text
src/
└── components/
    ├── editor/
    │   ├── index.ts                    # Exportaciones públicas (EditorView, tipos de props/estado)
    │   ├── editorSession.ts            # Máquina de estados pura + controlador de doble debounce,
    │   │                               # guardas de versión/época, ExternalChangeEvent y flush FR-008
    │   ├── wikilinkDom.ts              # Clasificación de clics en <a> (contrato 003) y búsqueda
    │   │                               # de encabezados por texto normalizado para #seccion
    │   ├── useEditorSession.ts         # Hook React 19 que conecta editorSession con suscripción vault-changed
    │   ├── EditorToolbar.tsx           # Barra superior (38px) con pestañas de notas abiertas y botones opcionales de expansión lateral
    │   ├── ExternalConflictBanner.tsx  # Aviso no intrusivo para Modified / Renamed / Deleted y notices
    │   ├── MarkdownTextarea.tsx        # Lienzo Markdown puro ergonómico (Tab 2 espacios, foco estable)
    │   ├── MarkdownPreview.tsx         # Visor HTML sanitizado, delegación de clics y scroll #seccion
    │   ├── EditorStatusBar.tsx         # Indicador discreto en esquina inferior derecha (estado + palabras/chars)
    │   ├── EditorView.tsx              # Composición principal (incluye botón flotante cíclico de 3 modos y estado vacío)
    │   ├── editor.css                  # Estilos Obsidian + paleta One Dark Pro / Gemini Chat con tokens --mm-* y scrollbars oscuros
    │   ├── tsxTestLoader.mjs           # Hook local node:module (vite.transformWithOxc + stub .css) para node --test
    │   ├── editorSession.test.ts       # Pruebas unitarias/integración (doble debounce, carreras, vault-changed, FR-008)
    │   └── wikilinkDom.test.ts         # Pruebas de contrato HTML 003, preventDefault, #seccion y renderizado JSX
    └── backlinks/
        ├── index.ts                    # Exportaciones públicas (BacklinksPanel, BacklinksPanelProps)
        ├── backlinksModel.ts           # Transformación pura de rutas a BacklinkDisplayItem (título + carpeta)
        ├── BacklinksPanel.tsx          # Panel lateral derecho: cabecera colapsable (38px), Backlinks entrantes + Enlaces rotos + estados vacíos
        ├── backlinks.css               # Estilos panel derecho con tokens --mm-* coherentes con editor.css y scrollbars oscuros
        └── backlinks.test.ts           # Pruebas unitarias de modelo y renderizado JSX (listas, vacíos, clics)
```

**Structure Decision**: Todo el código de implementación y pruebas se confina estrictamente a `src/components/editor/` y `src/components/backlinks/` (`FR-001`, `SC-006`). El árbol de archivos lateral izquierdo (estilo *File Tree Alternative* de Obsidian mostrado en la captura de referencia) pertenece a `src/components/sidebar/` dentro de `006-tauri-ipc-shell`, por lo que no se crea aquí; los tokens CSS `--mm-*` quedan documentados en [component-contracts.md](./contracts/component-contracts.md) para reutilizarse al implementar `006`.

## Complexity Tracking

> Sin violaciones en Constitution Check — sección no requerida.
