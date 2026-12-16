# Data Model: Almacenamiento y Observador de la Bóveda (v2.0)

**Feature**: `002-vault-storage-watcher`  
**Source of Truth (Frozen Contract)**: `crates/vault_core/src/domain.rs` (definido en `001-core-foundation`; sin modificaciones en esta spec).

## 1. Entidades de Dominio Consumidas y Retornadas

### `VaultNode`
Representa la jerarquía visible de carpetas y notas `.md` de la bóveda (excluyendo ocultos, `.markman/` y symlinks).

| Campo | Tipo | Reglas / Invariantes |
| :--- | :--- | :--- |
| `name` | `String` | Nombre de carpeta o archivo (raíz toma el nombre del directorio de la bóveda o `"vault"`). |
| `path` | `String` | Ruta relativa normalizada con `/` (`""` para la raíz). |
| `is_dir` | `bool` | `true` para carpetas, `false` para notas `.md`. |
| `children` | `Vec<VaultNode>` | Orden determinista: carpetas primero, luego notas; cada grupo ordenado alfabéticamente ignorando mayúsculas/minúsculas (desempate case-sensitive). |

### `ExternalChangeEvent`
Evento de dominio emitido por el *File Watcher* ante cambios externos reales sobre notas `.md` visibles (nunca sobre escrituras propias ni sobre `.markman/`).

| Variante | Campos | Cuándo se emite |
| :--- | :--- | :--- |
| `Created` | `path: String` | Aparece una nueva nota `.md` visible no emparejada como renombrado. |
| `Modified` | `path: String` | Cambia `len` o `modified` de una nota `.md` visible existente. |
| `Deleted` | `path: String` | Desaparece una nota `.md` visible no emparejada como renombrado. |
| `Renamed` | `old_path: String`, `new_path: String` | Un único borrado y una única creación en la misma ventana de debounce comparten exactamente `(len, modified)`. |

### `VaultConfig`
Preferencias locales de la bóveda persistidas en `<vault>/.markman/config.json`. Usa `#[serde(default)]` para completar campos ausentes en JSON parcial.

| Campo | Tipo | Valor por defecto | Validación en `save_config` |
| :--- | :--- | :--- | :--- |
| `font_family` | `String` | `"Inter, system-ui, sans-serif"` | `trim()` no vacío → si vacío, `VaultError::InvalidName` |
| `font_size` | `u16` | `16` | Rango `10..=36` inclusive → fuera de rango, `VaultError::InvalidName` |
| `theme_id` | `String` | `"one-dark-pro"` | `trim()` no vacío → si vacío, `VaultError::InvalidName` |
| `layout_widths` | `LayoutWidths` | `{ left: 25, center: 50, right: 25 }` | Campos `u8` (`left`, `center`, `right`) |
| `collapsed_panels` | `CollapsedPanels` | `{ left: false, right: false }` | Campos `bool` (`left`, `right`) |
| `daily_notes_folder` | `String` | `"diario"` | Ruta relativa de carpeta válida sin escape (`..`, `/`, unidad Windows → `PathTraversal`; vacía o segmento inválido/oculto → `InvalidName`) |
| `templates_folder` | `String` | `"templates"` | Mismas reglas que `daily_notes_folder` |

### `ThemeMode` y `ThemeDefinition`
Descriptor de tema visual, integrado como preset o cargado desde `<vault>/.markman/themes/*.json`.

| Campo | Tipo | Reglas / Invariantes |
| :--- | :--- | :--- |
| `id` | `String` | Identificador único no vacío (`trim()` no vacío); si es vacío en un `.json` local, el archivo se ignora. Un `id` local sobrescribe al preset con el mismo `id`. |
| `name` | `String` | Nombre legible para la UI. |
| `mode` | `ThemeMode` | `Dark` (`"dark"`) o `Light` (`"light"`). |
| `tokens` | `BTreeMap<String, String>` | Mapa determinista de variables CSS (`--bg-*`, `--text-*`, `--accent`, `--border`, `--code-bg`, `--broken-link`, y variantes Markdown `--md-strong-color`, `--md-em-color`, `--md-heading-color`, `--md-code-color`, `--md-blockquote-color`, `--md-link-color`). |

#### Presets Integrados (Neutros inspirados en Gemini / Obsidian)
- **`one-dark-pro`** (`ThemeMode::Dark`, `"Neutral Dark"`): preset oscuro neutro por defecto. Tokens de variantes Markdown (`--md-strong-color`, `--md-em-color`, `--md-heading-color`) en `"inherit"` para no alterar el color del texto base.
- **`paper-light`** (`ThemeMode::Light`, `"Neutral Light"`): preset claro neutro. Tokens de variantes Markdown (`--md-strong-color`, `--md-em-color`, `--md-heading-color`) en `"inherit"`.

### `VaultError` (Variantes emitidas por `storage/`)
- `VaultNotOpen(String)`: cualquier operación distinta de `open_vault` sin bóveda abierta.
- `PathTraversal(String)`: rutas absolutas, `..`, unidades Windows, o symlinks que escapan de `vault.root` (incluyendo `.markman/`, `.markman/config.json`, `.markman/themes/`, o `daily_notes_folder`/`templates_folder`).
- `InvalidName(String)`: nombre de nota sin `.md`, caracteres prohibidos, dispositivos reservados Windows, nombres ocultos en notas/carpetas, `font_size` fuera de `10..=36`, o `font_family`/`theme_id`/carpetas de configuración vacíos.
- `NotFound(String)`: bóveda o nota inexistente.
- `AlreadyExists(String)`: `create_note` o `rename_note` sobre un destino existente.
- `Conflict(String)`: `save_note_if_current` cuando el contenido en disco cambió antes del `rename`.
- `IoError(String)`: errores de E/S del sistema operativo o inicialización del watcher.

## 2. Estructuras Internas de `crates/vault_core/src/storage/`

- **`LocalVaultStorage`**: mantiene `vault: Option<Vault>` y `watcher: Option<RecommendedWatcher>`.
- **`Vault`**: almacena `root: PathBuf` (canonicalizado), `name: String` y `known: Arc<Mutex<Snapshot>>` compartido con el hilo del watcher para supresión determinista de eco.
- **`Snapshot`** (`BTreeMap<String, Option<Stamp>>`): instantánea de rutas relativas visibles (`None` para carpetas, `Some(Stamp { len, modified })` para notas `.md`). Nunca incluye entradas que comiencen por `.` (incluido `.markman/`).

## 3. Transiciones de Estado

```text
[Sin bóveda abierta]
   |-- open_vault(root) --> [Bóveda abierta (watcher inactivo)]
                               |-- watch_events() --> [Bóveda abierta + Watcher activo]
                               |-- open_vault(otra) -> detiene watcher anterior, reemplaza Vault
                               |-- read/save/create/rename/delete_note -> actualiza `known` bajo candado (0 eco)
                               |-- read_config / list_themes -> lectura confinada en .markman/ (sin crear ni borrar)
                               |-- save_config -> validación + escritura atómica en .markman/config.json (sin tocar `known` ni emitir eventos)
```
