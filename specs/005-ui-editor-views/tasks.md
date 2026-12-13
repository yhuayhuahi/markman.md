# Tasks: Vistas de Edición/Lectura, Auto-Guardado y Panel de Enlaces (`005-ui-editor-views`)

**Input**: Design documents from `/specs/005-ui-editor-views/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/component-contracts.md](./contracts/component-contracts.md), [quickstart.md](./quickstart.md)

**Tests**: Incluidas por requerimiento explícito de verificación automatizada sobre mocks (`constitution.md` Principio VI, `quickstart.md`, `SC-001`–`SC-006`) usando `node --test` y `react-dom/server` sin modificar `package.json`.

**Organization**: Agrupadas por User Story (`US1`–`US4`) para entrega e inspección independiente. Todo archivo de código reside estrictamente en `src/components/editor/` y `src/components/backlinks/` (`FR-001`, `SC-006`).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Ejecutable en paralelo (archivos distintos, sin dependencia de tareas incompletas).
- **[Story]**: User Story a la que pertenece la tarea (`[US1]`, `[US2]`, `[US3]`, `[US4]`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Preparar las carpetas exclusivas y la base visual estilo Obsidian con paleta oscura cómoda (One Dark Pro / Gemini Chat) y tokens `--mm-*`.

- [X] T001 Verify exclusive feature directories `src/components/editor/` and `src/components/backlinks/` exist with zero edits outside them (`FR-001`)
- [X] T002 [P] Create Obsidian / One Dark Pro–Gemini dark theme stylesheet with `--mm-*` tokens (breadcrumbs toolbar, 3-mode layout, plain-Markdown textarea, sanitized HTML typography for headings/tables/task-lists/code/wikilinks, conflict banner, and bottom-right status pill) in `src/components/editor/editor.css`
- [X] T003 [P] Create right-panel dark theme stylesheet sharing `--mm-*` tokens (Backlinks & Broken Links sections, count badges, compact rows, empty states) in `src/components/backlinks/backlinks.css`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Núcleo de estado local efímero e integración base con `src/services/ipc.ts` requerido por todas las User Stories.

**⚠️ CRITICAL**: Ninguna User Story debe comenzar antes de completar esta fase.

- [X] T004 Define local UI state types (`EditorViewMode`, `SaveStatus`, `ExternalConflict`, `ExternalNotice`, `EditorSessionState`) and pure session controller scaffold (`EditorSessionController`) in `src/components/editor/editorSession.ts`, enforcing canonical definitions in `data-model.md` for `EditorSessionState.activePath`, `EditorSessionState.note`, `EditorSessionState.draftContent`, `EditorSessionState.lastSavedContent`, `EditorSessionState.previewHtml`, `EditorSessionState.viewMode`, `EditorSessionState.editVersion`, `EditorSessionState.savedVersion`, `EditorSessionState.previewVersion`, `EditorSessionState.sessionEpoch`, `EditorSessionState.saveStatus`, `EditorSessionState.conflict`, `EditorSessionState.notice`, `EditorSessionState.pendingSection`, and `EditorSessionState.isLoading`
- [X] T005 Implement React 19 hook `useEditorSession` in `src/components/editor/useEditorSession.ts` connecting `EditorSessionController` to injectable `VaultIpcClient` (default `ipcClient` from `src/services/ipc.ts`), `subscribeVaultChanged` subscription/cleanup, and `onDocumentChange`, `onActivePathChange`, `onNoteClosed` callbacks per `contracts/component-contracts.md`

**Checkpoint**: Base de estado e integración IPC lista; pueden implementarse las historias en orden de prioridad.

---

## Phase 3: User Story 1 — Redacción y Lectura Fluida en Tres Modos de Vista (Priority: P1) 🎯 MVP

**Goal**: Permitir alternar fluidamente entre Modo Edición, Modo Lectura y Modo Vista Dividida conservando el 100 % del borrador no guardado y mostrando un estado vacío limpio cuando no hay nota seleccionada.

**Independent Test**: Montar `EditorView` contra los mocks de `src/services/ipc.ts`, cargar una nota con tablas y bloques de código, editar texto y alternar entre `edit`, `preview` y `split` verificando conservación íntegra del borrador y estado vacío cuando `notePath === null`.

### Implementation & Tests for User Story 1

- [X] T006 [P] [US1] Implement `EditorToolbar` (relative-path breadcrumbs and segmented 3-mode selector enforcing `EditorViewMode` in `data-model.md`) in `src/components/editor/EditorToolbar.tsx`
- [X] T007 [P] [US1] Implement plain-Markdown `MarkdownTextarea` (monospace font, 2-space `Tab` indentation preserving focus, stable cursor and scroll) in `src/components/editor/MarkdownTextarea.tsx`
- [X] T008 [P] [US1] Implement `MarkdownPreview` rendering exclusively sanitized HTML from IPC with typography for headings, aligned tables (`style="text-align"`), disabled task checkboxes (`<input disabled type="checkbox">`), language code blocks (`<code class="language-...">`), and `a.wikilink` / `a.wikilink-broken` styling in `src/components/editor/MarkdownPreview.tsx`
- [X] T009 [US1] Implement `EditorView` composing `EditorToolbar`, `MarkdownTextarea`, `MarkdownPreview`, empty state when `EditorSessionState.activePath` is `null` (`data-model.md`), and immediate preview refresh when switching from `"edit"` to `"preview"` or `"split"` (`FR-002`, `FR-003`) in `src/components/editor/EditorView.tsx`
- [X] T010 [US1] Export `EditorView`, `EditorViewProps`, and `EditorViewMode` per `contracts/component-contracts.md` in `src/components/editor/index.ts`
- [X] T011 [US1] Add local Node `node:module` test loader `src/components/editor/tsxTestLoader.mjs` (`vite.transformWithOxc` for `.tsx` + empty stub for `.css`) and US1 unit/JSX markup tests (`renderToStaticMarkup` + controller checks) for 3-mode switching preserving 100% unsaved `draftContent`, empty state when `notePath === null`, and `< 50 ms` switch latency (`SC-003`) in `src/components/editor/editorSession.test.ts`

**Checkpoint**: User Story 1 (MVP) completamente funcional y verificable de forma independiente.

---

## Phase 4: User Story 2 — Previsualización en Vivo y Auto-Guardado de Doble Velocidad (Priority: P2)

**Goal**: Refrescar la vista HTML en Vista Dividida tras ~120 ms sin escribir en disco, persistir automáticamente tras ~500 ms con indicador discreto en la esquina inferior derecha, descartar respuestas obsoletas y ejecutar guardado preventivo al cambiar de nota (`FR-008`).

**Independent Test**: Simular ráfagas de tecleo en `split` y `edit` sobre `EditorSessionController` verificando debounce de 120 ms (solo en `split`), debounce de 500 ms a `guardar_nota`, descarte de respuestas desfasadas, estado inferior derecho (`dirty` → `saving` → `saved` / `error`) y cancelación de navegación si falla `guardar_nota`.

### Implementation & Tests for User Story 2

- [X] T012 [US2] Implement dual-speed debounce (120 ms `previsualizar_md` only when `EditorSessionState.viewMode === "split"`, 500 ms `guardar_nota` paused when `EditorSessionState.conflict !== null`), monotonic `editVersion`/`sessionEpoch` stale-response guards, `FR-008` outgoing-note flush (flushing before `onNavigate` on internal links, and cancelling navigation + calling `onActivePathChange(activePath)` on prop-driven switch failure with `VaultError`), and `SaveStatus` transitions (`"idle"` when `activePath === null`/loading, `"saved"` after `leer_nota`/`guardar_nota`/`crear_nota`) citing `SaveStatus.kind`, `SaveStatus.savedAt`, `SaveStatus.error`, and `SaveStatus.failedAction` (`data-model.md`) in `src/components/editor/editorSession.ts`
- [X] T013 [P] [US2] Implement bottom-right Obsidian-style `EditorStatusBar` pill displaying `SaveStatus` (hidden/neutral when `"idle"`, `Guardado`, `Cambios pendientes`, `Guardando…`, `Error` with `Reintentar` and `Descartar` actions) plus discreet word/character counts in `src/components/editor/EditorStatusBar.tsx`
- [X] T014 [US2] Wire `EditorStatusBar`, retry/discard handlers, and `FR-008` note-switch flush behavior (including parent resync via `onActivePathChange` on flush error) into `src/components/editor/EditorView.tsx`
- [X] T015 [US2] Add US2 tests covering 120 ms preview debounce (0 calls in `"edit"` mode), 500 ms save debounce reset on bursts, out-of-order async response discarding without overwriting `draftContent`, `VaultError` recovery, and `FR-008` flush/abort + parent `onActivePathChange` resync on save error (`SC-001`, `SC-002`) in `src/components/editor/editorSession.test.ts`

**Checkpoint**: User Stories 1 y 2 funcionan juntas y son probables de forma independiente.

---

## Phase 5: User Story 3 — Panel de Relaciones y Navegación Interna por Wikilinks (Priority: P3)

**Goal**: Mostrar backlinks entrantes clicables y enlaces rotos diferenciados en `src/components/backlinks/`, interceptar todos los clics sobre `<a>` en el visor HTML respetando el contrato de `003` (`data-target`, `data-section`, `data-broken="true"`) y desplazar a `#seccion` por coincidencia de texto en encabezados.

**Independent Test**: Renderizar `BacklinksPanel` y `MarkdownPreview` con HTML conforme al contrato de `003`, comprobando clics en backlinks, clics en `a.wikilink` válidos (con y sin `data-section`), clics en `a.wikilink-broken`, bloqueo con `preventDefault()` de enlaces externos y salto a `#seccion` sin atributos `id`.

### Implementation & Tests for User Story 3

- [X] T016 [P] [US3] Implement pure HTML click classifier (`a.wikilink`, `data-target`, `data-section`, `a.wikilink-broken`/`data-broken="true"`, mandatory `preventDefault()` on all `<a>` including external URLs) and normalized heading-text matcher (`h1`–`h6`, no `id` required per `003` contract) in `src/components/editor/wikilinkDom.ts`
- [X] T017 [P] [US3] Implement pure path-to-display mapper enforcing `BacklinkDisplayItem.path`, `BacklinkDisplayItem.title`, and `BacklinkDisplayItem.folder` (`data-model.md`) in `src/components/backlinks/backlinksModel.ts`
- [X] T018 [US3] Integrate `wikilinkDom` click delegation (`onNavigate`, `onBrokenLinkClick`, `onExternalLinkClick`) and `#seccion` scroll-into-view consuming `EditorSessionState.pendingSection` (`data-model.md`) into `src/components/editor/MarkdownPreview.tsx` and `src/components/editor/EditorView.tsx`
- [X] T019 [US3] Implement `BacklinksPanel` enforcing `BacklinksPanelData.activePath`, `BacklinksPanelData.backlinks`, and `BacklinksPanelData.brokenLinks` (`data-model.md`) and `BacklinksPanelProps` (`contracts/component-contracts.md`) with differentiated Incoming Backlinks and Broken Links sections, count badges, and empty states in `src/components/backlinks/BacklinksPanel.tsx`, and export public API in `src/components/backlinks/index.ts`
- [X] T020 [P] [US3] Add tests for `003` HTML wikilink contract (`data-target`, `data-section`, `data-broken="true"`), external link `preventDefault()` interception, and `#seccion` heading matching (`SC-004`) in `src/components/editor/wikilinkDom.test.ts`
- [X] T021 [P] [US3] Add tests for `backlinksModel` and `BacklinksPanel` JSX rendering (clickable backlinks, differentiated broken links, empty states, click callbacks) in `src/components/backlinks/backlinks.test.ts`

**Checkpoint**: User Stories 1, 2 y 3 operativas y verificadas.

---

## Phase 6: User Story 4 — Gestión No Intrusiva de Cambios Externos sobre la Nota Activa (Priority: P4)

**Goal**: Reaccionar de forma limpia y sin pérdida de datos ante las 4 variantes de `ExternalChangeEvent` (`Created`, `Modified`, `Renamed`, `Deleted`) emitidas por `vault-changed`.

**Independent Test**: Emitir eventos simulados mediante `emitMockVaultChange` sobre la nota abierta en estado limpio y con cambios sin guardar, verificando recarga automática, pausa de auto-guardado + banner no intrusivo, seguimiento a `new_path` en `Renamed`, recreación con `crear_nota` en `Deleted` y refresco silencioso de relaciones para eventos de otras notas.

### Implementation & Tests for User Story 4

- [X] T022 [US4] Implement full `ExternalChangeEvent` handling (`Modified`, `Created(activePath)` and `Renamed(other -> activePath)` handled as `Modified`, `Renamed(activePath -> new_path)` updating `activePath` + `onActivePathChange`, `Deleted` emitting `onNoteClosed` + `onDocumentChange(null)` on clean delete or dirty discard and supporting `crear_nota` recovery when dirty, and silent backlinks/broken-links refresh on other-note events) enforcing `ExternalConflict.kind`, `ExternalConflict.path`, `ExternalConflict.oldPath`, `ExternalConflict.newPath`, `ExternalNotice.kind`, `ExternalNotice.path`, and `ExternalNotice.target` (`data-model.md`) in `src/components/editor/editorSession.ts`
- [X] T023 [P] [US4] Implement non-intrusive `ExternalConflictBanner` for `Modified` (Recargar / Conservar), `Renamed` (Guardar en nueva ruta / Recargar), `Deleted` (Recrear nota / Descartar y cerrar), and dismissible `ExternalNotice` banners in `src/components/editor/ExternalConflictBanner.tsx`
- [X] T024 [US4] Integrate `ExternalConflictBanner` and conflict/notice resolution actions into `src/components/editor/EditorView.tsx`
- [X] T025 [US4] Add US4 tests covering `vault-changed` for `Modified` (clean & dirty), `Created(activePath)` / `Renamed(other -> activePath)`, `Renamed(activePath -> new_path)` (clean & dirty + `onActivePathChange`), `Deleted` (clean & dirty recreate via `crear_nota` + `onNoteClosed`/`onDocumentChange(null)`), other-note silent relationship refresh, and clean unsubscribe on unmount (`SC-005`) in `src/components/editor/editorSession.test.ts`

**Checkpoint**: Todas las User Stories (US1–US4) implementadas y probadas independientemente.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Verificación integral de aislamiento *Zero-Collision*, cumplimiento constitucional y validación completa de `quickstart.md`.

- [X] T026 [P] Verify Zero-Collision boundaries (`git status --short`: 0 modified files outside `src/components/editor/` and `src/components/backlinks/`), absence of WYSIWYG/Live Preview or global HTML caching, and clean CSS token usage per `constitution.md` (`SC-006`)
- [X] T027 Run full `quickstart.md` validation (`npm run typecheck`, `npm run build`, `npm test`, and `node --test src/components/editor/*.test.ts src/components/backlinks/*.test.ts`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Sin dependencias — puede iniciar de inmediato (`T002` y `T003` en paralelo).
- **Foundational (Phase 2)**: Depende de Phase 1 — **BLOQUEA** todas las User Stories (`T004` → `T005`).
- **User Stories (Phases 3–6)**: Dependen de Phase 2.
  - **US1 (Phase 3)**: MVP base (`EditorView` + 3 modos).
  - **US2 (Phase 4)**: Extiende `editorSession.ts` y `EditorView.tsx` con doble debounce, `EditorStatusBar` inferior derecha y flush `FR-008`.
  - **US3 (Phase 5)**: `wikilinkDom.ts` (`T016`), `backlinksModel.ts` (`T017`) y `BacklinksPanel.tsx` (`T019`) pueden avanzar en paralelo con US2; su integración en `MarkdownPreview.tsx`/`EditorView.tsx` (`T018`) depende de `T008`/`T009`.
  - **US4 (Phase 6)**: Extiende `editorSession.ts` (`T022`) y `EditorView.tsx` (`T024`) con `ExternalConflictBanner.tsx` (`T023`).
- **Polish (Phase 7)**: Depende de US1–US4 completadas.

### Parallel Opportunities

- **Phase 1**: `T002` (`editor.css`) y `T003` (`backlinks.css`) en paralelo.
- **Phase 3 (US1)**: `T006` (`EditorToolbar.tsx`), `T007` (`MarkdownTextarea.tsx`) y `T008` (`MarkdownPreview.tsx`) en paralelo.
- **Phase 5 (US3)**: `T016` (`wikilinkDom.ts`) y `T017` (`backlinksModel.ts`) en paralelo; luego `T020` (`wikilinkDom.test.ts`) y `T021` (`backlinks.test.ts`) en paralelo.
- **Phase 6 (US4)**: `T023` (`ExternalConflictBanner.tsx`) en paralelo con `T022` (`editorSession.ts`).

### Parallel Example: User Story 1

```bash
# Construir los 3 subcomponentes visuales de US1 en paralelo:
Task: "T006 [P] [US1] Implement EditorToolbar in src/components/editor/EditorToolbar.tsx"
Task: "T007 [P] [US1] Implement MarkdownTextarea in src/components/editor/MarkdownTextarea.tsx"
Task: "T008 [P] [US1] Implement MarkdownPreview in src/components/editor/MarkdownPreview.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Completar Phase 1 (`T001`–`T003`) y Phase 2 (`T004`–`T005`).
2. Completar Phase 3 — User Story 1 (`T006`–`T011`).
3. Validar con `npm run typecheck` y `node --test src/components/editor/editorSession.test.ts`.

### Incremental Delivery

1. Setup + Foundational (`T001`–`T005`) → base de sesión y estilos Obsidian listos.
2. US1 (`T006`–`T011`) → 3 modos de vista funcionales (MVP).
3. US2 (`T012`–`T015`) → doble debounce, indicador inferior derecho y flush `FR-008`.
4. US3 (`T016`–`T021`) → `BacklinksPanel` + delegación HTML `003` + scroll `#seccion`.
5. US4 (`T022`–`T025`) → `vault-changed` completo (`Modified`, `Renamed`, `Deleted`, otras notas).
6. Polish (`T026`–`T027`) → auditoría Zero-Collision y suite completa de `quickstart.md`.


---

## Phase 8: Convergence

- [X] T028 Fix React 19 `<StrictMode>` effect cleanup/remount lifecycle in `src/components/editor/useEditorSession.ts` (and `src/components/editor/editorSession.ts` if needed) so `EditorSessionController` is not left permanently `disposed` after StrictMode's simulated unmount/remount, and add a lifecycle test covering mount -> cleanup -> remount per `US1` / `plan.md` (`partial`)
- [X] T029 Guard `MarkdownPreview` (`src/components/editor/MarkdownPreview.tsx` and `src/components/editor/EditorView.tsx`) so `pendingSection` is not cleared while `isLoading` is `true` or `html` is empty before `leer_nota` resolves, and add a test verifying `#seccion` scroll triggers once rendered HTML arrives per `FR-010` / `US3/AC2` (`partial`)
- [X] T030 Render the `Descartar` button in `src/components/editor/EditorStatusBar.tsx` only when `saveStatus.failedAction !== "load"` so initial note load failures (`failedAction: "load"`) do not transition to `"saved"` on discard per `FR-007` (`partial`)

---

## Phase 9: UI Refinement (Tabs, Floating Mode Cycle, Collapse Header & Dark Scrollbars)

- [X] T031 Implement open-tabs bar (`38px`) with optional side-panel expand controls in `src/components/editor/EditorToolbar.tsx` and `FR-008` tab-switch/close flush plus floating single-button mode cycler (`Edición → Dividida → Lectura`) in `src/components/editor/EditorView.tsx`
- [X] T032 Add aligned `38px` collapsible header (`onCollapse`) in `src/components/backlinks/BacklinksPanel.tsx` and dark minimalist scrollbars across `src/components/editor/editor.css` and `src/components/backlinks/backlinks.css`
- [X] T033 Update SDD specifications and contracts (`specs/005-ui-editor-views/spec.md`, `contracts/component-contracts.md`, `plan.md`) to document open tabs, floating mode cycler, collapsible header, and dark scrollbars
- [X] T034 Add unit tests in `src/components/editor/editorSession.test.ts` and `src/components/backlinks/backlinks.test.ts` covering tabs/expand controls, floating mode button, and collapsible `BacklinksPanel` header
