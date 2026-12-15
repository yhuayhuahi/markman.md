# Data Model: 001-core-foundation

**Spec**: [spec.md](./spec.md) | **Canonical Sources**: `crates/vault_core/src/domain.rs` ↔ `src/types/contracts.ts`

All DTOs and errors below are frozen in `domain.rs` (Rust) and mirrored 1:1 in `src/types/contracts.ts` (TypeScript). All vault paths use normalized forward-slash (`/`) relative paths from the open vault root.

## 1. Transfer Objects (DTOs)

### `NoteDocument`
Represents a complete Markdown note for editing and reading.

| Field | Rust Type | TypeScript Type | Constraints / Semantics |
|-------|-----------|-----------------|-------------------------|
| `path` | `String` | `string` | Relative normalized path ending in `.md` (e.g. `"projects/alpha.md"`). |
| `title` | `String` | `string` | Display title (derived from filename without `.md` or H1). |
| `content` | `String` | `string` | Raw UTF-8 Markdown source. |
| `revision` | `String` | `string` | Opaque content revision to send with `guardar_nota`. |
| `html` | `String` | `string` | Sanitized rendered HTML for preview/reading. |
| `backlinks` | `Vec<String>` | `string[]` | Normalized relative paths of notes linking to this note. |
| `broken_links` | `Vec<String>` | `string[]` | Unresolved `[[wikilink]]` targets referenced by this note. |

### `VaultNode`
Recursive tree node representing folders and `.md` files in the open vault.

| Field | Rust Type | TypeScript Type | Constraints / Semantics |
|-------|-----------|-----------------|-------------------------|
| `name` | `String` | `string` | Entry basename (e.g. `"alpha.md"` or `"projects"`). |
| `path` | `String` | `string` | Relative normalized path from vault root (`""` for root node). |
| `is_dir` | `bool` | `boolean` | `true` for directories, `false` for `.md` note files. |
| `children` | `Vec<VaultNode>` | `VaultNode[]` | Ordered child nodes (empty for files). |

### `SearchHit`
Single full-text search result ranked by relevance.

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

## 2. Closed Error Catalog (`VaultError`)

Serialized uniformly as `{ "code": VaultErrorCode, "message": string }`.

| Variant (`code`) | Trigger Condition |
|------------------|-------------------|
| `NotFound` | Target note or vault directory does not exist (includes `leer_nota`, `guardar_nota`, `eliminar_nota`, `renombrar_nota`). |
| `AlreadyExists` | Destination path already exists in `crear_nota` or `renombrar_nota`. |
| `PathTraversal` | Path attempts to escape vault root (`..`, absolute path outside root, external symlink). |
| `InvalidName` | Empty name, missing `.md` extension, or OS-disallowed filename characters. |
| `VaultNotOpen` | Command requiring an active vault (`leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `buscar_notas`) invoked before `abrir_boveda`. |
| `IoError` | Filesystem read/write/sync/encoding failure or unexpected I/O error. |
| `Conflict` | `guardar_nota` detected that the note revision on disk changed since it was last read. |

## 3. State & Validation Rules

- **Session state (mock & core)**: No vault is open initially; `abrir_boveda` transitions state to `Open(root)`. `previsualizar_md` is pure/stateless and succeeds even when no vault is open (`""` → `""`).
- **Save vs. Create**: `guardar_nota` strictly updates an existing note and ALWAYS fails with `NotFound` if the target does not exist; `crear_nota` strictly creates a new note and fails with `AlreadyExists` if it already exists.
- **Empty search**: `buscar_notas("")` or queries with no matches return `[]` without error when a vault is open (and `VaultNotOpen` when no vault is open).
