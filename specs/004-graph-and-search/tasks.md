# Tasks: Grafo de Enlaces e Índice de Búsqueda en Memoria (004-graph-and-search)

**Input**: Design documents from `/specs/004-graph-and-search/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/graph-and-search-api.md`, `quickstart.md`

**Tests**: Explicitly required by `FR-013`, `SC-001`–`SC-006`, and `quickstart.md`.

**Organization**: Tasks are grouped by user story in priority order (`US1` P1 → `US2` P2 → `US4` P2 → `US3` P3) to enable independent implementation and verification.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`, `[US4]`)
- Exact file paths included in every task

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm frozen domain contracts, existing dependencies, and clean v1 baseline before v2 evolution.

- [X] T001 Verify frozen `LinkGraph`/`SearchIndex` traits and DTOs in `crates/vault_core/src/domain.rs`, `unicode-normalization` in `crates/vault_core/Cargo.toml`, and passing v1 baseline via `cargo test -p vault_core --offline`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core internal data structures and lifecycle hooks in `MemoryLinkGraph` and `MemorySearchIndex` required by v2 user stories.

**⚠️ CRITICAL**: Must complete before User Story 4 implementation.

- [X] T002 [P] Add tag normalization helper and `MemoryLinkGraph.note_tags` / `MemoryLinkGraph.tag_notes` fields per `data-model.md`, wiring lifecycle sync (preserve in `upsert_note`, migrate in `rename_note`, purge orphans in `remove_note`, clear in `hydrate`) in `crates/vault_core/src/graph/mod.rs`
- [X] T003 [P] Add `NoteMetadata` (`NoteMetadata.tags`, `NoteMetadata.properties`), `FoldedProperty`, and `MemorySearchIndex.metadata` field per `data-model.md`, wiring lifecycle sync (preserve in `upsert_note`, migrate in `rename_note`, remove in `remove_note`, clear in `hydrate`) in `crates/vault_core/src/search/mod.rs`

**Checkpoint**: Foundational metadata/tag state and lifecycle invariants ready in both modules.

---

## Phase 3: User Story 1 - Grafo Bidireccional con Backlinks Instantáneos y Sanación de Enlaces Rotos (Priority: P1) 🎯 MVP

**Goal**: Garantizar backlinks instantáneos sin fantasmas, detección de enlaces rotos y sanación automática incremental ante creación, edición, renombrado y borrado.

**Independent Test**: Ejecutar `cargo test -p vault_core --lib --offline -- graph` y `cargo test -p vault_core --test link_resolution_parity --offline` verificando todas las transiciones en memoria sin acceso a disco ni dependencia de `search/`.

- [X] T004 [US1] Verify and harden bidirectional `MemoryLinkGraph.paths`, `MemoryLinkGraph.by_key`, `MemoryLinkGraph.by_name`, `MemoryLinkGraph.outgoing`, and `MemoryLinkGraph.referrers` (per `data-model.md` and `contracts/graph-and-search-api.md`) for backlinks, broken links, self-links, cycles, and automatic healing in `crates/vault_core/src/graph/mod.rs`
- [X] T005 [P] [US1] Verify and expand unit tests for backlinks, broken-link healing, repeated links, self-links, cycles, and deterministic ordering in `crates/vault_core/src/graph/tests.rs` and confirm parity via `crates/vault_core/tests/link_resolution_parity.rs`

**Checkpoint**: User Story 1 independently verified (MVP).

---

## Phase 4: User Story 2 - Búsqueda Rápida Insensible a Mayúsculas y Tildes con Relevancia y Contexto (Priority: P2)

**Goal**: Garantizar búsqueda textual rápida insensible a mayúsculas y tildes (conservando `ñ`), priorizando coincidencias de título con fragmentos UTF-8 seguros y actualizaciones incrementales.

**Independent Test**: Ejecutar `cargo test -p vault_core --lib --offline -- search` verificando relevancia título vs. cuerpo, normalización de tildes, cortes Unicode seguros y actualizaciones incrementales sin depender de `graph/`.

- [X] T006 [US2] Verify and harden `MemorySearchIndex.notes` (`Entry.title`, `Entry.body`, `Entry.folded_title`, `Entry.folded_body`) and `SearchHit` (`SearchHit.path`, `SearchHit.title`, `SearchHit.snippet`, `SearchHit.score`) per `data-model.md` for case/diacritic folding (preserving `ñ`), title-over-body scoring, and UTF-8 safe excerpts in `crates/vault_core/src/search/mod.rs`
- [X] T007 [P] [US2] Verify and expand unit tests for case/diacritic folding, title-over-body ranking, incremental updates, empty queries, and multibyte UTF-8/emoji snippet slicing in `crates/vault_core/src/search/tests.rs`

**Checkpoint**: User Story 2 independently verified.

---

## Phase 5: User Story 4 - Grafo Unificado (Notas + Etiquetas) y Búsqueda por `#tag` y `prop:valor` (Priority: P2)

**Goal**: Exponer el grafo unificado global y local (`note` + `tag`) mediante `LinkGraph::snapshot(&GraphQuery)` con purga de etiquetas huérfanas, y habilitar consultas estructuradas `#tag` y `prop:valor` combinadas con texto libre en `SearchIndex::search`.

**Independent Test**: Ejecutar `cargo test -p vault_core --lib --offline -- graph` y `cargo test -p vault_core --lib --offline -- search` validando `snapshot(&GraphQuery)` (global/local, `include_tags`, `depth`, purga de huérfanos) y filtros `#tag`/`prop:valor` sobre `Bool`, `Number`, `String` y `List`.

- [X] T008 [P] [US4] Implement `LinkGraph::upsert_note_tags` and `LinkGraph::snapshot(&self, query: &GraphQuery)` in `crates/vault_core/src/graph/mod.rs` constructing `GraphNode.id`, `GraphNode.label`, `GraphNode.kind`, `GraphNode.degree` and `GraphEdge.source`, `GraphEdge.target`, `GraphEdge.kind` (global & local undirected BFS up to `depth`, `depth == 0`, missing `center_path`, broken-link exclusion, orphan tag pruning, deterministic sorting per `data-model.md` and `contracts/graph-and-search-api.md`)
- [X] T009 [P] [US4] Implement `SearchIndex::upsert_note_metadata` and tolerant structured query parser + conjunctive (`AND`) matcher for `#tag`, `prop:valor` (including `prop:"valor con espacios"` and `FoldedProperty` variants `Bool`/`Number`/`String`/`List`), and filter-only scoring/snippets in `crates/vault_core/src/search/mod.rs` per `data-model.md` and `contracts/graph-and-search-api.md`
- [X] T010 [P] [US4] Add unit tests in `crates/vault_core/src/graph/tests.rs` covering `upsert_note_tags` normalization, orphan tag removal on edit/delete, tag migration on rename, `upsert_note` tag preservation, `hydrate` reset, and `snapshot(&GraphQuery)` (global `include_tags` true/false, local BFS `depth = 0/1/2`, missing `center_path`, cycles, broken-link exclusion, and deterministic ordering)
- [X] T011 [P] [US4] Add unit tests in `crates/vault_core/src/search/tests.rs` covering `upsert_note_metadata` lifecycle (order-independence, `upsert_note` preservation, `rename_note` migration, `remove_note`/`hydrate` cleanup), `#tag`, `prop:valor` across `Bool`/`Number`/`String`/`List`, quoted values with spaces, unclosed quotes without `panic!`, mixed `#tag + prop:valor + text`, and filter-only scoring/snippets

**Checkpoint**: User Story 4 independently verified across both `graph/` and `search/`.

---

## Phase 6: User Story 3 - Escalabilidad y Bajo Consumo de RAM en Bóvedas de Miles de Notas (Priority: P3)

**Goal**: Verificar que hidratación, consultas, actualizaciones incrementales, consistencia tras ≥200 mutaciones mixtas y huella de memoria cumplen los umbrales de `SC-001`, `SC-002`, `SC-003` y `SC-005` en bóvedas de ≥1.000 notas con enlaces, etiquetas y propiedades.

**Independent Test**: Ejecutar pruebas de consistencia (≥200 mutaciones) y `cargo test -p vault_core --release --test index_memory --offline -- --nocapture`, confirmando 100 % de paridad frente a reconstrucción desde cero, <250 ms hidratación, <15 ms consulta, <5 ms mutación y <25 MB RAM.

- [X] T012 [P] [US3] Extend 200+ mixed-mutation consistency tests in `crates/vault_core/src/graph/tests.rs` and `crates/vault_core/src/search/tests.rs` to assert exact parity with fresh hydration including unified `snapshot(&GraphQuery)` (notes + tags) and `#tag`/`prop:valor` search results per SC-003
- [X] T013 [P] [US3] Extend 1,000-note memory and latency verification in `crates/vault_core/tests/index_memory.rs` (including tags, properties, `snapshot(&GraphQuery)`, and `#tag`/`prop:valor` queries) to validate SC-001 (<250 ms hydration), SC-002 (<15 ms query / <5 ms update), and SC-005 (<25 MB live heap, 0 HTML)

**Checkpoint**: Scalability, consistency, and memory budgets verified.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Validación final de aislamiento *Zero-Collision*, lint estricto y ejecución completa de `quickstart.md`.

- [X] T014 Verify Zero-Collision static isolation (0 forbidden cross-imports in `crates/vault_core/src/graph/` and `crates/vault_core/src/search/`), run `cargo clippy -p vault_core --all-targets --offline -- -D warnings`, and execute all validation commands in `specs/004-graph-and-search/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies
- **Phase 1 (Setup)**: No dependencies.
- **Phase 2 (Foundational)**: Depends on Phase 1 (`T002` and `T003` run in parallel on separate modules).
- **Phase 3 (US1)** & **Phase 4 (US2)**: Can run in parallel after Phase 2.
- **Phase 5 (US4)**: Depends on Phase 2 (`T008`/`T010` in `graph/` and `T009`/`T011` in `search/` can run in parallel).
- **Phase 6 (US3)**: Depends on Phases 3, 4, and 5 (`T012` and `T013` run in parallel).
- **Phase 7 (Polish)**: Depends on all prior phases.

### Parallel Opportunities
- `T002` (`graph/mod.rs`) ∥ `T003` (`search/mod.rs`)
- `T008` (`graph/mod.rs`) ∥ `T009` (`search/mod.rs`)
- `T010` (`graph/tests.rs`) ∥ `T011` (`search/tests.rs`)
- `T012` (`graph/tests.rs`, `search/tests.rs`) ∥ `T013` (`tests/index_memory.rs`)

### Implementation Strategy
- **MVP**: Phase 1 + Phase 2 + Phase 3 (US1 — bidirectional graph with backlinks & healing).
- **Incremental Delivery**: Add Phase 4 (US2 — full-text search) → Phase 5 (US4 — unified note+tag graph & `#tag`/`prop:valor` search) → Phase 6 (US3 — 1,000-note scale/memory & 200+ mutation parity) → Phase 7 (Zero-Collision & Clippy gate).


---

## Phase 8: Convergence

- [X] T015 Optimize `MemoryLinkGraph::snapshot` in `crates/vault_core/src/graph/mod.rs` to eliminate redundant per-edge `String` allocations and `BTreeMap` lookups (e.g., compute degrees via borrowed keys or node indices and avoid cloning already-present keys) so global 1,000-note snapshots stay reliably well below the `< 15 ms` threshold in `cargo test -p vault_core --release --test index_memory --offline -- --nocapture` per SC-002 (partial)
