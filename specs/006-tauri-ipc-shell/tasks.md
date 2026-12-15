---

description: "Task list for feature 006-tauri-ipc-shell implementation"
---

# Tasks: Puente Delgado IPC y Shell v2.0 (`006-tauri-ipc-shell`)

**Input**: Design documents from `/specs/006-tauri-ipc-shell/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/ipc-and-shell-contracts.md`, `quickstart.md`

**Tests**: Se incluyen tareas de prueba unitaria, de contrato y de renderizado conforme al Principio VI de la Constitución y `quickstart.md`.

**Organization**: Las tareas están agrupadas por User Story en orden de prioridad (`P1 → P2 → P3`) para permitir implementación y validación incremental respetando estrictamente `FR-001` (rutas exclusivas: `src-tauri/src/`, `src/components/sidebar/`, `src/services/ipc.ts`, `src/App.tsx`, `src/app.css`).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Puede ejecutarse en paralelo (archivos distintos, sin dependencias sobre tareas incompletas)
- **[Story]**: Historia de usuario a la que pertenece (`[US1]`, `[US2]`, `[US3]`, `[US4]`)
- Cada tarea incluye rutas exactas de archivos y citas explícitas a `data-model.md` (`Entity.field`) donde aplican restricciones.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Verificación de línea base del entorno y cumplimiento de fronteras antes de modificar código.

- [X] T001 Verificar compilación y pruebas base actuales de `src-tauri/src/lib.rs`, `src/services/ipc.ts` y `src/components/sidebar/` mediante `cargo test -p markman-tauri`, `npm run typecheck` y `npm test`
- [X] T002 [P] Auditar aislamiento Zero-Collision y contratos en `src/components/sidebar/index.ts`, `src/components/editor/index.ts` y `src/components/backlinks/index.ts` para confirmar que `src/App.tsx` solo consuma barrels públicos sin modificar carpetas hermanas

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Utilidades puras y modelos compartidos del shell/sidebar que todas las historias de usuario consumen.

**⚠️ CRITICAL**: Ninguna implementación de historias de usuario avanzadas debe iniciar hasta completar los modelos base.

- [X] T003 Implementar funciones puras de partición de carpetas/archivos, descubrimiento de plantillas (`templates_folder`), sustitución de `{{date}}` y `{{title}}`, extracción de rutas planas y fechas de notas diarias en `src/components/sidebar/sidebarModel.ts` (citando `SplitExplorerState.directFiles`, `SplitExplorerState.availableTemplates` y `DailyCalendarState.existingDates` en `specs/006-tauri-ipc-shell/data-model.md`)
- [X] T004 [P] Crear modelo puro de layout redimensionable, clamping de anchos, gestión de panes paralelos y exportación HTML autocontenida en `src/components/sidebar/shellLayoutModel.ts` (citando `ShellState.layoutWidths`, `ShellState.collapsedPanels`, `ShellState.splitOpen`, `ShellState.activePane`, `ShellState.specialView`, `PaneState.tabs`, `PaneState.selection`, `PaneState.document` y `PaneState.draft` en `specs/006-tauri-ipc-shell/data-model.md`)
- [X] T005 [P] Crear utilidad pura de búsqueda difusa (*subsequence scoring*) y tipado de comandos en `src/components/sidebar/commandModel.ts` (citando `FuzzyMatchResult` y `ShellCommand.id`, `ShellCommand.label`, `ShellCommand.shortcut`, `ShellCommand.disabled`, `ShellCommand.run` en `specs/006-tauri-ipc-shell/data-model.md`)

**Checkpoint**: Modelos puros listos y compilando; las historias de usuario pueden avanzar en paralelo o secuencialmente.

---

## Phase 3: User Story 1 - Selección de Bóveda, Árbol Navegable Reactivo y Gestión de Notas (Priority: P1) 🎯 MVP

**Goal**: Garantizar apertura de bóveda con selector nativo/simulado, árbol reactivo ante `vault-changed` preservando carpetas expandidas, y creación/renombrado/eliminación con confirmación y manejo claro de todos los `VaultError`.

**Independent Test**: Montar `src/components/sidebar/Sidebar.tsx` contra `src/services/ipc.ts` (modo simulado y nativo) verificando apertura/cancelación de carpeta, CRUD de notas con confirmación explícita en borrado, normalización `.md`, mensajes legibles para todos los `VaultError` (incluido `Conflict`) y refresco reactivo vía `vault-changed`.

### Tests for User Story 1

- [X] T006 [P] [US1] Ampliar pruebas unitarias de `toNotePath`, `applyChange`, preservación de `expandedFolders`, traducción de las 7 variantes de `VaultError` y prueba sintética de rendimiento (`SC-002`: partición/extracción de rutas sobre un árbol de 1.000 notas en `< 1000ms`) en `src/components/sidebar/sidebarModel.test.ts`

### Implementation for User Story 1

- [X] T007 [US1] Actualizar `src/components/sidebar/Sidebar.tsx` para exponer las props desacopladas del contrato (`vaultTree`, `templatesFolder`, `onTreeChange`, `onOpenSettings`, `onOpenGraph`, `onCollapse` en `specs/006-tauri-ipc-shell/contracts/ipc-and-shell-contracts.md`), mantener confirmación explícita de borrado y propagar cambios del árbol y eventos `vault-changed` al shell
- [X] T008 [US1] Verificar manejo limpio de cancelación del selector de carpeta, deselección/renombrado de nota activa y recuperación ante `VaultError` sin perder foco en el diálogo dentro de `src/components/sidebar/Sidebar.tsx`

**Checkpoint**: User Story 1 (MVP) funcional y verificable de forma independiente.

---

## Phase 4: User Story 2 - Puente Delgado de Escritorio y Cliente de Comunicación Conmutable (Priority: P2)

**Goal**: Asegurar paridad total de los 12 comandos IPC + evento `vault-changed` entre el adaptador Rust (`src-tauri/src/lib.rs`) y el cliente conmutable mock/tauri (`src/services/ipc.ts`), cumpliendo `<= 15` líneas efectivas por comando y cero `panic!`.

**Independent Test**: Ejecutar pruebas de contrato sobre los 12 comandos y `subscribeVaultChanged` en `MockVaultProvider` y `createTauriIpcClient`, y auditar `src-tauri/src/lib.rs` con `cargo test -p markman-tauri` comprobando `<= 15` líneas efectivas por comando, concurrencia segura y desconexión limpia al cambiar de bóveda.

### Tests for User Story 2

- [X] T009 [P] [US2] Añadir/ampliar pruebas de paridad de los 12 comandos (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo` incluidos), normalización de `VaultError` y suscripción `vault-changed` en ambos transportes dentro de `src/services/ipc.test.ts` (citando `VaultIpcClient` y `IPC_MODE` en `specs/006-tauri-ipc-shell/data-model.md`)
- [X] T010 [P] [US2] Añadir prueba unitaria en `src-tauri/src/lib.rs` que verifique el límite constitucional de `AppState.0` (`specs/006-tauri-ipc-shell/data-model.md`), manejo de errores tipados sin `panic!` y comportamiento seguro ante cambio de generación en `forward_vault_events`

### Implementation for User Story 2

- [X] T011 [US2] Auditar y ajustar (si se detecta alguna desviación de firma o manejo de error) los 12 comandos `#[tauri::command(rename_all = "snake_case")]` y el reenvío de `vault-changed` sobre `AppState.0` (`specs/006-tauri-ipc-shell/data-model.md`) en `src-tauri/src/lib.rs`, verificando `<= 15` líneas efectivas por comando y ausencia de `panic!`/`unwrap()`/`expect()`
- [X] T012 [US2] Verificar en `src/services/ipc.ts` que `VaultIpcClient` e `IPC_MODE` (`specs/006-tauri-ipc-shell/data-model.md`) conserven paridad total de los 12 comandos y `subscribeVaultChanged`, que `MockVaultProvider` incluya datos realistas para plantillas/notas diarias/temas y que `createTauriIpcClient` normalice todo error de transporte a `VaultError` sin alterar ninguna firma pública

**Checkpoint**: Puente IPC de 12 comandos y cliente conmutable 100 % verificados en ambos modos.

---

## Phase 5: User Story 4 - Layout Tipo Obsidian, Explorador Dividido, Plantillas, Calendario y Navegación Rápida (Priority: P2)

**Goal**: Entregar la experiencia completa de shell v2.0: layout de 3 paneles redimensionables y contraíbles persistido en `.markman/config.json`, vista paralela de 2 notas con panel activo y vistas especiales a ancho completo, explorador dividido + plantillas, mini calendario diario en el panel derecho debajo de backlinks/enlaces rotos, Quick Switcher (`Ctrl+O`) y Command Palette (`Ctrl+P` con exportación `.html` / `window.print()`).

**Independent Test**: Montar `App.tsx` + `Sidebar.tsx` + `DailyCalendar.tsx` + `QuickSwitcher.tsx` + `CommandPalette.tsx` en modo simulado, verificar arrastre con límites `15%–40%` / `>= 25%` y persistencia en `pointerup`, colapso lateral, vista paralela con foco de panel activo, explorador dividido con plantillas (`{{date}}`, `{{title}}`), creación de nota diaria en 1 clic desde el panel derecho y modales `Ctrl+O` / `Ctrl+P`.

### Tests for User Story 4

- [X] T013 [P] [US4] Crear pruebas unitarias de clamping de anchos (`15%–40%` laterales, `>= 25%` centro), transiciones de `activePane`/`splitOpen`/`specialView` y generación de HTML autocontenido en `src/components/sidebar/shellLayoutModel.test.ts`
- [X] T014 [P] [US4] Crear pruebas unitarias de búsqueda difusa (`fuzzyMatchPaths`) y filtrado de comandos en `src/components/sidebar/commandModel.test.ts`
- [X] T015 [P] [US4] Ampliar pruebas de renderizado en `src/components/sidebar/sidebarRender.test.ts` cubriendo explorador dividido (carpetas arriba / archivos directos abajo), selector de plantillas (con y sin `templates_folder`), `DailyCalendar`, `QuickSwitcher` y `CommandPalette`

### Implementation for User Story 4

- [X] T016 [P] [US4] Crear componente de partición superior de árbol puro de carpetas en `src/components/sidebar/FolderTree.tsx` (citando `SplitExplorerState.expandedFolders` y `SplitExplorerState.selectedFolder` en `specs/006-tauri-ipc-shell/data-model.md`)
- [X] T017 [P] [US4] Crear componente de partición inferior de archivos `.md` directos de la carpeta seleccionada (con acciones abrir, renombrar y eliminar) en `src/components/sidebar/FileList.tsx` (citando `SplitExplorerState.directFiles` en `specs/006-tauri-ipc-shell/data-model.md`)
- [X] T018 [P] [US4] Crear componente `DailyCalendar` mensual con marcas de días existentes y apertura/creación en 1 clic en `src/components/sidebar/DailyCalendar.tsx` (citando `DailyCalendarState.viewYear`, `DailyCalendarState.viewMonth` y `DailyCalendarState.existingDates` en `specs/006-tauri-ipc-shell/data-model.md`)
- [X] T019 [P] [US4] Crear modal `QuickSwitcher` (`Ctrl+O`) con búsqueda difusa y navegación por teclado en `src/components/sidebar/QuickSwitcher.tsx`
- [X] T020 [P] [US4] Crear modal `CommandPalette` (`Ctrl+P`) con filtrado y ejecución de `ShellCommand` en `src/components/sidebar/CommandPalette.tsx`
- [X] T021 [US4] Integrar `FolderTree`, `FileList`, selector condicional de plantillas (`templates_folder` con reemplazo `{{date}}` y `{{title}}` usando `leer_nota` + `crear_nota`) y botones de Ajustes/Grafo/Colapso en `src/components/sidebar/Sidebar.tsx` (citando `SplitExplorerState.availableTemplates` y `SplitExplorerState.dialog` en `specs/006-tauri-ipc-shell/data-model.md`), manteniendo `FileTree.tsx` exportado para retrocompatibilidad y actualizando los re-exports públicos en `src/components/sidebar/index.ts`
- [X] T022 [US4] Estilizar explorador dividido, selector de plantillas, `DailyCalendar`, `QuickSwitcher` y `CommandPalette` usando tokens CSS `--mm-*` en `src/components/sidebar/sidebar.css`
- [X] T023 [US4] Implementar el shell v2.0 completo en `src/App.tsx`: carga inicial de `leer_config` y `listar_temas` con `applyThemeAndConfig`, 3 paneles redimensionables por arrastre (`pointermove`/`pointerup` → `guardar_config`), colapso lateral inmediato, vista paralela de 2 `EditorView` con `activePane`, vistas especiales (`SETTINGS_TAB_ID`/`GRAPH_TAB_ID`) a ancho completo, panel derecho con `BacklinksPanel` arriba y `DailyCalendar` debajo, atajos globales `Ctrl+O`/`Ctrl+P`, exportación `.html` vía `previsualizar_md` e impresión `window.print()` (citando `ShellState.vaultTree`, `ShellState.vaultConfig`, `ShellState.themes`, `ShellState.layoutWidths`, `ShellState.collapsedPanels`, `ShellState.splitOpen`, `ShellState.activePane`, `ShellState.specialView` y `ShellState.overlay` en `specs/006-tauri-ipc-shell/data-model.md`)
- [X] T024 [US4] Actualizar estilos del layout de 3 paneles redimensionables, divisores arrastrables, vista paralela, rail derecho (`BacklinksPanel` + `DailyCalendar`) y estados colapsados en `src/app.css`

**Checkpoint**: Shell v2.0 completo, redimensionable, persistido y con todas las herramientas de productividad operativas.

---

## Phase 6: User Story 3 - Barra de Búsqueda Global Instantánea con Contexto (Priority: P3)

**Goal**: Garantizar búsqueda global reactiva en la barra lateral con debounce (~200 ms), descarte de respuestas fuera de orden, estado "sin resultados", navegación por teclado/clic hacia el panel activo y limpieza automática al cambiar de bóveda.

**Independent Test**: Introducir consultas rápidas en `src/components/sidebar/SearchPanel.tsx` contra `src/services/ipc.ts`, verificando debounce, descarte de tickets obsoletos, presentación de título/ruta/fragmento de `SearchHit`, estado vacío y apertura en el panel activo al seleccionar con clic o teclado.

### Implementation for User Story 3

- [X] T025 [US3] Revisar y reforzar `src/components/sidebar/SearchPanel.tsx` para asegurar soporte de selección por teclado (`ArrowDown`/`ArrowUp`/`Enter`/`Escape`), estado explícito de "sin resultados", descarte de respuestas fuera de orden y limpieza al vaciar o cambiar de bóveda
- [X] T026 [P] [US3] Añadir cobertura de pruebas para búsqueda global (debounce, descarte de respuestas obsoletas y renderizado de `SearchHit` / estado vacío) en `src/components/sidebar/sidebarRender.test.ts`

**Checkpoint**: Búsqueda global verificada y completamente integrada con el shell y el panel activo.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Validación integral de calidad, seguridad, aislamiento Zero-Collision y cumplimiento de `quickstart.md`.

- [X] T027 Verificar aislamiento estricto de archivos (`git status` / `git diff --name-only`) confirmando 0 cambios fuera de `src-tauri/src/`, `src/components/sidebar/`, `src/services/ipc.ts`, `src/services/ipc.test.ts`, `src/App.tsx` y `src/app.css` (`FR-001`, `SC-006`)
- [X] T028 Ejecutar suite completa de validación de `specs/006-tauri-ipc-shell/quickstart.md`: `cargo test -p markman-tauri`, `cargo test -p vault_core`, `npm run typecheck`, `npm test` y `npm run build`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Sin dependencias; inicia de inmediato.
- **Foundational (Phase 2)**: Depende de Phase 1; BLOQUEA las historias de usuario que consumen los modelos puros (`sidebarModel.ts`, `shellLayoutModel.ts`, `commandModel.ts`).
- **User Story 1 (Phase 3 - P1)**, **User Story 2 (Phase 4 - P2)**, **User Story 4 (Phase 5 - P2)** y **User Story 3 (Phase 6 - P3)**: Todas dependen de Phase 2.
  - Orden recomendado en un solo agente: `Phase 2 → US2 (P2 IPC audit) → US1 (P1 Sidebar base) → US4 (P2 Shell/Split/Calendar/Overlays) → US3 (P3 Search polish) → Phase 7`.
- **Polish (Phase 7)**: Depende de la finalización de todas las historias de usuario.

### Parallel Opportunities

- **Phase 2**: `T003`, `T004` y `T005` operan en archivos distintos y pueden ejecutarse en paralelo.
- **Phase 4 (US2)**: `T009` (`src/services/ipc.test.ts`) y `T010` (`src-tauri/src/lib.rs`) pueden ejecutarse en paralelo.
- **Phase 5 (US4)**:
  - Tests: `T013`, `T014` y `T015` pueden escribirse en paralelo.
  - Componentes independientes: `T016` (`FolderTree.tsx`), `T017` (`FileList.tsx`), `T018` (`DailyCalendar.tsx`), `T019` (`QuickSwitcher.tsx`) y `T020` (`CommandPalette.tsx`) pueden implementarse en paralelo antes de ensamblar `T021` (`Sidebar.tsx`) y `T023` (`App.tsx`).

---

## Parallel Example: User Story 4

```text
# Componentes UI independientes de US4 en paralelo:
T016 [P] [US4] FolderTree.tsx
T017 [P] [US4] FileList.tsx
T018 [P] [US4] DailyCalendar.tsx
T019 [P] [US4] QuickSwitcher.tsx
T020 [P] [US4] CommandPalette.tsx

# Luego ensamblaje secuencial:
T021 [US4] Sidebar.tsx + index.ts
T022 [US4] sidebar.css
T023 [US4] App.tsx
T024 [US4] app.css
```

---

## Implementation Strategy

### MVP First (User Story 1 + User Story 2)
1. Completar Phase 1 (Setup) y Phase 2 (Foundational).
2. Completar Phase 3 (US1: Explorador reactivo y CRUD seguro) y Phase 4 (US2: Auditoría y paridad de los 12 comandos IPC).
3. Validar con `cargo test -p markman-tauri`, `npm run typecheck` y `npm test`.

### Incremental Delivery (v2.0 Shell completo)
4. Completar Phase 5 (US4: Layout 3 paneles redimensionables, vista paralela, explorador dividido + plantillas, calendario en panel derecho, `Ctrl+O`, `Ctrl+P`).
5. Completar Phase 6 (US3: Búsqueda global con teclado y descarte de tickets obsoletos).
6. Ejecutar Phase 7 (verificación Zero-Collision y `quickstart.md`).


---

## Phase 8: Convergence

- [X] T029 Fix stale `vaultTree` closure in `subscribeVaultChanged` inside `src/components/sidebar/Sidebar.tsx` (avoiding cross-component `setState` inside state updaters) and ensure `vault-changed` keeps `vaultTree` updated in `src/App.tsx` even when the left sidebar is collapsed, with unit/regression test coverage per FR-008 / US1/AC3 / SC-004 (partial)
- [X] T030 Add the `new-note` ("Crear nota") command to `CommandPalette` (`Ctrl+P`) in `src/App.tsx` (and wire trigger/focus cleanly with `src/components/sidebar/Sidebar.tsx` when needed) with test coverage per US4/AC3 / FR-015 / data-model.md §4 (missing)
