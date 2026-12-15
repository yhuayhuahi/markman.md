# Storage Contract: `VaultStorage` & `.markman/` Persistence (v2.0)

**Feature**: `002-vault-storage-watcher`  
**Rust Trait**: `crate::domain::VaultStorage` (`crates/vault_core/src/domain.rs`)  
**Implementation**: `crate::storage::LocalVaultStorage` (`crates/vault_core/src/storage/mod.rs`)

## 1. Interfaz del Trait `VaultStorage`

### Operaciones de Bóveda y Notas (v1 — preservadas sin regresiones)

| Método | Firma | Garantías Clave |
| :--- | :--- | :--- |
| `open_vault` | `(&mut self, root_path: &str) -> Result<VaultNode, VaultError>` | Canonicaliza `root_path`, verifica directorio, detiene watcher previo, escanea árbol visible sin ocultos/`.markman/` ni symlinks. |
| `scan_tree` | `(&self) -> Result<VaultNode, VaultError>` | Requiere bóveda abierta; reescanea sin alterar la línea base `known` del watcher. |
| `read_note` | `(&self, relative_path: &str) -> Result<String, VaultError>` | Valida ruta normalizada `.md` y contención contra symlinks; lee UTF-8 bajo demanda. |
| `save_note` | `(&self, relative_path: &str, content: &str) -> Result<(), VaultError>` | Escritura atómica (`temp -> sync_all -> rename -> dir sync`) + actualización de `known` bajo candado (cero eco). |
| `create_note` | `(&self, relative_path: &str, content: &str) -> Result<(), VaultError>` | Crea carpetas padre si faltan; falla con `AlreadyExists` si ya existe; escritura atómica sin sobrescritura + cero eco. |
| `rename_note` | `(&self, old_path: &str, new_path: &str) -> Result<(), VaultError>` | Soporta renombrado solo de mayúsculas/minúsculas en FS case-insensitive; actualiza `known` bajo candado. |
| `delete_note` | `(&self, relative_path: &str) -> Result<(), VaultError>` | Elimina el archivo validado y remueve su entrada de `known`. |
| `watch_events` | `(&mut self) -> Result<Receiver<ExternalChangeEvent>, VaultError>` | Reemplaza watcher previo; debounce (`100 ms` silencio / `500 ms` máx); descarta `.markman/` y eventos de eco propio. |

### Operaciones de Configuración Local y Temas (v2.0 — nuevas)

#### `read_config(&self) -> Result<VaultConfig, VaultError>`
- **Precondición**: debe haber una bóveda abierta; en caso contrario retorna `Err(VaultError::VaultNotOpen(_))`.
- **Confinamiento**: valida que `.markman/` y `.markman/config.json` (si existen) no sean symlinks que escapen de `vault.root`; si escapan, retorna `Err(VaultError::PathTraversal(_))`.
- **Archivo ausente**: si `.markman/` o `.markman/config.json` no existen, retorna `Ok(VaultConfig::default())` sin crear directorios ni archivos.
- **JSON parcial**: si `.markman/config.json` es JSON válido con campos omitidos, `#[serde(default)]` completa los valores faltantes.
- **JSON corrupto / no UTF-8**: retorna `Ok(VaultConfig::default())` **sin modificar ni eliminar** el archivo existente en disco.

#### `save_config(&self, config: &VaultConfig) -> Result<VaultConfig, VaultError>`
- **Precondición**: debe haber una bóveda abierta (`VaultNotOpen` si no).
- **Validación**:
  - `daily_notes_folder` y `templates_folder`:
    - Si contienen `..`, empiezan por `/` o tienen prefijo de unidad Windows (`X:`): `Err(VaultError::PathTraversal(_))`.
    - Si quedan vacíos o contienen algún segmento inválido (oculto `.`, caracteres prohibidos `<>:"|?*`, control, fin en espacio/punto, dispositivo reservado Windows): `Err(VaultError::InvalidName(_))`.
  - `font_size`: debe estar en `10..=36` inclusive; si no, `Err(VaultError::InvalidName(_))`.
  - `font_family` y `theme_id`: `trim()` no puede estar vacío; si no, `Err(VaultError::InvalidName(_))`.
- **Confinamiento**: verifica que `.markman/` y `.markman/config.json` no escapen de `vault.root` por symlink (`PathTraversal`).
- **Persistencia**: crea `<vault>/.markman/` bajo demanda si no existe, serializa `config` a JSON legible (`serde_json::to_string_pretty`) y escribe atómicamente mediante `write_atomically` (`temp -> sync_all -> rename -> dir sync`).
- **Aislamiento del watcher**: no debe producir ningún `ExternalChangeEvent`.
- **Retorno**: `Ok(config.clone())` (con la configuración validada y persistida).

#### `list_themes(&self) -> Result<Vec<ThemeDefinition>, VaultError>`
- **Precondición**: debe haber una bóveda abierta (`VaultNotOpen` si no).
- **Confinamiento del directorio**: si `.markman/` o `.markman/themes/` existen como symlinks que escapan de `vault.root`, retorna `Err(VaultError::PathTraversal(_))`.
- **Presets integrados**: siempre incluye al menos `one-dark-pro` (`dark`) y `paper-light` (`light`), ambos con paleta neutra (inspiración Gemini/Obsidian) y tokens base + tokens Markdown (`--md-strong-color`, `--md-em-color`, `--md-heading-color`, `--md-code-color`, `--md-blockquote-color`, `--md-link-color`).
- **Temas locales (`.markman/themes/*.json`)**:
  - Si `.markman/themes/` no existe, retorna solo los presets integrados.
  - Solo inspecciona entradas con extensión `.json` (case-insensitive).
  - Si un archivo `.json` es un symlink cuyo destino canónico escapa de `<vault>/.markman/`, se excluye silenciosamente.
  - Si un archivo `.json` es inválido/corrupto o su `id.trim().is_empty()`, se excluye silenciosamente.
  - Si un tema local válido comparte `id` con un preset integrado, sobrescribe al preset.
- **Orden de salida**: lista ordenada determinísticamente por `id` ascendente.

## 2. Formatos JSON en `<vault>/.markman/`

### `<vault>/.markman/config.json`
```json
{
  "font_family": "Inter, system-ui, sans-serif",
  "font_size": 16,
  "theme_id": "one-dark-pro",
  "layout_widths": { "left": 25, "center": 50, "right": 25 },
  "collapsed_panels": { "left": false, "right": false },
  "daily_notes_folder": "diario",
  "templates_folder": "templates"
}
```

### `<vault>/.markman/themes/<tema>.json`
```json
{
  "id": "mi-tema",
  "name": "Mi Tema Personalizado",
  "mode": "dark",
  "tokens": {
    "--bg-primary": "#131314",
    "--text-primary": "#e3e3e3",
    "--md-strong-color": "#8ab4f8",
    "--md-em-color": "#c58af9",
    "--md-heading-color": "#ffffff"
  }
}
```
