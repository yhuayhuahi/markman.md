---

description: "Task list for 001-core-foundation implementation (v1.0 completed + v2.0 evolution)"
---

# Tasks: Fundación del Núcleo y Contratos Congelados (`001-core-foundation` — v2.0 Evolution)

**Input**: Design documents from `/specs/001-core-foundation/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/domain-contracts.md](./contracts/domain-contracts.md), [contracts/ipc-contracts.md](./contracts/ipc-contracts.md), [quickstart.md](./quickstart.md)

**Tests**: Included where explicitly required by `spec.md` Independent Tests and Constitution Principle VI (domain contract serialization/trait tests, mock IPC contract tests, and workspace/build verification).

**Organization**: Tasks are grouped by user story (`US1`, `US2`, `US3`) to enable independent implementation and verification. Tasks `T001`–`T028` record the completed v1.0 baseline; tasks `T029`–`T041` define the atomic v2.0 contract evolution.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (`US1`, `US2`, `US3`)
- Exact file paths are included in every task description

---

## Phase 1: Setup (Shared Infrastructure) — Completed in v1.0

**Purpose**: Pin toolchain versions and initialize Cargo workspace + Node/Vite/React/TypeScript configuration without real business logic (`FR-014`).

- [X] T001 [P] Pin Rust `1.100.1` toolchain in `rust-toolchain.toml` and Node.js `26.2.0` in `.nvmrc`
- [X] T002 [P] Create root Cargo workspace manifest (`members = ["crates/vault_core", "src-tauri"]`, `edition = "2024"`) in `Cargo.toml`
- [X] T003 [P] Initialize pure domain crate manifest with `serde 1` (derive), `serde_json 1`, and `thiserror 2` (and zero `tauri` or UI deps) in `crates/vault_core/Cargo.toml`
- [X] T004 [P] Initialize frontend manifest with `node >=26.2.0`, `react 19.3.1`, `react-dom 19.3.1`, `vite 8.4.2`, `typescript 7.0.2`, and scripts (`dev`, `build`, `typecheck` via `tsc --noEmit`, `test` via `node --test`) in `package.json`
- [X] T005 [P] Configure strict TypeScript compiler options and Vite bundler configuration in `tsconfig.json` and `vite.config.ts`

---

## Phase 2: Foundational (Blocking Prerequisites) — Completed in v1.0

**Purpose**: Establish crate module visibility and Tauri v2 shell manifest required before user story implementation.

**⚠️ CRITICAL**: No user story implementation can begin until this phase is complete.

- [X] T006 Declare module tree (`domain`, `service`, `storage`, `renderer`, `parser`, `graph`, `search`) in `crates/vault_core/src/lib.rs`
- [X] T007 [P] Configure Tauri `2.13.0` crate manifest with `tauri-build 2` (`[build-dependencies]`) and `vault_core` path dependency (explicitly excluding `tauri-plugin-fs`) in `src-tauri/Cargo.toml`
- [X] T008 [P] Create `src-tauri/build.rs` (`tauri_build::build()`) and configure Tauri application window, build hooks, and minimal capabilities in `src-tauri/tauri.conf.json` and `src-tauri/capabilities/default.json`

**Checkpoint**: Workspace manifests and module tree ready — User Stories 1, 2, and 3 can proceed.

---

## Phase 3: User Story 1 - Congelación de Contratos Compartidos del Dominio (Priority: P1) 🎯 MVP

**Goal**: Freeze all 9 serializable DTOs (`NoteDocument` + `PropertyValue`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`, `VaultConfig` + `LayoutWidths`/`CollapsedPanels`, `ThemeDefinition` + `ThemeMode`, `VaultGraphSnapshot` + `GraphNode`/`GraphEdge`/`GraphQuery`), the closed `VaultError` catalog, and the 5 module trait boundaries (with default-stubbed v2.0 methods) in `crates/vault_core/src/domain.rs`.

**Independent Test**: Run `cargo test -p vault_core --offline` to verify serde JSON round-trips, partial-JSON default deserialization for `VaultConfig`, untagged `PropertyValue` wire shapes, and trait object safety for all 5 domain traits.

### v1.0 Baseline (Completed)

- [X] T009 [US1] Define `NoteDocument` (`NoteDocument.path`, `NoteDocument.title`, `NoteDocument.content`, `NoteDocument.html`, `NoteDocument.backlinks`, `NoteDocument.broken_links`) and `VaultNode` (`VaultNode.name`, `VaultNode.path`, `VaultNode.is_dir`, `VaultNode.children`) in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T010 [US1] Define `SearchHit` (`SearchHit.path`, `SearchHit.title`, `SearchHit.snippet`, `SearchHit.score`) and `ExternalChangeEvent` (`ExternalChangeEvent.Created`, `ExternalChangeEvent.Modified`, `ExternalChangeEvent.Deleted`, `ExternalChangeEvent.Renamed`) in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T011 [US1] Define `VaultError` with `#[serde(tag = "code", content = "message")]` covering `VaultError.NotFound`, `VaultError.AlreadyExists`, `VaultError.PathTraversal`, `VaultError.InvalidName`, `VaultError.VaultNotOpen`, and `VaultError.IoError` in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T012 [US1] Define the 5 pure-domain traits (`VaultStorage`, `WikiLinkParser`, `MarkdownRenderer`, `LinkGraph`, `SearchIndex`) using `domain.rs` + `std` types only in `crates/vault_core/src/domain.rs` per `contracts/domain-contracts.md`
- [X] T013 [US1] Add unit tests verifying JSON serialization/deserialization round-trips and exact JSON wire shapes (golden fixtures) for all 4 DTOs, all 6 `VaultError` `{ code, message }` variants, and trait object/signature compilation in `crates/vault_core/src/domain.rs`

### v2.0 Contract Evolution

- [X] T029 [US1] Define `PropertyValue` (`PropertyValue.Bool`, `PropertyValue.Number`, `PropertyValue.String`, `PropertyValue.List` with `#[serde(untagged)]`) and extend `NoteDocument` with `NoteDocument.properties` and `NoteDocument.tags` (preserving `NoteDocument.revision`) in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T030 [US1] Define `LayoutWidths` (`LayoutWidths.left`, `LayoutWidths.center`, `LayoutWidths.right`), `CollapsedPanels` (`CollapsedPanels.left`, `CollapsedPanels.right`), `VaultConfig` (`VaultConfig.font_family`, `VaultConfig.font_size`, `VaultConfig.theme_id`, `VaultConfig.layout_widths`, `VaultConfig.collapsed_panels`, `VaultConfig.daily_notes_folder`, `VaultConfig.templates_folder` with `#[serde(default)]`), `ThemeMode`, and `ThemeDefinition` (`ThemeDefinition.id`, `ThemeDefinition.name`, `ThemeDefinition.mode`, `ThemeDefinition.tokens`) in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T031 [US1] Define `GraphNodeKind`, `GraphNode` (`GraphNode.id`, `GraphNode.label`, `GraphNode.kind`, `GraphNode.degree`), `GraphEdgeKind`, `GraphEdge` (`GraphEdge.source`, `GraphEdge.target`, `GraphEdge.kind`), `VaultGraphSnapshot` (`VaultGraphSnapshot.nodes`, `VaultGraphSnapshot.edges`), and `GraphQuery` (`GraphQuery.include_tags`, `GraphQuery.center_path`, `GraphQuery.depth`) in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T032 [US1] Extend domain traits with default-stubbed v2.0 methods (`VaultStorage::read_config`, `VaultStorage::save_config`, `VaultStorage::list_themes`, `WikiLinkParser::extract_properties`, `WikiLinkParser::extract_tags`, `LinkGraph::upsert_note_tags`, `LinkGraph::snapshot`, `SearchIndex::upsert_note_metadata`) in `crates/vault_core/src/domain.rs` per `contracts/domain-contracts.md`
- [X] T033 [US1] Add unit tests verifying JSON round-trips, golden wire shapes, `VaultConfig` partial-JSON default fallback, untagged `PropertyValue` serialization, `VaultGraphSnapshot`/`GraphQuery` serialization, and trait object safety for all v2.0 types in `crates/vault_core/src/domain.rs`

**Checkpoint**: User Story 1 complete — `domain.rs` v2.0 contracts frozen and independently verified with `cargo test -p vault_core --offline`.

---

## Phase 4: User Story 2 - Desarrollo Paralelo de Interfaz con Contratos Espejo y Mocks Funcionales (Priority: P2)

**Goal**: Provide 1:1 TypeScript mirror contracts (`src/types/contracts.ts`) and a stateful in-memory mock + Tauri IPC client (`src/services/ipc.ts`) covering all 12 frozen commands and `vault-changed` events.

**Independent Test**: Run `npm run typecheck` and `npm test` to verify all 12 mock commands (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo` global & local + the 8 v1.0 commands), session mutations, `VaultError` rules, and `vault-changed` multi-subscriber unsubscribe behavior.

### v1.0 Baseline (Completed)

- [X] T014 [P] [US2] Create 1:1 TypeScript mirror interfaces and unions for `NoteDocument` (`NoteDocument.path`, `NoteDocument.title`, `NoteDocument.content`, `NoteDocument.html`, `NoteDocument.backlinks`, `NoteDocument.broken_links`), `VaultNode` (`VaultNode.name`, `VaultNode.path`, `VaultNode.is_dir`, `VaultNode.children`), `SearchHit` (`SearchHit.path`, `SearchHit.title`, `SearchHit.snippet`, `SearchHit.score`), `ExternalChangeEvent` (`ExternalChangeEvent.Created`, `ExternalChangeEvent.Modified`, `ExternalChangeEvent.Deleted`, `ExternalChangeEvent.Renamed`), and `VaultError` (`VaultError.NotFound`, `VaultError.AlreadyExists`, `VaultError.PathTraversal`, `VaultError.InvalidName`, `VaultError.VaultNotOpen`, `VaultError.IoError`) in `src/types/contracts.ts` citing `data-model.md`
- [X] T015 [US2] Implement typed client interface for the 8 IPC commands (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`) and `subscribeVaultChanged` / `emitMockVaultChange` in `src/services/ipc.ts` per `contracts/ipc-contracts.md`
- [X] T016 [US2] Populate realistic in-memory mock vault fixture (folders, `[[wikilinks]]`, backlinks, >=1 broken link, search snippets) and enforce all validation rules (`VaultNotOpen`, `PathTraversal`, `InvalidName`, `AlreadyExists`, `guardar_nota` always returning `NotFound` when missing, `previsualizar_md("")` returning `""`, `buscar_notas` returning `[]` on empty/no-match) in `src/services/ipc.ts`
- [X] T017 [P] [US2] Create minimal React `19.3.1` entry point validating `contracts.ts` and `ipc.ts` integration in `index.html`, `src/main.tsx`, and `src/App.tsx`
- [X] T018 [US2] Add automated `node --test` contract tests covering all 8 mock commands, in-session mutations, edge-case `VaultError` returns, golden-JSON wire parity checks against `domain.rs` shapes, and independent multi-subscriber `vault-changed` lifecycle in `src/services/ipc.test.ts`

### v2.0 Contract Evolution

- [X] T034 [P] [US2] Extend `src/types/contracts.ts` with 1:1 TypeScript mirror types for `PropertyValue`, `NoteDocument.properties`, `NoteDocument.tags`, `LayoutWidths` (`LayoutWidths.left`, `LayoutWidths.center`, `LayoutWidths.right`), `CollapsedPanels` (`CollapsedPanels.left`, `CollapsedPanels.right`), `VaultConfig` (`VaultConfig.font_family`, `VaultConfig.font_size`, `VaultConfig.theme_id`, `VaultConfig.layout_widths`, `VaultConfig.collapsed_panels`, `VaultConfig.daily_notes_folder`, `VaultConfig.templates_folder`), `ThemeMode`, `ThemeDefinition` (`ThemeDefinition.id`, `ThemeDefinition.name`, `ThemeDefinition.mode`, `ThemeDefinition.tokens`), `GraphNodeKind`, `GraphNode` (`GraphNode.id`, `GraphNode.label`, `GraphNode.kind`, `GraphNode.degree`), `GraphEdgeKind`, `GraphEdge` (`GraphEdge.source`, `GraphEdge.target`, `GraphEdge.kind`), `VaultGraphSnapshot` (`VaultGraphSnapshot.nodes`, `VaultGraphSnapshot.edges`), and `GraphQuery` (`GraphQuery.include_tags`, `GraphQuery.center_path`, `GraphQuery.depth`) citing `data-model.md`
- [X] T035 [US2] Extend `VaultIpcClient`, `createTauriIpcClient`, and `MockVaultProvider` in `src/services/ipc.ts` with the 4 new typed IPC commands (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) per `contracts/ipc-contracts.md`
- [X] T036 [US2] Populate realistic v2.0 in-memory mock fixtures in `src/services/ipc.ts` (notes with `properties` and `tags`, default `VaultConfig` with in-session persistence and `InvalidName` validation, built-in preset `ThemeDefinition[]` with `--mm-*` tokens, and unified `VaultGraphSnapshot` supporting `include_tags`, `center_path`, and `depth` while enforcing `VaultNotOpen` before `abrir_boveda`)
- [X] T037 [US2] Extend `src/services/ipc.test.ts` with automated contract tests covering all 12 commands (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo` global & local with/without tags), `VaultNotOpen`/`InvalidName`/`PathTraversal` error guards, and golden JSON wire parity for `PropertyValue`, `VaultConfig`, `ThemeDefinition`, and `VaultGraphSnapshot`

**Checkpoint**: User Story 2 complete — Frontend developers can build v2.0 UI features against `src/services/ipc.ts` mocks independently.

---

## Phase 5: User Story 3 - Esqueleto Integral Verificable y Aislado sin Colisiones (Priority: P3)

**Goal**: Preserve all existing v1.0 module implementations intact while wiring minimal v2.0 compatibility stubs in `VaultService` and thin `<= 15`-line `src-tauri` command wrappers for the 4 new IPC commands, keeping Zero-Collision isolation and clean workspace compilation (`FR-014`, `SC-004`).

**Independent Test**: Run `cargo test --workspace --offline` and verify zero cross-imports between sibling modules, zero `tauri` deps in `vault_core`, and `<= 15` effective lines per `#[tauri::command]` across all 12 commands without `panic!`.

### v1.0 Baseline (Completed)

- [X] T019 [P] [US3] Create empty `VaultStorage` stub importing only `crate::domain` in `crates/vault_core/src/storage/mod.rs`
- [X] T020 [P] [US3] Create empty `MarkdownRenderer` stub importing only `crate::domain` in `crates/vault_core/src/renderer/mod.rs`
- [X] T021 [P] [US3] Create empty `WikiLinkParser` stub importing only `crate::domain` in `crates/vault_core/src/parser/mod.rs`
- [X] T022 [P] [US3] Create empty `LinkGraph` stub importing only `crate::domain` in `crates/vault_core/src/graph/mod.rs`
- [X] T023 [P] [US3] Create empty `SearchIndex` stub importing only `crate::domain` in `crates/vault_core/src/search/mod.rs`
- [X] T024 [US3] Create `VaultService` coordinator stub wiring the 5 module traits and returning controlled `VaultError` stubs in `crates/vault_core/src/service.rs` (depends on T019–T023)
- [X] T025 [US3] Implement thin `<= 15`-line `#[tauri::command(rename_all = "snake_case")]` stub handlers for the 8 commands + `vault-changed` channel registration returning `Result<T, VaultError>` without `panic!` in `src-tauri/src/lib.rs` and `src-tauri/src/main.rs`

### v2.0 Compatibility & Thin IPC Registration

- [X] T038 [US3] Update existing v1.0 `NoteDocument` constructors in `crates/vault_core/src/service.rs` (and any affected tests in `crates/vault_core/`) to initialize `properties: BTreeMap::new()` and `tags: Vec::new()` without modifying v1.0 logic, and add thin v2.0 `VaultService` stub methods (`read_config`, `save_config`, `list_themes`, `get_graph`) enforcing `VaultNotOpen` when no vault is open (`FR-014`)
- [X] T039 [US3] Register the 4 new thin `<= 15`-line `#[tauri::command(rename_all = "snake_case")]` handlers (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) delegating to `VaultService` without `panic!` or business logic in `src-tauri/src/lib.rs` per `contracts/ipc-contracts.md`

**Checkpoint**: User Story 3 complete — Full workspace compiles cleanly with Zero-Collision isolation and all 12 Tauri commands registered.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: End-to-end validation across Rust, Tauri, and TypeScript/React per `quickstart.md` and `constitution.md` v2.0.0.

- [X] T026 [P] Verify Zero-Collision imports (no cross-module `use crate::{storage,renderer,parser,graph,search}` outside `service.rs`) and absence of `tauri` / `tauri-plugin-fs` in `crates/vault_core/Cargo.toml` and `src-tauri/Cargo.toml`
- [X] T027 [P] Verify 1:1 structural parity between `crates/vault_core/src/domain.rs` and `src/types/contracts.ts` and confirm all `src-tauri/src/lib.rs` commands are `<= 15` effective lines without `panic!`/`unwrap()`
- [X] T028 Run full `quickstart.md` validation (`cargo test --workspace`, `npm run typecheck`, `npm run build`, `npm test`)
- [X] T040 [P] Re-verify Zero-Collision imports, zero `tauri`/`tauri-plugin-fs` deps in `crates/vault_core/Cargo.toml` and `src-tauri/Cargo.toml`, and `<= 15` effective lines without `panic!`/`unwrap()` across all 12 commands in `src-tauri/src/lib.rs`
- [X] T041 Run full v2.0 `quickstart.md` validation (`cargo test --workspace --offline`, `npm run typecheck`, `npm test`, `npm run build`) and confirm 0 errors and 0 regressions on v1.0 tests

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 & Phase 2**: Already completed in v1.0 (`T001`–`T008`).
- **Phase 3 (US1 — `T029`–`T033`)**: Must complete first so `crates/vault_core/src/domain.rs` is frozen before `T038`/`T039`.
- **Phase 4 (US2 — `T034`–`T037`)**: `T034` can run in parallel with `T029`–`T033` (different files, driven by `data-model.md`); `T035`–`T037` follow `T034`.
- **Phase 5 (US3 — `T038`–`T039`)**: Depends on `T029`–`T032` (`domain.rs` v2.0 types & trait methods).
- **Phase 6 (Polish — `T040`–`T041`)**: Depends on `T029`–`T039`.

### Parallel Opportunities

- `T029`–`T032` (Rust `domain.rs`) and `T034` (TypeScript `src/types/contracts.ts`) can execute in parallel since both implement the frozen schema in `data-model.md`.
- Once `T032` completes, `T038` (`service.rs`) and `T035`–`T037` (`src/services/ipc.ts` & `ipc.test.ts`) can execute in parallel.

### Parallel Example: Phase 1 v2.0 Evolution

```bash
# Contract freezing in parallel across Rust and TypeScript:
Task T029-T032: Extend DTOs & default-stubbed traits in crates/vault_core/src/domain.rs
Task T034:      Mirror v2.0 DTOs in src/types/contracts.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 — Domain Contracts Frozen)
1. Execute `T029`–`T033` in `crates/vault_core/src/domain.rs`.
2. **STOP and VALIDATE**: Run `cargo test -p vault_core --offline` (after `T038` if `service.rs` needs `NoteDocument` fields to compile).

### Incremental Delivery (Complete Phase 1 of `v2-evolution`)
1. Complete `US1` (`T029`–`T033`) + `US3` (`T038`–`T039`) → Rust workspace and all 12 Tauri commands compile cleanly.
2. Complete `US2` (`T034`–`T037`) → TypeScript contracts, 12-command mock/Tauri client, and parity tests pass.
3. Complete `Phase 6` (`T040`–`T041`) → Full `quickstart.md` validation passes with zero regressions, ready to commit Phase 1 on `v2-evolution`.


---

## Phase 7: Convergence

- [X] T042 Fix `MockVaultProvider.guardar_config` in `src/services/ipc.ts` to return `VaultError` `PathTraversal` (instead of `InvalidName`) when `daily_notes_folder` or `templates_folder` contains `..`, absolute paths, or Windows drive prefixes, keeping `InvalidName` for empty/invalid names and out-of-range `font_size`, and update `src/services/ipc.test.ts` accordingly per `FR-013` / `US2/AC2` (contradicts)
- [X] T043 Extend `src/services/ipc.test.ts` to verify `VaultNotOpen` on `guardar_config`, `createTauriIpcClient` transport forwarding for `leer_config`, `guardar_config`, `listar_temas`, and `obtener_grafo`, and golden JSON wire-shape parity checks for `PropertyValue`, `VaultConfig`, `ThemeDefinition`, and `VaultGraphSnapshot` per `SC-003` (partial)
