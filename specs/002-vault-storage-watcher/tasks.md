# Tasks: Gestor de Bóveda en Disco y Observador de Cambios Externos (002-vault-storage-watcher)

**Input**: Design documents from `/specs/002-vault-storage-watcher/`  
**Prerequisites**: [plan.md](file:///home/tooboe/Documentos/AcademicProjects/markman.md/specs/002-vault-storage-watcher/plan.md), [spec.md](file:///home/tooboe/Documentos/AcademicProjects/markman.md/specs/002-vault-storage-watcher/spec.md), [research.md](file:///home/tooboe/Documentos/AcademicProjects/markman.md/specs/002-vault-storage-watcher/research.md), [data-model.md](file:///home/tooboe/Documentos/AcademicProjects/markman.md/specs/002-vault-storage-watcher/data-model.md), [contracts/storage-contract.md](file:///home/tooboe/Documentos/AcademicProjects/markman.md/specs/002-vault-storage-watcher/contracts/storage-contract.md)

**Organization**: Tasks T001–T008 correspond to the completed v1.0 baseline (`[X]`). Tasks T009–T018 implement the v2.0 evolution (User Story 4: `.markman/` configuration and themes).

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., `US1`, `US2`, `US3`, `US4`)
- Exact file paths included in all task descriptions

---

## Baseline v1.0 (Completado)

- [X] T001 Dependencias `notify` y `tempfile` en crates/vault_core/Cargo.toml
- [X] T002 Validación de rutas en crates/vault_core/src/storage/paths.rs
- [X] T003 [US1] Escaneo y árbol en crates/vault_core/src/storage/scan.rs
- [X] T004 [US1] Apertura y lectura en crates/vault_core/src/storage/mod.rs
- [X] T005 [US2] Crear, guardar, renombrar y eliminar con escritura atómica en crates/vault_core/src/storage/mod.rs
- [X] T006 [US3] Observador anti-eco en crates/vault_core/src/storage/watcher.rs
- [X] T007 Pruebas sobre `tempfile` en crates/vault_core/src/storage/tests.rs
- [X] T008 Check same-file identity before allowing case-only renames in `crates/vault_core/src/storage/mod.rs` so case-sensitive filesystems return `VaultError::AlreadyExists` instead of overwriting a distinct note, and add a regression test in `crates/vault_core/src/storage/tests.rs` per FR-009 (partial)

---

## Phase 1: Setup (v2.0)

**Purpose**: Habilitar serialización/deserialización JSON en producción para `crates/vault_core`

- [X] T009 Promover `serde_json = "1"` de `[dev-dependencies]` a `[dependencies]` en crates/vault_core/Cargo.toml para serializar y deserializar `.markman/config.json` y `.markman/themes/*.json`

---

## Phase 2: Foundational (v2.0 — Blocking Prerequisites)

**Purpose**: Seguridad de rutas internas `.markman/` y aislamiento del observador de cambios externos antes de implementar la lógica de configuración y temas

**⚠️ CRITICAL**: Ninguna tarea de almacenamiento de `.markman/` en US4 debe integrarse antes de contar con resolución segura de symlinks y filtrado en el watcher.

- [X] T010 Implementar resolución segura para `.markman/`, `.markman/config.json`, `.markman/themes/` y `.markman/themes/*.json` con verificación de enlaces simbólicos que escapen la raíz de la bóveda (`VaultError::PathTraversal`) y validación de rutas relativas para carpetas en crates/vault_core/src/storage/paths.rs
- [X] T011 Verificar y reforzar el filtrado de eventos en crates/vault_core/src/storage/watcher.rs para garantizar que ningún archivo o temporal dentro de `.markman/` emita `ExternalChangeEvent` (FR-017)

**Checkpoint**: Rutas internas `.markman/` protegidas contra `PathTraversal` y observador aislado frente a escrituras de configuración/temas.

---

## Phase 3: User Story 4 - Persistencia Local Segura de Configuración y Temas en `.markman/` (Priority: P2)

**Goal**: Leer y persistir atómicamente `VaultConfig` en `.markman/config.json` con validación estricta y recuperación ante JSON corrupto, y listar temas JSON combinando presets neutros inspirados en Gemini/Obsidian con `.markman/themes/*.json`.

**Independent Test**: Ejecutar pruebas unitarias y de integración en `crates/vault_core/src/storage/tests.rs` sobre bóveda temporal validando `VaultNotOpen`, escritura atómica, recuperación limpia de JSON corrupto, restricciones de `VaultConfig` y `ThemeDefinition`, presets neutros (`one-dark-pro`, `paper-light`), symlinks y ausencia de `ExternalChangeEvent`.

### Implementation & Tests for User Story 4

- [X] T012 [P] [US4] Definir los presets neutros inspirados en Gemini/Obsidian (`one-dark-pro` oscuro por defecto y `paper-light` claro) con tokens base y de variantes Markdown (`--md-strong-color`, `--md-em-color`, `--md-heading-color` en `"inherit"`, `--md-code-color`, `--md-blockquote-color`, `--md-link-color`) en crates/vault_core/src/storage/config.rs (FR-016)
- [X] T013 [US4] Implementar `validate_config` en crates/vault_core/src/storage/config.rs validando `VaultConfig.font_family`, `VaultConfig.font_size`, `VaultConfig.theme_id`, `VaultConfig.daily_notes_folder` y `VaultConfig.templates_folder` según las restricciones de data-model.md (FR-014)
- [X] T014 [US4] Implementar `read_config` y `save_config` en crates/vault_core/src/storage/config.rs usando creación perezosa de `.markman/`, escritura atómica vía `write_atomically`, verificación de symlinks y retorno de `VaultConfig::default()` ante ausencia o JSON corrupto sin modificar el archivo en disco (FR-012, FR-013, FR-014, SC-004)
- [X] T015 [US4] Implementar `list_themes` en crates/vault_core/src/storage/config.rs combinando presets integrados con `.markman/themes/*.json`, validando `ThemeDefinition.id` según data-model.md (descartando `id` vacío, JSON corrupto o symlinks individuales que escapen `.markman/`), sobrescribiendo presets con igual `id` y ordenando determinísticamente por `id` (FR-015, FR-016, SC-005)
- [X] T016 [US4] Declarar `mod config;` e implementar `VaultStorage::read_config`, `VaultStorage::save_config` y `VaultStorage::list_themes` en `LocalVaultStorage` validando bóveda abierta (`VaultError::VaultNotOpen`) en crates/vault_core/src/storage/mod.rs (FR-012, FR-014, FR-015)
- [X] T017 [US4] Agregar pruebas en crates/vault_core/src/storage/tests.rs cubriendo `VaultNotOpen`, lectura/guardado atómico de `.markman/config.json`, recuperación de JSON corrupto sin borrado, validación de los 5 campos de `VaultConfig`, presets neutros y mezcla/sobrescritura/ordenamiento de `list_themes`, rechazo de symlinks en `.markman/` y supresión de `ExternalChangeEvent` (SC-004, SC-005, SC-006)

**Checkpoint**: User Story 4 completamente implementada y verificada de forma independiente sin romper US1–US3.

---

## Phase 4: Polish & Cross-Cutting Concerns

**Purpose**: Verificación integral de compilación, pruebas y calidad en `crates/vault_core`

- [X] T018 Ejecutar `cargo test -p vault_core --offline` y `cargo clippy -p vault_core --all-targets --offline` verificando 0 fallos, 0 advertencias y validación de escenarios en specs/002-vault-storage-watcher/quickstart.md

---

## Dependencies & Execution Order

### Phase Dependencies

- **Baseline v1.0 (T001–T008)**: Completado.
- **Setup (Phase 1 — T009)**: Sin dependencias pendientes; habilita `serde_json` en `crates/vault_core/src/`.
- **Foundational (Phase 2 — T010–T011)**: Depende de `T009` (para compilación conjunta) y bloquea la integración de US4 (`T014`–`T017`).
- **User Story 4 (Phase 3 — T012–T017)**: Depende de Phase 2 (`T010`, `T011`). `T012` puede desarrollarse en paralelo con Phase 2 al crear el nuevo módulo `config.rs`.
- **Polish (Phase 4 — T018)**: Depende de completar `T017`.

### Within User Story 4

- `T012` (presets neutros) → independiente en `config.rs` `[P]`
- `T013` (`validate_config`) → usa `paths.rs` (`T010`)
- `T014` (`read_config` / `save_config`) → depende de `T010` y `T013`
- `T015` (`list_themes`) → depende de `T010` y `T012`
- `T016` (cableado `LocalVaultStorage` en `mod.rs`) → depende de `T014` y `T015`
- `T017` (tests en `tests.rs`) → depende de `T011` y `T016`

### Parallel Example: User Story 4

```bash
# En paralelo una vez aprobado T009:
Task: "T010 Resolución segura de rutas .markman/ en crates/vault_core/src/storage/paths.rs"
Task: "T011 Reforzar filtrado de .markman/ en crates/vault_core/src/storage/watcher.rs"
Task: "T012 [P] [US4] Presets neutros Gemini/Obsidian en crates/vault_core/src/storage/config.rs"
```

---

## Implementation Strategy

### Incremental Delivery (v2.0)

1. Completar **Phase 1 (T009)** + **Phase 2 (T010–T011)** para habilitar `serde_json` y blindar rutas/watcher de `.markman/`.
2. Completar **Phase 3 (T012–T017)** implementando `config.rs`, integrando `LocalVaultStorage` y validando todos los escenarios con `tests.rs`.
3. Ejecutar **Phase 4 (T018)** para confirmar `cargo test` y `cargo clippy` limpios antes de converger y pasar a la siguiente spec (`003-markdown-and-links`).


---

## Phase 5: Convergence

- [X] T019 CRITICAL: Enforce `<vault>/.markman/` canonical confinement for `.markman/themes/*.json` symlinks in `crates/vault_core/src/storage/config.rs` (excluding symlinks pointing outside `.markman/`, even to another file inside the vault) and add a regression test in `crates/vault_core/src/storage/tests.rs` per Constitution IV / FR-016 (partial)
- [X] T020 Handle non-UTF-8 (`io::ErrorKind::InvalidData`) bytes in `.markman/config.json` inside `read_config` in `crates/vault_core/src/storage/config.rs` by returning `Ok(VaultConfig::default())` without modifying the file, and add a regression test in `crates/vault_core/src/storage/tests.rs` per FR-015 (partial)
- [X] T021 Fix the residual temporary-file check in `save_config_persists_atomically_and_never_emits_watcher_events` in `crates/vault_core/src/storage/tests.rs` to assert no `.tmp` / `.markman-*.tmp` files remain (currently checks `.tmp-`) per FR-017 / SC-002 (partial)
