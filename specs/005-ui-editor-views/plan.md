# Implementation Plan: Vistas de Edición/Lectura, Auto-Guardado y Panel de Enlaces (`005-ui-editor-views` v2.0)

**Branch**: `005-ui-editor-views` (evolución sobre `v2-evolution`) | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-ui-editor-views/spec.md`

## Summary

Evolucionar la experiencia principal de lectura y escritura (`src/components/editor/`) y el panel derecho de relaciones (`src/components/backlinks/`) a **markman.md v2.0** consumiendo exclusivamente `src/services/ipc.ts` y `src/types/contracts.ts`. Se reemplaza el `<textarea>` plano y el antiguo modo `split` por **CodeMirror 6** en dos modos (**Live Preview** pragmático con ocultamiento de marcadores fuera del cursor y **Fuente** con sintaxis Markdown estilizada), junto al **Modo Lectura** sobre HTML sanitizado de Rust enriquecido con bloques de código (` ``` ` y `~~~` con barra de lenguaje y botón Copiar), callouts, HTML seguro y carga diferida 100 % offline de **Mermaid** y **KaTeX**. Se integran además: resolución unificada de conflictos optimistas (`VaultError { code: "Conflict" }`) y `vault-changed`, pestañas especiales (`__settings__` para Configuraciones `.markman/` y `__graph__` para Grafo global), **Lector de Propiedades YAML + `#etiquetas`**, exportación cliente a **HTML limpio / PDF** y panel derecho multipestaña (**Backlinks**, **Outline `H1`–`H6`** y **Grafo local**).

## Technical Context

**Language/Version**: TypeScript `7.0.2` (strict mode) + React `19.3.1` sobre Node.js `26.2.0` LTS
**Primary Dependencies**:
- Existentes en `package.json`: `react 19.3.1`, `react-dom 19.3.1`, `vite 8.4.2`, `typescript 7.0.2`.
- Nuevas dependencias de producción locales (100 % offline, aprobadas por `FR-002`, `FR-004`, `FR-005`):
  - CodeMirror 6: `@codemirror/state`, `@codemirror/view`, `@codemirror/language`, `@codemirror/lang-markdown`, `@codemirror/autocomplete`, `@codemirror/search`, `@codemirror/commands`, `@lezer/highlight`
  - Renderizadores diferidos en *Lectura*: `mermaid`, `katex`
**Storage**: N/A en frontend — persistencia 100 % delegada a `src/services/ipc.ts` (`leer_nota`, `guardar_nota`, `crear_nota`, `previsualizar_md`, `leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`, `subscribeVaultChanged`).
**Testing**: `npm run typecheck` (`tsc --noEmit`), `npm run build` (`vite build`), `npm test` (`node --test "src/**/*.test.ts"`), incluyendo suites dedicadas en `src/components/editor/*.test.ts` y `src/components/backlinks/*.test.ts` usando `src/components/editor/tsxTestLoader.mjs` (`vite.transformWithOxc` + `react-dom/server`).
**Target Platform**: Aplicación de escritorio Linux y Windows (WebView Tauri v2)
**Project Type**: Módulos de interfaz React/TypeScript dentro de monorepo Tauri + Rust
**Performance Goals**:
- Latencia por pulsación en CodeMirror 6 (*Live Preview* y *Fuente*): `< 16 ms`, cero llamadas a `previsualizar_md` y cero escrituras en pausas `< 450 ms` (`SC-001`).
- Auto-guardado completo tras pausa de ~500 ms: `< 700 ms` totales, `0` caracteres perdidos o sobrescritos (`SC-002`).
- Rotación entre modos (*Live Preview → Lectura → Fuente*): `< 50 ms` conservando 100 % del borrador (`SC-003`).
**Constraints**:
- Carpetas fuente exclusivas: `src/components/editor/` y `src/components/backlinks/` (cero cambios en `crates/`, `src-tauri/`, `src/types/contracts.ts`, `src/services/ipc.ts`, `src/App.tsx` ni `src/components/sidebar/`; únicamente adición de dependencias aprobadas en `package.json` / `package-lock.json`).
- Compatibilidad retroactiva de props en `EditorView` y `BacklinksPanel` para que `src/App.tsx` actual compile sin modificaciones hasta integrar `006-tauri-ipc-shell`.
- Operación 100 % offline, sin caché global de HTML en RAM (solo el HTML de la nota activa en lectura), sin acceso directo a disco ni lógica de dominio duplicada.
**Scale/Scope**: 2 módulos de componentes públicos desacoplados (`EditorView`, `BacklinksPanel`, más exportación opcional de `GraphView`/`SettingsTab` y constantes `SETTINGS_TAB_ID`/`GRAPH_TAB_ID`), 3 modos de vista (`live`, `preview`, `source`), 3 pestañas en panel derecho (`backlinks`, `outline`, `graph`), 2 pestañas especiales (`__settings__`, `__graph__`), manejo completo de 4 variantes de `ExternalChangeEvent` y 7 códigos de `VaultError` (incluido `Conflict`).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check Status | How `005-ui-editor-views` v2.0 Complies |
|-----------|--------------|-----------------------------------------|
| **I. Separación Estricta Core vs. UI** | PASS | Toda persistencia, parsing de wikilinks/YAML/etiquetas, renderizado Markdown sanitizado y grafo viven en `vault_core` vía `src/services/ipc.ts`. CodeMirror solo aplica decoraciones visuales efímeras sobre el texto de la nota activa. |
| **II. Aislamiento *Zero-Collision*** | PASS | Todo el código fuente reside exclusivamente en `src/components/editor/` y `src/components/backlinks/`. No se modifican `crates/`, `src-tauri/`, `src/types/contracts.ts`, `src/services/ipc.ts` ni `src/App.tsx`. |
| **III. Arquitectura Híbrida de 3 Capas** | PASS | La UI mantiene únicamente estado visual efímero de la nota activa; toda verdad persistente y derivada (propiedades, etiquetas, backlinks, grafo, configuración `.markman/`) proviene de `ipc.ts`. |
| **IV. Integridad y Seguridad** | PASS | *Modo Lectura* renderiza exclusivamente HTML sanitizado por Rust; Mermaid opera con `securityLevel: "strict"`; todos los `<a>` se interceptan con `preventDefault()`; `VaultError { code: "Conflict" }` activa resolución explícita sin pisar el disco; `FR-008` cancela navegación si falla el flush. |
| **V. Rendimiento y Huella Mínima de RAM** | PASS | Cero caché global de HTML en RAM (`openTabs` almacena solo rutas/IDs); `mermaid` y `katex` se cargan con `import()` dinámico solo cuando la nota contiene `data-diagram="mermaid"` o `data-math`. |
| **VI. Contratos y Pruebas Paralelas** | PASS | Respeta al 100 % el contrato congelado `contracts.ts` / `ipc.ts` (incluidos `expected_revision`, `properties`, `tags`, `VaultConfig`, `ThemeDefinition`, `VaultGraphSnapshot`) y provee pruebas automatizadas sobre mocks. |
| **VII. Exclusiones de Alcance Global** | PASS | Constitución v2.0.0 autoriza explícitamente *Live Preview* en línea sobre Markdown crudo; cero plugins de terceros, cero nube, cero colaboración multiusuario y cero soporte móvil. |

*Post-Design Re-check*: Todos los artefactos de Fase 1 ([data-model.md](./data-model.md), [contracts/component-contracts.md](./contracts/component-contracts.md), [quickstart.md](./quickstart.md)) verifican cumplimiento integral de los Principios I–VII y de las 5 clarificaciones de la sesión `2026-12-15`.

## Project Structure

### Documentation (this feature)

```text
specs/005-ui-editor-views/
├── plan.md                             # Este archivo (/speckit-plan)
├── research.md                         # Decisiones técnicas v2.0 (Fase 0)
├── data-model.md                       # Entidades de estado local y transiciones v2.0 (Fase 1)
├── quickstart.md                       # Guía ejecutable de validación v2.0 (Fase 1)
├── contracts/
│   └── component-contracts.md          # Props/callbacks públicos, contratos HTML 003 y tokens --mm-*
└── tasks.md                            # Desglose de tareas (/speckit-tasks)
```

### Source Code (exclusivo de `005-ui-editor-views`)

```text
src/
└── components/
    ├── editor/
    │   ├── index.ts                    # Exportaciones públicas (EditorView, EditorViewProps, EditorViewHandle, EditorViewMode, special tabs)
    │   ├── specialTabs.ts              # Constantes SETTINGS_TAB_ID ("__settings__"), GRAPH_TAB_ID ("__graph__") y helpers
    │   ├── editorSession.ts            # Máquina de estados pura: modos live/preview/source, debounce 500ms,
    │   │                               # optimistic locking (Conflict), ExternalChangeEvent y flush FR-008
    │   ├── useEditorSession.ts         # Hook React 19 conectado a editorSession + suscripción vault-changed
    │   ├── cmExtensions.ts             # Extensiones puras CodeMirror 6: Live Preview pragmático, Fuente estilizada,
    │   │                               # autocompletado [[wikilinks]] y búsqueda interna Ctrl+F
    │   ├── MarkdownCodeMirror.tsx      # Lienzo CodeMirror 6 (reemplaza MarkdownTextarea.tsx)
    │   ├── MarkdownPreview.tsx         # Visor HTML sanitizado, delegación <a>, scroll #seccion, barra de código + Copiar,
    │   │                               # carga diferida 100% offline de Mermaid y KaTeX con fallback silencioso
    │   ├── PropertiesHeader.tsx        # Panel colapsable de propiedades YAML y chips #etiquetas (onSelectTag)
    │   ├── SettingsTab.tsx             # Pestaña __settings__: fuente, tamaño, temas JSON, daily/templates folders (.markman/)
    │   ├── themeRuntime.ts             # Aplicación en vivo de tokens --mm-* y tipografía sobre :root
    │   ├── noteExport.ts               # Exportación cliente: HTML autocontenido (Blob) + disparo PDF (window.print)
    │   ├── wikilinkDom.ts              # Clasificación de clics en <a> (contrato 003) y búsqueda de encabezados #seccion
    │   ├── EditorToolbar.tsx           # Barra superior (38px): pestañas de notas + pestañas especiales + controles laterales
    │   ├── ExternalConflictBanner.tsx  # Aviso no intrusivo para Modified / Conflict / Renamed / Deleted y notices
    │   ├── EditorStatusBar.tsx         # Indicador discreto (estado persistencia, palabras/chars, botones Exportar HTML/PDF)
    │   ├── EditorView.tsx              # Composición principal: botón flotante cíclico (Live → Lectura → Fuente),
    │   │                               # PropertiesHeader, MarkdownCodeMirror, MarkdownPreview, SettingsTab y GraphView global
    │   ├── editor.css                  # Tokens --mm-*, estilos Live Preview/Fuente, Lectura, bloques código/callouts, @media print
    │   ├── tsxTestLoader.mjs           # Hook local node:module (vite.transformWithOxc + stub .css) para node --test
    │   ├── editorSession.test.ts       # Pruebas máquina de estados (live/preview/source, Conflict, vault-changed, FR-008)
    │   ├── editorRevision.test.ts      # Pruebas de revisión optimista y resolución de conflictos
    │   ├── wikilinkDom.test.ts         # Pruebas contrato HTML 003, preventDefault, #seccion, exportación y render JSX
    │   └── editorV2.test.ts            # Pruebas de cmExtensions (Live Preview/autocompletado), themeRuntime, PropertiesHeader, SettingsTab
    └── backlinks/
        ├── index.ts                    # Exportaciones públicas (BacklinksPanel, BacklinksPanelProps, GraphView, GraphViewProps)
        ├── backlinksModel.ts           # Transformación pura de rutas a BacklinkDisplayItem
        ├── outlineModel.ts             # Extracción pura de encabezados H1–H6 desde Markdown (ignorando bloques cercados/frontmatter)
        ├── graphLayout.ts              # Simulación determinista ligera de posiciones (nodos note/tag, aristas, resaltado vecino)
        ├── GraphView.tsx               # Grafo interactivo SVG reutilizable (modo local en panel derecho y modo global en __graph__)
        ├── BacklinksPanel.tsx          # Panel derecho multipestaña (38px header): Backlinks/Rotos, Outline H1–H6, Grafo local y Búsqueda
        ├── backlinks.css               # Estilos panel derecho multipestaña, Outline y Grafo con tokens --mm-*
        └── backlinks.test.ts           # Pruebas unitarias de backlinksModel, outlineModel, graphLayout y render JSX
    └── icons/
        └── UiIcon.tsx                  # Catálogo de iconos Nerd Fonts (14–16px) con detección en cliente y fallback SVG
```

**Structure Decision**: Todo el código de implementación y pruebas se mantiene confinado a `src/components/editor/`, `src/components/backlinks/`, `src/components/sidebar/`, `src/components/icons/` y `src/App.tsx`. `GraphView.tsx` vive en `src/components/backlinks/` y es importado por `EditorView.tsx` para renderizar la pestaña especial `__graph__`. Para *Live Preview*, las decoraciones multilínea (`block: true`) de código cercado, Mermaid, tablas (envueltas en `.mm-table-scroll` con expansión simétrica hasta `calc(100cqi - 48px)` y `scroll-snap-type: x proximity`) y frontmatter colapsado fuera de foco se proveen mediante un `StateField<DecorationSet>` en `cmExtensions.ts`, junto con listas anidadas por clase de nivel (`mm-cm-list-level-0..5` a `1.5em` por nivel igualando a `.mm-preview ul`), líneas de continuación indentadas (`detectListContinuation`) y protección del `*` inicial. `EditorStatusBar.tsx` mantiene contraídos por defecto los contadores de propiedades y etiquetas, y `PropertiesHeader.tsx` permanece contraído por defecto en todos los modos (desplegable bajo demanda). `graphLayout.ts` usa un layout determinista de fuerzas para el grafo global con `viewBox` dinámico en `GraphView.tsx`, zoom centrado hasta `6x`, `computeVisualNodeRadius` y `computeVisualEdgeWidth` para reducir nodos y aristas al acercar manteniendo intacta la fuente de etiquetas. `themeRuntime.ts` mapea tanto tokens `--mm-*` como tokens semánticos de presets Rust (`--bg-primary`, `--text-primary`, etc.) y `shellLayoutModel.ts` garantiza enteros `u8` que suman `100`.

## Complexity Tracking

> Sin violaciones en Constitution Check — sección no requerida.
