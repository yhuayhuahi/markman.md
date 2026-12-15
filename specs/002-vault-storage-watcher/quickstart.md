# Quickstart Validation Guide: Almacenamiento y Observador de la Bóveda (v2.0)

**Feature**: `002-vault-storage-watcher`  
**Contract**: [contracts/storage-contract.md](./contracts/storage-contract.md)  
**Data Model**: [data-model.md](./data-model.md)

## Prerrequisitos

- Toolchain de Rust instalado (`cargo`, `rustc`, `clippy`).
- Ejecutar desde la raíz del repositorio `/home/tooboe/Documentos/AcademicProjects/markman.md`.
- Modo offline soportado (sin acceso a red requerido).

## Comandos de Validación

### 1. Pruebas unitarias y de integración de `storage/` (bóvedas reales en `tempfile`)
```bash
cargo test --offline -p vault_core storage
```
**Resultado esperado**: 100 % de las pruebas de `crates/vault_core/src/storage/tests.rs` pasan en verde, cubriendo:
- **US1 (Apertura y escaneo)**: árbol determinista de carpetas/notas, exclusión de ocultos y `.markman/`, rechazo de rutas inexistentes o archivos no-directorio.
- **US2 (CRUD atómico y guardia de rutas)**: creación con carpetas anidadas, lectura, guardado atómico sin temporales huérfanos, renombrado (incluido case-only), borrado, bloqueo de `..`, rutas absolutas y symlinks externos.
- **US3 (*File Watcher* sin eco)**: detección de `Created`, `Modified`, `Deleted`, `Renamed` externos dentro de la ventana objetivo, cero eventos por escrituras propias ni por cambios dentro de `.markman/`.
- **US4 (Configuración local y temas en `.markman/`)**:
  - `read_config` devuelve `VaultConfig::default()` si no existe `.markman/config.json`, completa parciales y tolera JSON corrupto sin modificar ni borrar el archivo en disco.
  - `save_config` crea `.markman/` bajo demanda, persiste atómicamente, rechaza `PathTraversal` en `daily_notes_folder`/`templates_folder` y `InvalidName` en `font_size` fuera de `10..=36` o campos vacíos, y no dispara eventos del watcher ni aparece en `scan_tree()`.
  - `list_themes` incluye `one-dark-pro` y `paper-light` con tokens base y Markdown, carga `.markman/themes/*.json` válidos, sobrescribe presets por `id`, omite JSON corruptos/vacíos/symlinks que escapen de `.markman/`, y ordena determinísticamente por `id`.
  - Operaciones de configuración rechazan llamadas sin bóveda abierta (`VaultNotOpen`) y symlinks de `.markman/` que escapen de `vault.root` (`PathTraversal`).

### 2. Regresión del crate `vault_core` completo
```bash
cargo test --offline -p vault_core
```
**Resultado esperado**: todas las suites de `vault_core` (incluyendo `service` y contratos de `domain`) compilan y pasan sin regresiones.

### 3. Verificación de calidad y aislamiento (Clippy + Zero-Collision)
```bash
cargo clippy --offline -p vault_core --all-targets -- -D warnings
```
**Resultado esperado**: cero warnings ni errores; `crates/vault_core/src/storage/` importa únicamente `crate::domain`, `std`, `notify` y `serde_json`.
