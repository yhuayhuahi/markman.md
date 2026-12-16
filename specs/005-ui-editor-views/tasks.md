# Tasks: Vistas de Edición/Lectura, Auto-Guardado y Panel de Enlaces (`005-ui-editor-views` v2.0)

**Input**: Design documents from `/specs/005-ui-editor-views/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/component-contracts.md](./contracts/component-contracts.md), [quickstart.md](./quickstart.md)

**Tests**: Incluidas por requerimiento explícito de verificación automatizada sobre mocks (`constitution.md` Principio VI, `quickstart.md`, `SC-001`–`SC-006`) usando `node --test`, `tsxTestLoader.mjs` (`vite.transformWithOxc`) y `react-dom/server`.

**Organization**: Agrupadas por User Story en orden de prioridad (`US1` P1, `US2` P2, `US5` P2, `US3` P3, `US4` P4) para entrega e inspección independiente. Todo el código fuente reside estrictamente en `src/components/editor/` y `src/components/backlinks/` (`FR-001`, `SC-006`), admitiendo únicamente la adición de dependencias locales aprobadas (`@codemirror/*`, `mermaid`, `katex`) en `package.json` / `package-lock.json`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Ejecutable en paralelo (archivos distintos, sin dependencia de tareas incompletas).
- **[Story]**: User Story a la que pertenece la tarea (`[US1]`, `[US2]`, `[US3]`, `[US4]`, `[US5]`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Instalar las dependencias locales 100 % offline de v2.0, declarar las constantes de pestañas especiales y preparar las hojas de estilo `--mm-*` para CodeMirror 6, Lectura enriquecida, `@media print`, Outline y Grafo.

- [X] T001 Install approved local offline dependencies (`@codemirror/state`, `@codemirror/view`, `@codemirror/language`, `@codemirror/lang-markdown`, `@codemirror/autocomplete`, `@codemirror/search`, `@codemirror/commands`, `@lezer/highlight`, `mermaid`, `katex`) in `package.json` and `package-lock.json` and verify exclusive source directories `src/components/editor/` and `src/components/backlinks/` (`FR-001`, `SC-006`)
- [X] T002 [P] Create special tab identifiers and type guard (`SETTINGS_TAB_ID`, `GRAPH_TAB_ID`, `isSpecialTab`) enforcing `SpecialTabId` (`data-model.md`) in `src/components/editor/specialTabs.ts` (`FR-012`)
- [X] T003 [P] Update `src/components/editor/editor.css` with canonical `--mm-*` tokens (including neutral defaults `--mm-md-strong-color: inherit`, `--mm-md-em-color: inherit`, `tok-*` syntax palette), CodeMirror 6 *Live Preview* / *Fuente* styles, *Lectura* typography (`pre[data-lang]` header bar + Copy button, `div.mm-callout[data-callout]`, `<details>`/`<summary>`/`<kbd>`/`<mark>`, aligned tables, task lists, wikilinks), `PropertiesHeader`, `SettingsTab`, dark minimalist scrollbars, and `@media print` rules for PDF export (`FR-002`, `FR-004`, `FR-012`, `FR-013`, `FR-014`)
- [X] T004 [P] Update `src/components/backlinks/backlinks.css` with aligned `38px` multipestaña header styles (`Backlinks`, `Outline`, `Grafo`), Outline indentation levels (`H1`–`H6`), interactive SVG `GraphView` styles (`note`/`tag` nodes, edge highlighting, zoom/pan controls), and dark minimalist scrollbars sharing `--mm-*` tokens (`FR-012`, `FR-015`)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Evolucionar el núcleo de estado de sesión a v2.0 (`live`/`preview`/`source`, `expected_revision`, `Conflict`, `SpecialTabId`) y el runtime de aplicación de temas `--mm-*`.

**⚠️ CRITICAL**: Ninguna User Story debe comenzar antes de completar esta fase.

- [X] T005 Evolve `EditorSessionController` in `src/components/editor/editorSession.ts` to v2.0: remove `"split"` mode and `120 ms` preview debounce, set default `EditorViewMode` (`"live"`), keep single `500 ms` `guardar_nota(activePath, draft, revision)` debounce, invoke `previsualizar_md` only when entering `"preview"` with stale-response `(epoch, editVersion)` guards, handle optimistic `VaultError { code: "Conflict" }`, bypass `leer_nota` for `SpecialTabId` after `FR-008` flush, and enforce canonical definitions in `data-model.md` for `EditorViewMode`, `SaveStatus`, `ExternalConflict.kind`, `ExternalConflict.source`, `ExternalConflict.path`, `ExternalConflict.oldPath`, `ExternalConflict.newPath`, `EditorSessionState.activePath`, `EditorSessionState.viewMode`, `EditorSessionState.document`, `EditorSessionState.draft`, `EditorSessionState.savedContent`, `EditorSessionState.revision`, `EditorSessionState.previewHtml`, `EditorSessionState.previewVersion`, `EditorSessionState.editVersion`, `EditorSessionState.dirty`, `EditorSessionState.loading`, `EditorSessionState.saveStatus`, `EditorSessionState.error`, `EditorSessionState.conflict`, `EditorSessionState.notice`, and `EditorSessionState.targetSection` (`FR-002`, `FR-003`, `FR-006`, `FR-007`, `FR-008`, `FR-011`)
- [X] T006 Update `useEditorSession` hook in `src/components/editor/useEditorSession.ts` connecting v2.0 `EditorSessionController` to injectable `VaultIpcClient`, React 19 StrictMode-safe `subscribeVaultChanged` lifecycle, and `onDocumentChange`, `onDraftChange`, `onActivePathChange`, `onNoteClosed` callbacks per `contracts/component-contracts.md` (`FR-001`, `FR-011`, `FR-012`)
- [X] T007 [P] Implement pure runtime helper `applyThemeAndConfig` in `src/components/editor/themeRuntime.ts` applying `VaultConfig` typography (`--mm-font-family`, `--mm-font-size`) and `ThemeDefinition` `--mm-*` tokens onto `:root`, preserving neutral `--mm-md-strong-color`/`--mm-md-em-color` (`inherit`) when a theme does not override them (`FR-013`)

**Checkpoint**: Base de sesión v2.0, IPC y runtime de temas listos; las User Stories pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Redacción y Lectura Fluida en Tres Modos de Vista: Live Preview, Lectura y Fuente Estilizada (Priority: P1) 🎯 MVP

**Goal**: Reemplazar el `<textarea>` plano y el modo `split` por CodeMirror 6 (*Live Preview* pragmático + *Fuente* estilizada con autocompletado `[[` y `Ctrl+F`) y *Modo Lectura* enriquecido (bloques de código con barra de lenguaje y botón Copiar, callouts, HTML seguro y carga diferida offline de Mermaid y KaTeX con fallback silencioso).

**Independent Test**: Montar `EditorView` sobre los mocks de `src/services/ipc.ts`, cargar una nota con frontmatter YAML, encabezados, listas de tareas, bloques ` ``` ` y `~~~`, callouts, Mermaid y KaTeX, y rotar `Live Preview → Lectura → Fuente` verificando conservación del 100 % del borrador en `< 50 ms`, 0 llamadas a `previsualizar_md` fuera de *Lectura*, autocompletado `[[` y renderizado/fallback en *Lectura*.

### Implementation & Tests for User Story 1

- [X] T008 [P] [US1] Implement pure CodeMirror 6 extensions in `src/components/editor/cmExtensions.ts`: pragmatic *Live Preview* `ViewPlugin` hiding Markdown markers on inactive lines (`#`, `**`, `*`, `~~`, `` ` ``, `[[wikilinks]]`, `[text](url)`, `- [ ]`/`- [x]`, `>`, `---`) while styling complex blocks cleanly, *Fuente* syntax highlighting with visible markers, `[[wikilinks]]` autocompletion against `vaultNotePaths`, and `Ctrl+F` in-note search (`FR-002`, `FR-005`)
- [X] T009 [P] [US1] Implement `MarkdownCodeMirror` component in `src/components/editor/MarkdownCodeMirror.tsx` wrapping CodeMirror 6 (`EditorState`/`EditorView`, dynamic `live`/`source` compartment switching preserving cursor/focus/draft, `scrollToLine` handle, `vaultNotePaths` autocomplete) and delete obsolete `src/components/editor/MarkdownTextarea.tsx` (`FR-002`, `FR-003`, `FR-005`)
- [X] T010 [P] [US1] Upgrade `MarkdownPreview` in `src/components/editor/MarkdownPreview.tsx` to enhance sanitized Rust HTML with code block header bars (`pre[data-lang]` + **Copiar** button with feedback + `tok-*` classes), `div.mm-callout[data-callout]` styling, safe HTML tags (`<details>`, `<summary>`, `<kbd>`, `<mark>`), and 100 % offline lazy `import("mermaid")` (`securityLevel: "strict"`) and `import("katex")` triggered only when `data-diagram="mermaid"` or `data-math` nodes exist, leaving original plain text/code intact on invalid syntax (`FR-004`)
- [X] T011 [US1] Update `EditorToolbar` in `src/components/editor/EditorToolbar.tsx` to render open note tabs and special tabs (`SETTINGS_TAB_ID`, `GRAPH_TAB_ID`) with friendly labels/icons, close actions, and optional left/right panel expand buttons in an aligned `38px` bar (`FR-012`)
- [X] T012 [US1] Refactor `EditorView` in `src/components/editor/EditorView.tsx` to compose `EditorToolbar`, `MarkdownCodeMirror` (`live`/`source`), `MarkdownPreview` (`preview`), floating top-right mode button cycling `EditorViewMode` (`"live" → "preview" → "source"`, `data-model.md`), empty state when `EditorSessionState.activePath === null`, `EditorViewHandle.scrollToHeading`, backward-compatible `EditorViewProps` for `src/App.tsx`, and update public exports in `src/components/editor/index.ts` (`FR-002`, `FR-003`, `FR-012`)
- [X] T013 [P] [US1] Add US1 tests covering CodeMirror 6 pragmatic *Live Preview* / *Fuente* / `[[wikilink]]` autocomplete, 3-mode cycling (`live → preview → source`) preserving 100 % unsaved draft in `< 50 ms` (`SC-003`), zero `previsualizar_md` calls outside *Lectura* (`SC-001`), and `MarkdownPreview` code copy/callouts/Mermaid/KaTeX silent fallback in `src/components/editor/editorV2.test.ts` and `src/components/editor/editorSession.test.ts`

**Checkpoint**: User Story 1 (MVP v2.0) funcional y verificable de forma independiente.

---

## Phase 4: User Story 2 — Auto-Guardado Fluido y Sincronización sin Sobrescritura (Priority: P2)

**Goal**: Consolidar el auto-guardado único de `~500 ms` con `expected_revision`, refresco de `properties`/`tags`/`backlinks`/`broken_links` sin sobrescribir el borrador en vuelo, manejo de `VaultError { code: "Conflict" }` y *flush* `FR-008` al cambiar o cerrar pestañas.

**Independent Test**: Simular ráfagas de tecleo en `live` y `source` sobre `EditorSessionController`, verificando 0 llamadas a `previsualizar_md`, 1 llamada a `guardar_nota` tras ~500 ms, conservación del borrador ante respuestas desfasadas, pausa del auto-guardado ante `VaultError { code: "Conflict" }` y cancelación de navegación si falla el flush `FR-008`.

### Implementation & Tests for User Story 2

- [X] T014 [P] [US2] Update `EditorStatusBar` in `src/components/editor/EditorStatusBar.tsx` to render `SaveStatus` (`data-model.md`) indicators (`idle`, `dirty`, `saving`, `saved`, `error` with `Reintentar` and `Descartar` actions) and discreet word/character counts (`FR-006`, `FR-007`)
- [X] T015 [US2] Wire single `500 ms` autosave with `expected_revision`, stale-response metadata refresh (`properties`, `tags`, `backlinks`, `broken_links`) without overwriting active `draft`, `VaultError { code: "Conflict" }` conflict transition, and `FR-008` flush on tab switch/close and navigation in `src/components/editor/editorSession.ts` and `src/components/editor/EditorView.tsx` (`FR-006`, `FR-007`, `FR-008`)
- [X] T016 [P] [US2] Update and expand tests in `src/components/editor/editorSession.test.ts` and `src/components/editor/editorRevision.test.ts` covering `500 ms` debounce bursts (`SC-001`, `SC-002`), out-of-order response guards, `VaultError { code: "Conflict" }` handling, and `FR-008` flush/abort on error (`SC-002`)

**Checkpoint**: User Stories 1 y 2 operativas y verificadas de forma independiente.

---

## Phase 5: User Story 5 — Pestaña de Configuraciones (`.markman/`), Lector de Propiedades, Outline, Bloques de Código Pro y Grafo Interactivo (Priority: P2)

**Goal**: Incorporar la pestaña dedicada `__settings__` (temas JSON y tipografía en vivo vía `--mm-*`), el panel colapsable de propiedades YAML y chips `#etiqueta` (`onSelectTag`), exportación cliente HTML/PDF, el panel derecho multipestaña (`Backlinks`, `Outline H1–H6`, `Grafo local`) y la pestaña `__graph__` (`Grafo global`).

**Independent Test**: Montar `EditorView` y `BacklinksPanel` contra `src/services/ipc.ts` en modo simulado: cambiar tema/fuente en `__settings__` verificando tokens `--mm-*` y `guardar_config`, pulsar un chip `#etiqueta` en `PropertiesHeader` (`onSelectTag`), exportar a HTML/PDF, navegar encabezados en Outline y filtrar/interactuar con nodos `note` y `tag` en Grafo local y global.

### Implementation & Tests for User Story 5

- [X] T017 [P] [US5] Implement collapsible `PropertiesHeader` component in `src/components/editor/PropertiesHeader.tsx` rendering `NoteDocument.properties` enforcing `PropertyDisplayItem.key`, `PropertyDisplayItem.value`, and `PropertyDisplayItem.kind` (`data-model.md`) and clickable `#tag` chips emitting `onSelectTag?.(tag)` (`FR-012`, `FR-014`)
- [X] T018 [P] [US5] Implement client-side note export helpers (`exportNoteToHtml` generating a self-contained `.html` download via `Blob` + `<a download>` from sanitized `previsualizar_md` HTML, and `exportNoteToPdf` invoking `window.print()`) in `src/components/editor/noteExport.ts` (`FR-014`)
- [X] T019 [P] [US5] Implement `SettingsTab` (`SETTINGS_TAB_ID`) in `src/components/editor/SettingsTab.tsx` loading `leer_config()` and `listar_temas()`, editing `VaultConfig.font_family`, `VaultConfig.font_size` (validated `12..24`), `VaultConfig.theme_id`, `VaultConfig.daily_notes_folder`, and `VaultConfig.templates_folder` (`data-model.md`), applying `--mm-*` tokens live via `applyThemeAndConfig`, and persisting via `guardar_config` (`FR-013`)
- [X] T020 [P] [US5] Implement pure Markdown heading extractor `extractOutlineHeadings` (skipping YAML frontmatter and `` ``` ``/`~~~` fenced blocks) enforcing `OutlineHeadingItem.id`, `OutlineHeadingItem.level`, `OutlineHeadingItem.text`, and `OutlineHeadingItem.line` (`data-model.md`) in `src/components/backlinks/outlineModel.ts` (`FR-015`)
- [X] T021 [P] [US5] Implement deterministic SVG graph layout engine enforcing `PositionedGraphNode.x`, `PositionedGraphNode.y`, and `PositionedGraphNode.radius` (`data-model.md`) plus neighbor adjacency lookup for tag highlighting in `src/components/backlinks/graphLayout.ts` (`FR-015`)
- [X] T022 [US5] Implement reusable interactive SVG `GraphView` component (`mode: "local" | "global"`) in `src/components/backlinks/GraphView.tsx` fed by `obtener_grafo`, enforcing `GraphInteractionState.includeTags`, `GraphInteractionState.highlightedTagId`, `GraphInteractionState.zoom`, `GraphInteractionState.panX`, and `GraphInteractionState.panY` (`data-model.md`), calling `onSelectNote(node.id)` on `note` click and toggling connected note highlighting on `tag` click (`FR-015`)
- [X] T023 [US5] Evolve `BacklinksPanel` in `src/components/backlinks/BacklinksPanel.tsx` into a 3-tab right panel enforcing `RightPanelTab` (`"backlinks" | "outline" | "graph"`, `data-model.md`) with Backlinks/Broken Links, `Outline H1–H6` (`onSelectHeading`), and `Grafo local` (`GraphView mode="local"`), preserving backward-compatible `BacklinksPanelProps` and updating exports in `src/components/backlinks/index.ts` (`FR-009`, `FR-012`, `FR-015`)
- [X] T024 [US5] Integrate `PropertiesHeader`, optional `noteExport` actions (`Exportar HTML`, `Exportar PDF` via `EditorStatusBar` only when callbacks are provided), `SettingsTab` (`__settings__`), and global `GraphView` (`__graph__`) into `src/components/editor/EditorView.tsx` and `src/components/editor/EditorStatusBar.tsx` (`FR-012`, `FR-013`, `FR-014`, `FR-015`)
- [X] T025 [P] [US5] Add unit and JSX tests for `PropertiesHeader` (`onSelectTag`), `SettingsTab` (dynamic `listar_temas`, `font_size` validation, `guardar_config`), `themeRuntime` (`applyThemeAndConfig` neutral bold/italic preservation), `noteExport`, `outlineModel`, `graphLayout`, `GraphView` (`note` click, `tag` highlight, `include_tags`), and 3-tab `BacklinksPanel` in `src/components/editor/editorV2.test.ts` and `src/components/backlinks/backlinks.test.ts`

**Checkpoint**: User Story 5 completa e integrada con el editor y el panel derecho.

---

## Phase 6: User Story 3 — Panel de Relaciones y Navegación Interna por Wikilinks (Priority: P3)

**Goal**: Garantizar navegación interna 100 % confiable en `BacklinksPanel` y `MarkdownPreview` bajo el contrato HTML `003` (`a.wikilink`, `data-target`, `data-section`, `a.wikilink-broken`/`data-broken="true"`, `preventDefault()` en todos los `<a>` y salto a `#seccion`/Outline).

**Independent Test**: Renderizar `BacklinksPanel` y `MarkdownPreview` con HTML `003`, verificando clics en backlinks, clics en `a.wikilink` válidos (con y sin `data-section`), diferenciación visual y callback en enlaces rotos, `preventDefault()` en enlaces externos y salto a encabezados `h1`–`h6` sin `id`.

### Implementation & Tests for User Story 3

- [X] T026 [US3] Verify and refine `src/components/editor/wikilinkDom.ts` and `src/components/editor/MarkdownPreview.tsx` so all `<a>` clicks enforce `preventDefault()` (including external links), valid `a.wikilink` resolve `data-target`/`data-section`, broken links (`a.wikilink-broken`/`data-broken="true"`) emit `onBrokenLinkClick`, and normalized heading scroll works seamlessly for both `#seccion` wikilinks and Outline jumps (`FR-010`, `SC-004`)
- [X] T027 [P] [US3] Update `src/components/editor/wikilinkDom.test.ts` and `src/components/backlinks/backlinks.test.ts` confirming 100 % wikilink/backlink navigation, broken link differentiation, external `preventDefault()`, and `#seccion` / Outline heading matching (`SC-004`)

**Checkpoint**: Navegación de relaciones y wikilinks verificada al 100 %.

---

## Phase 7: User Story 4 — Gestión No Intrusiva de Cambios Externos sobre la Nota Activa (Priority: P4)

**Goal**: Unificar la resolución no intrusiva de cambios externos (`vault-changed`: `Created`, `Modified`, `Renamed`, `Deleted`) y conflictos optimistas (`VaultError { code: "Conflict" }`) sin pérdidas silenciosas de texto.

**Independent Test**: Disparar eventos `vault-changed` y errores `VaultError { code: "Conflict" }` sobre la nota abierta limpia y con borrador local, comprobando recarga automática limpia, pausa de auto-guardado + banner en conflictos, obtención de `latest.revision` vía `leer_nota` al elegir **Conservar mis cambios**, y recreación vía `crear_nota` tras `Deleted`.

### Implementation & Tests for User Story 4

- [X] T028 [US4] Update `ExternalConflictBanner` in `src/components/editor/ExternalConflictBanner.tsx` and conflict resolution handlers in `src/components/editor/editorSession.ts` and `src/components/editor/EditorView.tsx` to unify `vault-changed` (`Modified`, `Renamed`, `Deleted`) and optimistic `VaultError { code: "Conflict" }` (`ExternalConflict.source === "optimistic"`, `data-model.md`), refreshing `latest.revision` via `leer_nota` before `guardar_nota` on **Conservar mis cambios** and invoking `crear_nota` on **Recrear nota** (`FR-007`, `FR-011`, `SC-005`)
- [X] T029 [P] [US4] Expand `src/components/editor/editorSession.test.ts` and `src/components/editor/editorRevision.test.ts` covering all 4 `ExternalChangeEvent` variants (clean auto-reload vs dirty banner), optimistic `Conflict` reload/keep flows, silent backlinks refresh on other-note events, and clean unsubscribe on unmount (`SC-005`)

**Checkpoint**: Todas las User Stories (`US1`, `US2`, `US5`, `US3`, `US4`) implementadas y probadas de forma independiente.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Verificación integral de aislamiento *Zero-Collision*, cumplimiento constitucional v2.0.0 y validación ejecutable de `quickstart.md`.

- [X] T030 [P] Verify Zero-Collision boundaries (`git status -sb`: 0 source file edits outside `src/components/editor/` and `src/components/backlinks/`, only approved local dependencies in `package.json`/`package-lock.json`), absence of global HTML RAM caching, and backward compatibility with `src/App.tsx` (`FR-001`, `SC-006`)
- [X] T031 Run full `quickstart.md` validation (`npm run typecheck`, `npm test`, and `npm run build` verifying production bundle and lazy chunks for `mermaid` and `katex`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Sin dependencias — puede iniciar de inmediato (`T001` primero para instalar CodeMirror/Mermaid/KaTeX; `T002`, `T003`, `T004` en paralelo).
- **Foundational (Phase 2)**: Depende de Phase 1 — **BLOQUEA** todas las User Stories (`T005` → `T006`; `T007` en paralelo).
- **User Stories (Phases 3–7)**: Dependen de Phase 2.
  - **US1 (Phase 3 — P1)**: MVP v2.0 (`MarkdownCodeMirror` + `MarkdownPreview` v2.0 + `EditorView` 3 modos).
  - **US2 (Phase 4 — P2)**: Auto-guardado `500 ms` + `expected_revision` + `Conflict` + `EditorStatusBar` + flush `FR-008`.
  - **US5 (Phase 5 — P2)**: `PropertiesHeader`, `noteExport`, `SettingsTab`, `outlineModel`, `graphLayout`, `GraphView` y `BacklinksPanel` 3 pestañas (componentes puros `T017`–`T021` pueden ejecutarse en paralelo).
  - **US3 (Phase 6 — P3)**: Refinamiento de `wikilinkDom` y pruebas de navegación `003` + Outline.
  - **US4 (Phase 7 — P4)**: Unificación de `ExternalConflictBanner` y flujos `vault-changed` + `Conflict`.
- **Polish (Phase 8)**: Depende de todas las User Stories completadas.

### Parallel Opportunities

- **Phase 1**: `T002` (`specialTabs.ts`), `T003` (`editor.css`) y `T004` (`backlinks.css`) en paralelo tras `T001`.
- **Phase 2**: `T007` (`themeRuntime.ts`) en paralelo con `T005` (`editorSession.ts`).
- **Phase 3 (US1)**: `T008` (`cmExtensions.ts`), `T009` (`MarkdownCodeMirror.tsx`) y `T010` (`MarkdownPreview.tsx`) en paralelo.
- **Phase 5 (US5)**: `T017` (`PropertiesHeader.tsx`), `T018` (`noteExport.ts`), `T019` (`SettingsTab.tsx`), `T020` (`outlineModel.ts`) y `T021` (`graphLayout.ts`) en paralelo.

### Parallel Example: User Story 5

```bash
# Construir los 5 módulos independientes de US5 en paralelo:
Task: "T017 [P] [US5] Implement collapsible PropertiesHeader in src/components/editor/PropertiesHeader.tsx"
Task: "T018 [P] [US5] Implement client-side export helpers in src/components/editor/noteExport.ts"
Task: "T019 [P] [US5] Implement SettingsTab in src/components/editor/SettingsTab.tsx"
Task: "T020 [P] [US5] Implement extractOutlineHeadings in src/components/backlinks/outlineModel.ts"
Task: "T021 [P] [US5] Implement deterministic SVG graph layout engine in src/components/backlinks/graphLayout.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Completar Phase 1 (`T001`–`T004`) y Phase 2 (`T005`–`T007`).
2. Completar Phase 3 — User Story 1 (`T008`–`T013`).
3. Validar con `npm run typecheck` y `node --test src/components/editor/editorSession.test.ts src/components/editor/editorV2.test.ts`.

### Incremental Delivery

1. Setup + Foundational (`T001`–`T007`) → dependencias locales, sesión v2.0 y runtime de temas listos.
2. US1 (`T008`–`T013`) → CodeMirror 6 (*Live Preview* / *Fuente*) + *Lectura* enriquecida con Mermaid/KaTeX offline (MVP).
3. US2 (`T014`–`T016`) → auto-guardado `500 ms` + `Conflict` + `EditorStatusBar` + flush `FR-008`.
4. US5 (`T017`–`T025`) → Configuraciones `.markman/`, Propiedades YAML/`#tags`, Exportar HTML/PDF, Outline y Grafo local/global.
5. US3 (`T026`–`T027`) → verificación integral de navegación `003` y `#seccion`/Outline.
6. US4 (`T028`–`T029`) → unificación de conflictos externos (`vault-changed` + `Conflict`).
7. Polish (`T030`–`T031`) → auditoría *Zero-Collision* y validación completa de `quickstart.md`.


---

## Phase 9: Convergence

- [X] T032 Fix KaTeX `data-math` extraction in `src/components/editor/MarkdownPreview.tsx` so `span[data-math="inline"]` and `div[data-math="block"]` read the formula from `node.textContent`, detect `displayMode` from `data-math="block"` (or `div`), lazily load `katex/dist/katex.min.css` alongside `import("katex")`, and update `src/components/editor/editorV2.test.ts` to test the exact `003` HTML contract per FR-004 (contradicts)
- [X] T033 Set `saveStatus` to `{ kind: "dirty" }` instead of `{ kind: "error" }` when `guardar_nota` throws `VaultError { code: "Conflict" }` in `src/components/editor/editorSession.ts` so `EditorStatusBar` does not display a no-op retry button while `ExternalConflictBanner` is active, and verify in `src/components/editor/editorRevision.test.ts` per FR-007 (contradicts)
- [X] T034 Add missing `div.mm-callout[data-callout="important"]`, `div.mm-callout[data-callout="caution"]`, `.mm-callout-title`, and `.mm-callout-body` styles in `src/components/editor/editor.css` per FR-004 (partial)
- [X] T035 Add optional `depth?: number` prop (defaulting to `1`) to `GraphViewProps` in `src/components/backlinks/GraphView.tsx` and forward it to `obtener_grafo` in local mode per contracts/component-contracts.md (partial)

---

## Phase 10: UI Preview Polish (`v2-ui-preview`)

- [X] T036 [P] Redondear `layout_widths` a enteros `u8` que sumen `100` en `src/components/sidebar/shellLayoutModel.ts` y omitir envíos de ancho a `guardar_config` cuando algún panel esté colapsado en `src/App.tsx` + pruebas en `src/components/sidebar/shellLayoutModel.test.ts` per FR-017
- [X] T037 [P] Mapear tokens semánticos de presets (`--bg-primary`, `--text-primary`, etc.) a `--mm-*` y `data-theme-mode` en `src/components/editor/themeRuntime.ts`, asegurar propagación en vivo desde `SettingsTab.tsx` / `App.tsx` y limpieza de colores fijos en CSS + prueba `paper-light` en `src/components/editor/editorV2.test.ts` per FR-013, FR-017
- [X] T038 Implementar widgets `StateField` de bloques de código (` ``` ` / `~~~`), diagramas ` ```mermaid ` (con fallback a texto plano) y tablas Markdown en `src/components/editor/cmExtensions.ts` (revelando crudo solo con cursor dentro) y bordes sólidos uniformes (`1px solid var(--mm-border)`) en `src/components/editor/editor.css` + pruebas en `src/components/editor/editorV2.test.ts` per FR-016
- [X] T039 Mover `SearchPanel` a una pestaña dedicada `"search"` en `src/components/backlinks/BacklinksPanel.tsx`, compactar botones del panel derecho con `title`, corregir scroll vertical en `src/components/backlinks/backlinks.css` / `src/components/sidebar/sidebar.css` y ajustar `src/components/sidebar/Sidebar.tsx` y `src/App.tsx` per FR-015
- [X] T040 [P] Implementar escalado proporcional (altura/ancho y padding lateral) en `src/components/sidebar/DailyCalendar.tsx` y `src/components/sidebar/sidebar.css` per FR-017
- [X] T041 [P] Ajustar límite de ancho del editor y lectura a `max-width: 66ch` en `src/components/editor/editor.css` per FR-016
- [X] T042 [P] Centrar diálogos de acciones de archivo (crear, renombrar, eliminar) en medio de la ventana con backdrop modal y cierre por `Escape` en `src/components/sidebar/Sidebar.tsx` y `src/components/sidebar/sidebar.css` per FR-017
- [X] T043 Crear catálogo `src/components/icons/UiIcon.tsx` con glifos Nerd Fonts (`14–16px`) + detección cliente y fallback automático a SVG, e integrarlo en `Sidebar.tsx`, `FolderTree.tsx`, `FileList.tsx`, `DailyCalendar.tsx`, `BacklinksPanel.tsx` y `EditorToolbar.tsx` per FR-017

---

## Phase 11: UI Preview Corrective Polish (`v2-ui-preview`)

- [X] T044 Unificar estilos de tablas entre Live Preview (`TableBlockWidget` en `src/components/editor/cmExtensions.ts`) y Modo Lectura (`enhanceTables` en `src/components/editor/MarkdownPreview.tsx`) envolviendo cada `<table>` en `.mm-table-scroll` con `scroll-snap-type: x proximity` y `scroll-snap-align: start` en `src/components/editor/editor.css` per FR-018
- [X] T045 Renderizar listas anidadas (`-`, `*`, `+`) con indentación y viñetas diferenciadas en Live Preview (`parseUnorderedListLine` y `ListBulletWidget` en `src/components/editor/cmExtensions.ts`, estilos `.mm-cm-list-line` en `src/components/editor/editor.css`) y evitar que `*` al inicio de línea se interprete como cursiva per FR-019
- [X] T046 Mover los contadores de propiedades y etiquetas a un control colapsable (contraído por defecto) en `src/components/editor/EditorStatusBar.tsx`, ocultar la barra fija superior con `hideToggle` en `src/components/editor/PropertiesHeader.tsx` y `src/components/editor/EditorView.tsx` mostrando propiedades YAML estructuradas en Lectura y bajo demanda en Live Preview, y colapsar `--- ... ---` fuera de foco en `src/components/editor/cmExtensions.ts` per FR-019
- [X] T047 Mejorar separación del grafo global mediante layout determinista de fuerzas en `src/components/backlinks/graphLayout.ts` y `viewBox` dinámico + filtrado de etiquetas en `src/components/backlinks/GraphView.tsx` per FR-020
- [X] T048 Sincronizar `specs/005-ui-editor-views/{spec.md,plan.md,tasks.md}`, ampliar pruebas unitarias (`editorV2.test.ts`, `backlinks.test.ts`) y compilar binario `target/release/markman_app`

---

## Phase 12: UI Preview Polish Fase 3 (`v2-ui-preview`)

- [X] T049 Igualar 1:1 la indentación de listas anidadas en Live Preview con Modo Lectura usando clases explícitas `mm-cm-list-level-0..5` en `src/components/editor/cmExtensions.ts` y pasos exactos de `1.5em` + color `var(--mm-text-primary)` en `src/components/editor/editor.css` per FR-019
- [X] T050 Expandir tablas anchas simétricamente hasta el límite del panel central (`container-type: inline-size` en `.mm-pane--preview` y `.mm-cm-host`, `.mm-table-scroll` con `max-width: calc(100cqi - 48px)` centrado) antes de activar el scroll horizontal campo a campo en `src/components/editor/editor.css` per FR-018
- [X] T051 Implementar zoom centrado hasta `6x` y reducción progresiva del radio de nodos al acercar (`computeVisualNodeRadius`) manteniendo intacto el tamaño de fuente de `.mm-graph-label` en `src/components/backlinks/GraphView.tsx` + prueba unitaria en `src/components/backlinks/backlinks.test.ts`, sincronizar `specs/005-ui-editor-views/{spec.md,plan.md,tasks.md}` y recompilar `target/release/markman_app` per FR-020

---

## Phase 13: UI Preview Polish Fase 4 (`v2-ui-preview`)

- [X] T052 Ajustar viñeta compacta (`0.85em`) y alinear líneas de continuación indentadas bajo ítems de lista mediante `detectListContinuation` en `src/components/editor/cmExtensions.ts` y `.mm-cm-list-continuation` en `src/components/editor/editor.css` + prueba en `src/components/editor/editorV2.test.ts` per FR-019
- [X] T053 Quitar propiedades ancladas en Modo Lectura unificando el estado contraído por defecto en todos los modos (`propertiesExpanded` en `src/components/editor/EditorView.tsx`) desplegable con un clic desde `EditorStatusBar` per FR-019
- [X] T054 Reducir progresivamente el grosor de las aristas del grafo al acercar (`computeVisualEdgeWidth` en `src/components/backlinks/GraphView.tsx` + prueba en `src/components/backlinks/backlinks.test.ts`), sincronizar `specs/005-ui-editor-views/{spec.md,plan.md,tasks.md}` y recompilar `target/release/markman_app` per FR-020
