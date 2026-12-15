# Implementation Plan: Almacenamiento y Observador de la Bóveda (v2.0)

**Branch**: `002-vault-storage-watcher` (evolución local sobre `v2-evolution`) | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-vault-storage-watcher/spec.md`

## Summary

Extender la implementación de `LocalVaultStorage` en `crates/vault_core/src/storage/` (que ya cubre apertura/escaneo, CRUD atómico de notas `.md`, protección contra *path-traversal* y *File Watcher* sin eco) para incorporar la persistencia confinada de configuración local (`.markman/config.json`) y la carga/fusión determinista de temas visuales (`.markman/themes/*.json` + presets integrados neutros `one-dark-pro` y `paper-light`), manteniendo aislamiento total respecto al árbol de notas y al *File Watcher*.

## Technical Context

**Language/Version**: Rust 1.100.1 (Edition 2024)  
**Primary Dependencies**: `notify = "9.0.0"`, `serde = "1"`, `serde_json = "1"` (promovida de `[dev-dependencies]` a `[dependencies]` en `crates/vault_core/Cargo.toml`), `thiserror = "2"`  
**Storage**: Sistema de archivos local — notas `.md` + carpeta confinada `<vault>/.markman/` (`config.json`, `themes/*.json`)  
**Testing**: `cargo test --offline -p vault_core storage` con bóvedas reales temporales mediante `tempfile = "3.27.0"`  
**Target Platform**: Escritorio multiplataforma (Linux, macOS, Windows) vía crate puro `vault_core`  
**Project Type**: Librería Rust pura (`crates/vault_core`, submódulo `storage/`)  
**Performance Goals**: Escaneo inicial de hasta 5.000 notas < 1 s (`SC-001`); propagación de eventos externos < 1 s (`SC-004`, debounce 100 ms / máx 500 ms); escritura de `.markman/config.json` sin disparar reescaneos del watcher  
**Constraints**: Zero-Collision (solo importa `crate::domain`), escritura atómica obligatoria (`temp -> sync_all -> rename`), cero `panic!` en producción, protección estricta contra *path-traversal* y symlinks externos  
**Scale/Scope**: Bóvedas locales de 1.000+ notas `.md` y decenas de temas `.json` en `.markman/themes/`

## Constitution Check

*GATE: Evaluado antes de Phase 0 y re-evaluado tras Phase 1.*

| Principio | Estado Pre-Diseño | Estado Post-Diseño | Evidencia |
| :--- | :---: | :---: | :--- |
| **I. Separación Estricta Core vs. UI** | PASS | PASS | Toda la lógica de I/O, validación y presets reside en `crates/vault_core/src/storage/`; cero dependencias de Tauri o UI. |
| **II. Aislamiento Zero-Collision** | PASS | PASS | `storage/` importa únicamente `crate::domain`, `std`, `notify` y `serde_json`. No importa `parser/`, `renderer/`, `graph/`, `search/` ni `service.rs`. `domain.rs` no se modifica. |
| **III. Arquitectura Híbrida de Tres Capas** | PASS | PASS | Todo efecto lateral de disco y observación del SO queda encapsulado en `storage/`. |
| **IV. Integridad de Datos y Seguridad** | PASS | PASS | Reutiliza `write_atomically` para `.markman/config.json`; valida confinamiento de `.markman/` contra symlinks y valida carpetas de `VaultConfig` contra `..`/rutas absolutas; preserva `config.json` corrupto sin sobrescribirlo; cero `panic!`. |
| **V. Rendimiento y Huella Mínima de RAM** | PASS | PASS | `.markman/` almacena exclusivamente `config.json` y `themes/*.json` (sin notas, caché HTML ni índices). Lectura de notas y configuración bajo demanda. |
| **VI. Contratos y Pruebas con `tempfile`** | PASS | PASS | Implementa exactamente los 11 métodos del trait congelado `VaultStorage` en `domain.rs`; validación integral con `tempfile`. |
| **VII. Exclusiones de Alcance Global** | PASS | PASS | Sin plugins, sin sincronización remota, sin telemetría ni migración de otras herramientas. |

**Gate Result**: PASS (0 violaciones, 0 desviaciones).

## Project Structure

### Documentation (this feature)

```text
specs/002-vault-storage-watcher/
├── spec.md                       # Especificación v2.0 clarificada
├── plan.md                       # Este archivo (plan de implementación v2.0)
├── research.md                   # Decisiones técnicas Phase 0
├── data-model.md                 # Entidades, validaciones y estados Phase 1
├── quickstart.md                 # Guía ejecutable de validación Phase 1
├── contracts/
│   └── storage-contract.md       # Contrato detallado de VaultStorage y .markman/
├── checklists/
│   └── requirements.md           # Checklist de calidad de la spec (16/16)
└── tasks.md                      # Generado en /speckit-tasks
```

### Source Code (repository root)

```text
crates/vault_core/
├── Cargo.toml                    # Promover `serde_json = "1"` a `[dependencies]`
└── src/
    └── storage/
        ├── mod.rs                # LocalVaultStorage (implementa los 11 métodos de VaultStorage)
        ├── paths.rs              # Validación de rutas de notas, carpetas de config y confinamiento `.markman/`
        ├── scan.rs               # Instantánea determinista y árbol `VaultNode` (excluye ocultos/`.markman/`)
        ├── watcher.rs            # Observador `notify` con filtro temprano de `.markman/` y supresión de eco
        ├── config.rs             # [NUEVO] `read_config`, `save_config`, `list_themes` y presets neutros
        └── tests.rs              # Suite unitaria e integración sobre `tempfile` (US1–US4)
```

## Module Design

1. **`crates/vault_core/Cargo.toml`**: mover `serde_json = "1"` de `[dev-dependencies]` a `[dependencies]`.
2. **`crates/vault_core/src/storage/paths.rs`**:
   - Mantener `normalize`, `resolve`, `is_note_name`, `io_error`.
   - Añadir `validate_folder_path(raw: &str) -> Result<String, VaultError>` para validar `daily_notes_folder` y `templates_folder` (`PathTraversal` ante `..`, `/` inicial o unidad Windows; `InvalidName` ante cadena vacía o segmentos inválidos/ocultos).
   - Añadir `resolve_markman_entry(root: &Path, relative_under_markman: &[&str]) -> Result<PathBuf, VaultError>` para verificar que `.markman/` y cualquier subruta existente no sean symlinks que escapen de `root`.
3. **`crates/vault_core/src/storage/config.rs`** *(nuevo)*:
   - `validate_config(config: &VaultConfig) -> Result<(), VaultError>`: valida `font_size` en `10..=36`, `font_family.trim()` y `theme_id.trim()` no vacíos, y ambas carpetas mediante `validate_folder_path`.
   - `read_config(root: &Path) -> Result<VaultConfig, VaultError>`: verifica confinamiento de `.markman/` y `.markman/config.json`; ante ausencia o JSON corrupto retorna `Ok(VaultConfig::default())` sin tocar el disco.
   - `save_config(root: &Path, config: &VaultConfig) -> Result<VaultConfig, VaultError>`: valida `config`, verifica confinamiento, crea `.markman/` bajo demanda, serializa con `serde_json::to_string_pretty` y persiste con `write_atomically`.
   - `builtin_presets() -> Vec<ThemeDefinition>`: define `one-dark-pro` (`Dark`, `"Neutral Dark"`) y `paper-light` (`Light`, `"Neutral Light"`) con paleta neutra Gemini/Obsidian y tokens base + Markdown (`--md-strong-color`, `--md-em-color`, `--md-heading-color` en `"inherit"`, más `--md-code-color`, `--md-blockquote-color`, `--md-link-color`).
   - `list_themes(root: &Path) -> Result<Vec<ThemeDefinition>, VaultError>`: verifica confinamiento de `.markman/` y `.markman/themes/`; fusiona presets con archivos `.json` válidos de `.markman/themes/` (omitiendo symlinks que escapen de `.markman/`, JSON corruptos e `id` vacíos), sobrescribiendo presets por `id` y retornando el vector ordenado por `id` ascendente.
4. **`crates/vault_core/src/storage/watcher.rs`**:
   - Añadir filtro temprano en el callback de `notify` para descartar eventos cuyas rutas pertenezcan exclusivamente a `<vault>/.markman/`, evitando reescaneos innecesarios al guardar preferencias.
5. **`crates/vault_core/src/storage/mod.rs`**:
   - Exponer `write_atomically` como `pub(super)` para `config.rs`.
   - Implementar `read_config`, `save_config` y `list_themes` en `impl VaultStorage for LocalVaultStorage`, exigiendo bóveda abierta vía `self.vault()?` y delegando en `config::*`.
6. **`crates/vault_core/src/storage/tests.rs`**:
   - Preservar todas las pruebas existentes (US1–US3) y añadir cobertura exhaustiva de US4 (config por defecto, JSON parcial, JSON corrupto preservado intacto, guardado atómico sin temporales ni eventos del watcher, exclusión de `.markman/` en `scan_tree`, validación de `VaultConfig`, symlinks en `.markman/` y `.markman/themes/*.json`, presets integrados y fusión/override/orden determinista de temas).

## Complexity Tracking

No hay violaciones de la Constitución que requieran justificación.

## Known Limitations

- Cada cambio externo fuera de `.markman/` reescanea los metadatos de la bóveda para calcular el diff de `Snapshot` (suficiente para bóvedas de 1.000+ notas dentro de SC-002/SC-003).
- Las pruebas de enlaces simbólicos se omiten automáticamente en Windows cuando el usuario no tiene privilegios para crear symlinks.
