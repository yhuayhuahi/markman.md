# Data Model: 001-core-foundation (v2.0 Evolution)

**Spec**: [spec.md](./spec.md) | **Canonical Sources**: `crates/vault_core/src/domain.rs` ↔ `src/types/contracts.ts`

All DTOs and errors below are frozen in `domain.rs` (Rust) and mirrored 1:1 in `src/types/contracts.ts` (TypeScript). All vault paths use normalized forward-slash (`/`) relative paths from the open vault root.

## 1. Transfer Objects (DTOs)

### `PropertyValue`
Closed value union for YAML frontmatter properties (`#[serde(untagged)]` in Rust).

| Variant (Rust) | TypeScript Type | JSON Wire Example |
|----------------|-----------------|-------------------|
| `Bool(bool)` | `boolean` | `true` |
| `Number(f64)` | `number` | `42` |
| `String(String)` | `string` | `"draft"` |
| `List(Vec<String>)` | `string[]` | `["rust", "sdd"]` |

### `NoteDocument`
Represents a complete Markdown note for editing and reading.

| Field | Rust Type | TypeScript Type | Constraints / Semantics |
|-------|-----------|-----------------|-------------------------|
| `path` | `String` | `string` | Relative normalized path ending in `.md` (e.g. `"projects/alpha.md"`). |
| `title` | `String` | `string` | Display title (derived from filename without `.md` or H1). |
| `content` | `String` | `string` | Raw UTF-8 Markdown source. |
| `revision` | `String` | `string` | Opaque content revision to send with `guardar_nota`. |
| `html` | `String` | `string` | Sanitized rendered HTML for preview/reading. |
| `properties` | `BTreeMap<String, PropertyValue>` | `Record<string, PropertyValue>` | YAML frontmatter key-value map (empty map `{}` if absent). |
| `tags` | `Vec<String>` | `string[]` | Normalized unique `#tag` identifiers without leading `#` (empty `[]` if absent). |
| `backlinks` | `Vec<String>` | `string[]` | Normalized relative paths of notes linking to this note. |
| `broken_links` | `Vec<String>` | `string[]` | Unresolved `[[wikilink]]` targets referenced by this note. |

### `VaultNode`
Recursive tree node representing folders and `.md` files in the open vault.

| Field | Rust Type | TypeScript Type | Constraints / Semantics |
|-------|-----------|-----------------|-------------------------|
| `name` | `String` | `string` | Entry basename (e.g. `"alpha.md"` or `"projects"`). |
| `path` | `String` | `string` | Relative normalized path from vault root (`""` for root node). |
| `is_dir` | `bool` | `boolean` | `true` for directories, `false` for `.md` note files. |
| `children` | `Vec<VaultNode>` | `VaultNode[]` | Ordered child nodes (empty for files). `.markman/` is always excluded. |

### `SearchHit`
Single full-text, tag, or property search result ranked by relevance.

| Field | Rust Type | TypeScript Type | Constraints / Semantics |
|-------|-----------|-----------------|-------------------------|
| `path` | `String` | `string` | Normalized relative path of matching `.md` note. |
| `title` | `String` | `string` | Note display title. |
| `snippet` | `String` | `string` | Short context excerpt around the match. |
| `score` | `f32` | `number` | Positive relevance score for descending sort. |

### `ExternalChangeEvent`
Asynchronous filesystem notification emitted on the `vault-changed` channel.

| Variant | Fields (Rust & TS) | Semantics |
|---------|--------------------|-----------|
| `Created` | `kind: "Created"`, `path: string` | External creation of a visible `.md` note or folder. |
| `Modified` | `kind: "Modified"`, `path: string` | External content modification of a visible `.md` note. |
| `Deleted` | `kind: "Deleted"`, `path: string` | External deletion of a visible `.md` note or folder. |
| `Renamed` | `kind: "Renamed"`, `old_path: string`, `new_path: string` | External rename/move from `old_path` to `new_path`. |

### `LayoutWidths` & `CollapsedPanels`
Layout geometry sub-structures embedded in `VaultConfig` (`#[serde(default)]`).

| Struct | Field | Rust Type | TypeScript Type | Default |
|--------|-------|-----------|-----------------|---------|
| `LayoutWidths` | `left` | `u8` | `number` | `25` |
| `LayoutWidths` | `center` | `u8` | `number` | `50` |
| `LayoutWidths` | `right` | `u8` | `number` | `25` |
| `CollapsedPanels` | `left` | `bool` | `boolean` | `false` |
| `CollapsedPanels` | `right` | `bool` | `boolean` | `false` |

### `VaultConfig`
Local vault preferences persisted atomically in `.markman/config.json`. Deserialization uses `#[serde(default)]` so omitted fields automatically fall back to defaults.

| Field | Rust Type | TypeScript Type | Default / Semantics |
|-------|-----------|-----------------|---------------------|
| `font_family` | `String` | `string` | `"Inter, system-ui, sans-serif"` |
| `font_size` | `u16` | `number` | `16` (pixels) |
| `theme_id` | `String` | `string` | `"one-dark-pro"` |
| `layout_widths` | `LayoutWidths` | `LayoutWidths` | `{ left: 25, center: 50, right: 25 }` |
| `collapsed_panels` | `CollapsedPanels` | `CollapsedPanels` | `{ left: false, right: false }` |
| `daily_notes_folder` | `String` | `string` | `"diario"` |
| `templates_folder` | `String` | `string` | `"templates"` |

### `ThemeDefinition` & `ThemeMode`
Visual theme descriptor (built-in preset or loaded from `.markman/themes/*.json`).

| Field | Rust Type | TypeScript Type | Constraints / Semantics |
|-------|-----------|-----------------|-------------------------|
| `id` | `String` | `string` | Unique slug identifier (e.g. `"one-dark-pro"`, `"gemini-dark"`). |
| `name` | `String` | `string` | Human-readable display name. |
| `mode` | `ThemeMode` | `"dark" \| "light"` | Serialized as lowercase `"dark"` or `"light"`. |
| `tokens` | `BTreeMap<String, String>` | `Record<string, string>` | Map of CSS custom properties (`--mm-*`) to color/style values. |

### `VaultGraphSnapshot`, `GraphNode`, `GraphEdge` & `GraphQuery`
Serializable snapshot of the unified note + tag graph.

| Struct | Field | Rust Type | TypeScript Type | Constraints / Semantics |
|--------|-------|-----------|-----------------|-------------------------|
| `GraphNode` | `id` | `String` | `string` | Canonical note relative path (e.g. `"index.md"`) or `"tag:<name>"`. |
| `GraphNode` | `label` | `String` | `string` | Display label (note title or `"#tag"`). |
| `GraphNode` | `kind` | `GraphNodeKind` | `"note" \| "tag"` | Lowercase tagged enum string. |
| `GraphNode` | `degree` | `usize` | `number` | Total incident edges (in + out). |
| `GraphEdge` | `source` | `String` | `string` | Source `GraphNode.id`. |
| `GraphEdge` | `target` | `String` | `string` | Target `GraphNode.id`. |
| `GraphEdge` | `kind` | `GraphEdgeKind` | `"wikilink" \| "tag"` | Lowercase tagged enum string. |
| `VaultGraphSnapshot` | `nodes` | `Vec<GraphNode>` | `GraphNode[]` | All nodes included in the requested snapshot. |
| `VaultGraphSnapshot` | `edges` | `Vec<GraphEdge>` | `GraphEdge[]` | All edges whose endpoints belong to `nodes`. |
| `GraphQuery` | `include_tags` | `bool` | `boolean` (optional in IPC, default `true`) | Include `"tag"` nodes and `"tag"` edges when `true`. |
| `GraphQuery` | `center_path` | `Option<String>` | `string \| undefined` | When `None`, returns global graph; when `Some(path)`, returns local neighborhood. |
| `GraphQuery` | `depth` | `u8` | `number` (optional in IPC, default `1`) | Hop radius for local neighborhood when `center_path` is provided. |

## 2. Closed Error Catalog (`VaultError`)

Serialized uniformly as `{ "code": VaultErrorCode, "message": string }`. Zero new error variants are added for v2.0 (preserving the 6 foundational variants + `Conflict` introduced in feature `007`).

| Variant (`code`) | Trigger Condition |
|------------------|-------------------|
| `NotFound` | Target note or vault directory does not exist (includes `leer_nota`, `guardar_nota`, `eliminar_nota`, `renombrar_nota`). |
| `AlreadyExists` | Destination path already exists in `crear_nota` or `renombrar_nota`. |
| `PathTraversal` | Path attempts to escape vault root (`..`, absolute path outside root, external symlink) or `.markman/` boundary. |
| `InvalidName` | Empty name, missing `.md` extension, OS-disallowed filename characters, or invalid config parameters (e.g., invalid folder path/value). |
| `VaultNotOpen` | Command requiring an active vault (`leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) invoked before `abrir_boveda`. |
| `IoError` | Filesystem read/write/sync/encoding failure or unexpected I/O error. |
| `Conflict` | `guardar_nota` detected that the note revision on disk changed since it was last read. |

## 3. State & Validation Rules

- **Session state (mock & core)**: No vault is open initially; `abrir_boveda` transitions state to `Open(root)`. `previsualizar_md` is pure/stateless and succeeds even when no vault is open (`""` → `""`).
- **Save vs. Create**: `guardar_nota` strictly updates an existing note and ALWAYS fails with `NotFound` if the target does not exist; `crear_nota` strictly creates a new note and fails with `AlreadyExists` if it already exists.
- **Empty search**: `buscar_notas("")` or queries with no matches return `[]` without error when a vault is open (and `VaultNotOpen` when no vault is open).
- **Config & Theme Fallback**: If `.markman/config.json` is missing or contains corrupt JSON, `leer_config` returns `VaultConfig::default()` safely without error. If a file in `.markman/themes/*.json` is malformed, `listar_temas` skips it while still returning built-in presets and valid user themes.
