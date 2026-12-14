# Tasks: 002-vault-storage-watcher

- [X] T001 Dependencias `notify` y `tempfile` en crates/vault_core/Cargo.toml
- [X] T002 Validación de rutas en crates/vault_core/src/storage/paths.rs
- [X] T003 [US1] Escaneo y árbol en crates/vault_core/src/storage/scan.rs
- [X] T004 [US1] Apertura y lectura en crates/vault_core/src/storage/mod.rs
- [X] T005 [US2] Crear, guardar, renombrar y eliminar con escritura atómica en crates/vault_core/src/storage/mod.rs
- [X] T006 [US3] Observador anti-eco en crates/vault_core/src/storage/watcher.rs
- [X] T007 Pruebas sobre `tempfile` en crates/vault_core/src/storage/tests.rs

## Phase 1: Convergence

- [X] T008 Check same-file identity before allowing case-only renames in `crates/vault_core/src/storage/mod.rs` so case-sensitive filesystems return `VaultError::AlreadyExists` instead of overwriting a distinct note, and add a regression test in `crates/vault_core/src/storage/tests.rs` per FR-009 (partial)
