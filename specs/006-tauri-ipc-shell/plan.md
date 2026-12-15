# Implementation Plan: Puente Delgado IPC y Shell v2.0 (`006-tauri-ipc-shell`)

**Branch**: `006-tauri-ipc-shell` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/006-tauri-ipc-shell/spec.md` (incluyendo aclaraciones de la sesión `2026-12-15`).

## Summary

Completar la capa de shell de escritorio v2.0 de `markman.md` sobre el puente delgado Tauri (`src-tauri/src/lib.rs`) y el cliente IPC conmutable (`src/services/ipc.ts`) ya existentes para los 12 comandos del contrato:
1. Verificar y cubrir con pruebas la frontera IPC de 12 comandos (`<= 15` líneas/comando, cero `panic!`, evento `vault-changed` seguro ante cambios de bóveda) y su cliente conmutable mock/nativo.
2. Evolucionar `src/App.tsx` y `src/app.css` a un layout tipo Obsidian de 3 paneles redimensionables (`25% | 50% | 25%` inicial, límites `15%–40%` laterales y `>= 25%` centro), con colapso lateral persistido en `.markman/config.json` vía `guardar_config`, vista paralela de 2 notas con seguimiento de panel activo y vistas especiales (Ajustes/Grafo) a ancho central completo.
3. Evolucionar `src/components/sidebar/` con explorador dividido (árbol de carpetas arriba / lista de `.md` directos abajo), soporte de plantillas (`templates_folder` con `{{date}}` y `{{title}}`), Quick Switcher (`Ctrl+O`), Command Palette (`Ctrl+P` con exportación `.html` frontend vía `previsualizar_md` y `window.print()`) y mini calendario de notas diarias montado en el panel derecho de `src/App.tsx` debajo de `BacklinksPanel`.

## Technical Context

**Language/Version**: Rust 2021 (`src-tauri/`), TypeScript 5.8 + React 19 (`src/`)
**Primary Dependencies**: Tauri 2 (`tauri`, `tauri-plugin-dialog`), `@tauri-apps/api`, `@tauri-apps/plugin-dialog`, Vite 6, `node:test` + `tsx`
**Storage**: Delegado 100 % a `vault_core` vía IPC (`abrir_boveda`, `leer_config`, `guardar_config`, etc.); cero acceso directo al disco desde `src/`
**Testing**: `cargo test -p markman-tauri`, `npm run typecheck`, `npm test`, `npm run build`
**Target Platform**: Escritorio multiplataforma Linux / Windows (100 % offline)
**Project Type**: Aplicación de escritorio Tauri + React
**Performance Goals**: Apertura/selección `< 1s` en bóvedas de hasta 1.000 notas (`SC-002`); actualización de búsqueda `< 250ms` tras pausa (`SC-003`); propagación `vault-changed` `< 1s` (`SC-004`)
**Constraints**: `<= 15` líneas efectivas por comando IPC; cero modificaciones fuera de `src-tauri/src/`, `src/components/sidebar/`, `src/services/ipc.ts`, `src/App.tsx` y `src/app.css`; cero caché global de HTML en RAM
**Scale/Scope**: Bóvedas locales de hasta 1.000+ notas; 12 comandos IPC congelados

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Estado Pre-Diseño | Estado Post-Diseño | Evidencia / Cumplimiento |
|---|---|---|---|
| **I. Separación Estricta Core vs. UI** | PASS | PASS | `src-tauri/src/lib.rs` expone 12 comandos de `<= 10` líneas efectivas cada uno, cero lógica de negocio; `src/` solo consume `src/services/ipc.ts`. |
| **II. Aislamiento Zero-Collision** | PASS | PASS | Cero cambios en `crates/vault_core/`, `src/types/contracts.ts`, `src/components/editor/` ni `src/components/backlinks/`. El calendario diario vive en `src/components/sidebar/` y se compone en `src/App.tsx` debajo de `BacklinksPanel`. |
| **III. Arquitectura Híbrida de Tres Capas** | PASS | PASS | I/O y File Watcher encapsulados en `vault_core`/`src-tauri`; UI mantiene solo rutas/metadatos ligeros y estado efímero de vista. |
| **IV. Integridad de Datos y Seguridad** | PASS | PASS | Cero `panic!`/`unwrap()` en comandos IPC; confirmación explícita en `eliminar_nota`; exportación `.html` usa exclusivamente el HTML sanitizado por `previsualizar_md`. |
| **V. Rendimiento y Huella Mínima de RAM** | PASS | PASS | Sin caché global de HTML; plantillas leídas bajo demanda con `leer_nota`; `guardar_config` solo en `pointerup` o toggle de colapso. |
| **VI. Contratos Congelados y Mocks** | PASS | PASS | Paridad de los 12 comandos + `vault-changed` en `MockVaultProvider` y `createTauriIpcClient`; pruebas unitarias y de renderizado automatizadas. |
| **VII. Exclusiones de Alcance Global** | PASS | PASS | 100 % offline; cero plugins de terceros, cero nube, cero colaboración multiusuario, cero soporte móvil. |

## Project Structure

### Documentation (this feature)

```text
specs/006-tauri-ipc-shell/
├── plan.md              # Este plan de implementación
├── research.md          # Decisiones de diseño Phase 0
├── data-model.md        # Modelo de estado y transiciones del shell/sidebar
├── quickstart.md        # Guía de validación ejecutable
├── contracts/
│   └── ipc-and-shell-contracts.md
├── checklists/
│   └── requirements.md
└── tasks.md             # Generado en la siguiente fase (/speckit-tasks)
```

### Source Code (rutas exclusivas permitidas por `FR-001`)

```text
src-tauri/src/
└── lib.rs                                  # Adaptador IPC de 12 comandos + evento vault-changed + tests Rust

src/services/
├── ipc.ts                                  # Cliente IPC conmutable (tauri / mock) para 12 comandos + vault-changed
└── ipc.test.ts                             # Pruebas de contrato y paridad mock vs. Tauri (nuevo/ampliado si aplica)

src/components/sidebar/
├── index.ts                                # Barrel público (Sidebar, DailyCalendar, QuickSwitcher, CommandPalette, modelos)
├── Sidebar.tsx                             # Explorador dividido + diálogo de creación con plantillas + acciones Ajustes/Grafo
├── FolderTree.tsx                          # Partición superior: árbol puro de carpetas (raíz + subcarpetas)
├── FileList.tsx                            # Partición inferior: archivos .md directos de la carpeta seleccionada
├── FileTree.tsx                            # Mantenido/adaptado si alguna prueba previa lo referencia o consolidado limpiamente
├── SearchPanel.tsx                         # Búsqueda global con debounce y descarte de respuestas obsoletas
├── DailyCalendar.tsx                       # Mini calendario mensual de notas diarias (montado en panel derecho de App.tsx)
├── QuickSwitcher.tsx                       # Modal Ctrl+O con búsqueda difusa de notas
├── CommandPalette.tsx                      # Modal Ctrl+P con acciones del shell y exportación HTML/PDF
├── sidebarModel.ts                         # Funciones puras: rutas, errores, applyChange, partición carpetas/archivos, plantillas, fuzzy, calendario
├── sidebar.css                             # Estilos de barra lateral, explorador dividido, calendario y modales
├── sidebarModel.test.ts                    # Pruebas unitarias puras de modelos del sidebar/calendario/plantillas/fuzzy
└── sidebarRender.test.ts                   # Pruebas de renderizado SSR/React de Sidebar y componentes auxiliares

src/
├── App.tsx                                 # Shell v2.0: 3 paneles redimensionables, colapso, split view, shortcuts, tema/config, panel derecho con BacklinksPanel + DailyCalendar
├── app.css                                 # Grid dinámico de 3 paneles, divisores arrastrables, vista paralela, rail derecho y temas
```

> Nota: Para mantener el aislamiento de archivos de `FR-001`, las pruebas puras de utilidades del shell (como clamping de anchos `15%–40%` / `>= 25%`, lógica de `activePane` y generación de HTML exportable) vivirán en módulos dentro de `src/components/sidebar/` (p. ej. `shellLayoutModel.ts` + `shellLayoutModel.test.ts`) e importadas desde `src/App.tsx`, evitando crear archivos adicionales fuera de las rutas exclusivas declaradas en `FR-001`.

## Complexity Tracking

No existen violaciones a la Constitución; no se requieren justificaciones de complejidad excepcional.
