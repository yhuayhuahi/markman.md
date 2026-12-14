# Tasks: 004-graph-and-search

- [X] T001 Dependencia `unicode-normalization` en crates/vault_core/Cargo.toml
- [X] T002 [US1] Grafo con backlinks, rotos y sanación en crates/vault_core/src/graph/mod.rs
- [X] T003 [US1] Pruebas de transiciones en crates/vault_core/src/graph/tests.rs
- [X] T004 [US2] Índice, relevancia y fragmentos en crates/vault_core/src/search/mod.rs
- [X] T005 [US2] Pruebas en crates/vault_core/src/search/tests.rs
- [X] T006 [US3] Rendimiento en crates/vault_core/tests/index_performance.rs
- [X] T007 Paridad de resolución en crates/vault_core/tests/link_resolution_parity.rs


## Phase 1: Convergence

- [X] T008 Add a 200+ mixed-mutation (upsert, rename, remove) consistency test in `crates/vault_core/src/search/tests.rs` comparing incremental `MemorySearchIndex` results against a freshly hydrated instance per SC-003 (partial)
