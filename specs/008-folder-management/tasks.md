# Tasks: 008-folder-management

## Phase 1: Contrato (cambio atómico previo)
- [X] T001 Métodos de carpeta en `VaultStorage` en crates/vault_core/src/domain.rs

## Phase 2: Núcleo
- [X] T002 [US1] Validación de nombres de carpeta en crates/vault_core/src/storage/paths.rs
- [X] T003 [US1] Escaneo de subárbol en crates/vault_core/src/storage/scan.rs
- [X] T004 [US1] `create_folder` en crates/vault_core/src/storage/mod.rs
- [X] T005 [US2] `rename_folder` en crates/vault_core/src/storage/mod.rs
- [X] T006 [US3] `delete_folder` en crates/vault_core/src/storage/mod.rs
- [X] T007 Pruebas de storage en crates/vault_core/src/storage/tests.rs
- [X] T008 Coordinación de índices en crates/vault_core/src/service.rs
- [X] T009 Pruebas de servicio en crates/vault_core/tests/vault_service.rs

## Phase 3: Puente y cliente
- [X] T010 Comandos y puerta de paridad (12 → 15) en src-tauri/src/lib.rs y crates/vault_core/tests/constitution_gates.rs
- [X] T011 Cliente real y mock en src/services/ipc.ts
- [X] T012 Pruebas de cliente en src/services/ipc.test.ts

## Phase 4: Interfaz
- [X] T013 [US1] Icono y botón «Nueva carpeta» en src/components/icons/UiIcon.tsx y src/components/sidebar/Sidebar.tsx
- [X] T014 [US2] [US3] Acciones por carpeta en src/components/sidebar/FolderTree.tsx
- [X] T015 Modelo de rutas y pruebas en src/components/sidebar/sidebarModel.ts y shellLayoutModel.ts
- [X] T016 Pestañas al mover o eliminar en src/App.tsx

## Phase 5: Cierre
- [X] T017 Verificación completa (cargo test, clippy, typecheck, build, pruebas de frontend)
