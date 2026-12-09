---

description: "Task list for 001-core-foundation implementation"
---

# Tasks: Fundación del Núcleo y Contratos Congelados (`001-core-foundation`)

**Input**: Design documents from `/specs/001-core-foundation/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/domain-contracts.md](./contracts/domain-contracts.md), [contracts/ipc-contracts.md](./contracts/ipc-contracts.md), [quickstart.md](./quickstart.md)

**Tests**: Included where explicitly required by `spec.md` Independent Tests and Constitution Principle VI (domain contract serialization/trait tests, mock IPC contract tests, and workspace/build verification).

**Organization**: Tasks are grouped by user story (`US1`, `US2`, `US3`) to enable independent implementation and verification.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (`US1`, `US2`, `US3`)
- Exact file paths are included in every task description

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Pin toolchain versions and initialize Cargo workspace + Node/Vite/React/TypeScript configuration without real business logic (`FR-014`).

- [X] T001 [P] Pin Rust `1.100.1` toolchain in `rust-toolchain.toml` and Node.js `26.2.0` in `.nvmrc`
- [X] T002 [P] Create root Cargo workspace manifest (`members = ["crates/vault_core", "src-tauri"]`, `edition = "2024"`) in `Cargo.toml`
- [X] T003 [P] Initialize pure domain crate manifest with `serde 1` (derive), `serde_json 1`, and `thiserror 2` (and zero `tauri` or UI deps) in `crates/vault_core/Cargo.toml`
- [X] T004 [P] Initialize frontend manifest with `node >=26.2.0`, `react 19.3.1`, `react-dom 19.3.1`, `vite 8.4.2`, `typescript 7.0.2`, and scripts (`dev`, `build`, `typecheck` via `tsc --noEmit`, `test` via `node --test`) in `package.json`
- [X] T005 [P] Configure strict TypeScript compiler options and Vite bundler configuration in `tsconfig.json` and `vite.config.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Establish crate module visibility and Tauri v2 shell manifest required before user story implementation.

**⚠️ CRITICAL**: No user story implementation can begin until this phase is complete.

- [X] T006 Declare module tree (`domain`, `service`, `storage`, `renderer`, `parser`, `graph`, `search`) in `crates/vault_core/src/lib.rs`
- [X] T007 [P] Configure Tauri `2.13.0` crate manifest with `tauri-build 2` (`[build-dependencies]`) and `vault_core` path dependency (explicitly excluding `tauri-plugin-fs`) in `src-tauri/Cargo.toml`
- [X] T008 [P] Create `src-tauri/build.rs` (`tauri_build::build()`) and configure Tauri application window, build hooks, and minimal capabilities in `src-tauri/tauri.conf.json` and `src-tauri/capabilities/default.json`

**Checkpoint**: Workspace manifests and module tree ready — User Stories 1, 2, and 3 can proceed.

---

## Phase 3: User Story 1 - Congelación de Contratos Compartidos del Dominio (Priority: P1) 🎯 MVP

**Goal**: Freeze all 4 serializable DTOs, the 6-variant `VaultError`, and the 5 module trait boundaries in `crates/vault_core/src/domain.rs`.

**Independent Test**: Run `cargo test -p vault_core` to verify serde JSON round-trips for all 4 DTOs and all 6 `VaultError` `{ code, message }` variants, plus trait compilation.

### Implementation & Contract Tests for User Story 1

- [X] T009 [US1] Define `NoteDocument` (`NoteDocument.path`, `NoteDocument.title`, `NoteDocument.content`, `NoteDocument.html`, `NoteDocument.backlinks`, `NoteDocument.broken_links`) and `VaultNode` (`VaultNode.name`, `VaultNode.path`, `VaultNode.is_dir`, `VaultNode.children`) in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T010 [US1] Define `SearchHit` (`SearchHit.path`, `SearchHit.title`, `SearchHit.snippet`, `SearchHit.score`) and `ExternalChangeEvent` (`ExternalChangeEvent.Created`, `ExternalChangeEvent.Modified`, `ExternalChangeEvent.Deleted`, `ExternalChangeEvent.Renamed`) in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T011 [US1] Define `VaultError` with `#[serde(tag = "code", content = "message")]` covering `VaultError.NotFound`, `VaultError.AlreadyExists`, `VaultError.PathTraversal`, `VaultError.InvalidName`, `VaultError.VaultNotOpen`, and `VaultError.IoError` in `crates/vault_core/src/domain.rs` citing `data-model.md`
- [X] T012 [US1] Define the 5 pure-domain traits (`VaultStorage`, `WikiLinkParser`, `MarkdownRenderer`, `LinkGraph`, `SearchIndex`) using `domain.rs` + `std` types only in `crates/vault_core/src/domain.rs` per `contracts/domain-contracts.md`
- [X] T013 [US1] Add unit tests verifying JSON serialization/deserialization round-trips and exact JSON wire shapes (golden fixtures) for all 4 DTOs, all 6 `VaultError` `{ code, message }` variants, and trait object/signature compilation in `crates/vault_core/src/domain.rs`

**Checkpoint**: User Story 1 complete — `domain.rs` frozen and independently verified with `cargo test -p vault_core`.

---

## Phase 4: User Story 2 - Desarrollo Paralelo de Interfaz con Contratos Espejo y Mocks Funcionales (Priority: P2)

**Goal**: Provide 1:1 TypeScript mirror contracts (`src/types/contracts.ts`) and a stateful in-memory mock IPC client (`src/services/ipc.ts`) covering all 8 commands and `vault-changed` events.

**Independent Test**: Run `npm run typecheck` and `npm test` to verify all 8 mock commands, session mutations, error rules (`guardar_nota` → `NotFound`, `VaultNotOpen`, `PathTraversal`, `InvalidName`, `AlreadyExists`), and `vault-changed` multi-subscriber unsubscribe behavior.

### Implementation & Contract Tests for User Story 2

- [X] T014 [P] [US2] Create 1:1 TypeScript mirror interfaces and unions for `NoteDocument` (`NoteDocument.path`, `NoteDocument.title`, `NoteDocument.content`, `NoteDocument.html`, `NoteDocument.backlinks`, `NoteDocument.broken_links`), `VaultNode` (`VaultNode.name`, `VaultNode.path`, `VaultNode.is_dir`, `VaultNode.children`), `SearchHit` (`SearchHit.path`, `SearchHit.title`, `SearchHit.snippet`, `SearchHit.score`), `ExternalChangeEvent` (`ExternalChangeEvent.Created`, `ExternalChangeEvent.Modified`, `ExternalChangeEvent.Deleted`, `ExternalChangeEvent.Renamed`), and `VaultError` (`VaultError.NotFound`, `VaultError.AlreadyExists`, `VaultError.PathTraversal`, `VaultError.InvalidName`, `VaultError.VaultNotOpen`, `VaultError.IoError`) in `src/types/contracts.ts` citing `data-model.md`
- [X] T015 [US2] Implement typed client interface for the 8 IPC commands (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`) and `subscribeVaultChanged` / `emitMockVaultChange` in `src/services/ipc.ts` per `contracts/ipc-contracts.md`
- [X] T016 [US2] Populate realistic in-memory mock vault fixture (folders, `[[wikilinks]]`, backlinks, >=1 broken link, search snippets) and enforce all validation rules (`VaultNotOpen`, `PathTraversal`, `InvalidName`, `AlreadyExists`, `guardar_nota` always returning `NotFound` when missing, `previsualizar_md("")` returning `""`, `buscar_notas` returning `[]` on empty/no-match) in `src/services/ipc.ts`
- [X] T017 [P] [US2] Create minimal React `19.3.1` entry point validating `contracts.ts` and `ipc.ts` integration in `index.html`, `src/main.tsx`, and `src/App.tsx`
- [X] T018 [US2] Add automated `node --test` contract tests covering all 8 mock commands, in-session mutations, edge-case `VaultError` returns, golden-JSON wire parity checks against `domain.rs` shapes, and independent multi-subscriber `vault-changed` lifecycle in `src/services/ipc.test.ts`

**Checkpoint**: User Story 2 complete — Frontend developers can build UI against `src/services/ipc.ts` mocks independently.

---

## Phase 5: User Story 3 - Esqueleto Integral Verificable y Aislado sin Colisiones (Priority: P3)

**Goal**: Provide compilable empty stubs for all 5 domain modules, `VaultService`, and the thin `<= 15`-line `src-tauri` IPC adapter respecting Zero-Collision rules.

**Independent Test**: Run `cargo test --workspace` and verify zero cross-imports between sibling modules, zero `tauri` deps in `vault_core`, and `<= 15` effective lines per `#[tauri::command]` without `panic!`.

### Implementation for User Story 3

- [X] T019 [P] [US3] Create empty `VaultStorage` stub importing only `crate::domain` in `crates/vault_core/src/storage/mod.rs`
- [X] T020 [P] [US3] Create empty `MarkdownRenderer` stub importing only `crate::domain` in `crates/vault_core/src/renderer/mod.rs`
- [X] T021 [P] [US3] Create empty `WikiLinkParser` stub importing only `crate::domain` in `crates/vault_core/src/parser/mod.rs`
- [X] T022 [P] [US3] Create empty `LinkGraph` stub importing only `crate::domain` in `crates/vault_core/src/graph/mod.rs`
- [X] T023 [P] [US3] Create empty `SearchIndex` stub importing only `crate::domain` in `crates/vault_core/src/search/mod.rs`
- [X] T024 [US3] Create `VaultService` coordinator stub wiring the 5 module traits and returning controlled `VaultError` stubs in `crates/vault_core/src/service.rs` (depends on T019–T023)
- [X] T025 [US3] Implement thin `<= 15`-line `#[tauri::command(rename_all = "snake_case")]` stub handlers for the 8 commands + `vault-changed` channel registration returning `Result<T, VaultError>` without `panic!` in `src-tauri/src/lib.rs` and `src-tauri/src/main.rs`

**Checkpoint**: User Story 3 complete — Full workspace compiles cleanly with Zero-Collision isolation verified.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: End-to-end validation across Rust, Tauri, and TypeScript/React per `quickstart.md` and `constitution.md`.

- [X] T026 [P] Verify Zero-Collision imports (no cross-module `use crate::{storage,renderer,parser,graph,search}` outside `service.rs`) and absence of `tauri` / `tauri-plugin-fs` in `crates/vault_core/Cargo.toml` and `src-tauri/Cargo.toml`
- [X] T027 [P] Verify 1:1 structural parity between `crates/vault_core/src/domain.rs` and `src/types/contracts.ts` and confirm all `src-tauri/src/lib.rs` commands are `<= 15` effective lines without `panic!`/`unwrap()`
- [X] T028 Run full `quickstart.md` validation (`cargo test --workspace`, `npm run typecheck`, `npm run build`, `npm test`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately (T001–T005 in parallel).
- **Foundational (Phase 2)**: Depends on Setup (Phase 1) — blocks US1, US2, US3.
- **User Story 1 (Phase 3, P1 🎯 MVP)**: Depends on Phase 2 (`T006`). Produces `domain.rs`.
- **User Story 2 (Phase 4, P2)**: Depends on Phase 1 (`T004`, `T005`) and contract alignment with US1 (`T009`–T011).
- **User Story 3 (Phase 5, P3)**: Depends on Phase 2 (`T006`, `T007`) and US1 (`T009`–T012).
- **Polish (Phase 6)**: Depends on US1, US2, US3 completion.

### Parallel Opportunities

- **Phase 1**: `T001`–`T005` all run in parallel (separate config files).
- **Phase 2**: `T007` and `T008` run in parallel alongside `T006`.
- **Phase 4**: `T014` (`contracts.ts`) and `T017` (`main.tsx`/`App.tsx`) can run in parallel; `T018` tests validate `T015`–`T016`.
- **Phase 5**: `T019`–`T023` (the 5 isolated module stubs) all run in parallel with zero file overlap.
- **Cross-Story**: Once US1 (`domain.rs`) is complete, US2 (`src/`) and US3 (module stubs + `src-tauri`) can run completely in parallel.

### Parallel Example: User Story 3

```bash
# Launch all 5 isolated Zero-Collision module stubs simultaneously:
Task: "Create empty VaultStorage stub in crates/vault_core/src/storage/mod.rs"
Task: "Create empty MarkdownRenderer stub in crates/vault_core/src/renderer/mod.rs"
Task: "Create empty WikiLinkParser stub in crates/vault_core/src/parser/mod.rs"
Task: "Create empty LinkGraph stub in crates/vault_core/src/graph/mod.rs"
Task: "Create empty SearchIndex stub in crates/vault_core/src/search/mod.rs"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 (Setup) + Phase 2 (Foundational).
2. Complete Phase 3 (User Story 1: `domain.rs` + contract unit tests).
3. **STOP and VALIDATE**: Run `cargo test -p vault_core` — domain contracts are frozen and unblocked for downstream specs.

### Incremental Delivery

1. Setup + Foundational → Workspace & manifests ready.
2. Add User Story 1 (`domain.rs`) → Frozen Rust domain contracts (MVP).
3. Add User Story 2 (`contracts.ts`, `ipc.ts` mocks, minimal React shell) → Frontend UI development unblocked.
4. Add User Story 3 (5 module stubs, `VaultService`, thin `src-tauri` shell) → Full compilable Zero-Collision repository ready for parallel feature branches (`002`–`006`).
5. Run Phase 6 validation (`quickstart.md`).

---

## Phase 7: Convergence

- [X] T029 Update `VaultService::search_notes` in `crates/vault_core/src/service.rs` to return `Err(VaultError::VaultNotOpen(...))` when no vault is open (consistent with the other 5 vault-scoped stubs) per spec.md Edge Cases (Operación sin bóveda abierta) (partial)
- [X] T030 Expand golden-JSON wire-parity assertions in `src/services/ipc.test.ts` to cover all 4 `ExternalChangeEvent` variants (`Created`, `Modified`, `Deleted`, `Renamed`) and all 6 `VaultError` variants (`NotFound`, `AlreadyExists`, `PathTraversal`, `InvalidName`, `VaultNotOpen`, `IoError`) per SC-003 (partial)
