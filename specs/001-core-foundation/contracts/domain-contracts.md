# Domain Module Contracts (`crates/vault_core/src/domain.rs`)

**Spec**: [../spec.md](../spec.md) | **Data Model**: [../data-model.md](../data-model.md)

All 5 module boundaries below are defined exclusively in `crates/vault_core/src/domain.rs`. No sibling module (`storage/`, `renderer/`, `parser/`, `graph/`, `search/`) may import another sibling module; only `service.rs` (`VaultService`) coordinates them.

## 1. `VaultStorage` (Implemented by `storage/`)
Handles local vault scanning, atomic file persistence, path-traversal protection, and external file watching.

- `open_vault(&mut self, root_path: &str) -> Result<VaultNode, VaultError>`
- `scan_tree(&self) -> Result<VaultNode, VaultError>`
- `read_note(&self, relative_path: &str) -> Result<String, VaultError>`
- `save_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError>` *(returns `NotFound` if note does not exist; atomic temp+sync+rename)*
- `create_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError>` *(returns `AlreadyExists` if note exists)*
- `rename_note(&self, old_path: &str, new_path: &str) -> Result<(), VaultError>`
- `delete_note(&self, relative_path: &str) -> Result<(), VaultError>`
- `watch_events(&mut self) -> Result<std::sync::mpsc::Receiver<ExternalChangeEvent>, VaultError>`

## 2. `WikiLinkParser` (Implemented by `parser/`)
Pure, stateless `[[wikilink]]` extraction and target resolution.

- `extract_wikilinks(&self, markdown: &str) -> Vec<String>` *(ignores fenced/inline code blocks; normalizes target reference)*
- `resolve_wikilink(&self, target: &str, existing_paths: &[String]) -> Option<String>` *(returns canonical relative path or `None` if broken)*

## 3. `MarkdownRenderer` (Implemented by `renderer/`)
Pure, stateless Markdown-to-sanitized-HTML transformation.

- `render_html(&self, markdown: &str, existing_paths: &[String]) -> String` *(renders Markdown + wikilink anchors/broken markers and strips XSS vectors; empty input returns `""`)*

## 4. `LinkGraph` (Implemented by `graph/`)
In-RAM directed graph of outgoing links, backlinks, and broken links.

- `hydrate(&mut self, notes_links: Vec<(String, Vec<String>)>, existing_paths: &[String])`
- `upsert_note(&mut self, path: &str, targets: &[String], existing_paths: &[String])`
- `remove_note(&mut self, path: &str)`
- `rename_note(&mut self, old_path: &str, new_path: &str)`
- `backlinks_for(&self, path: &str) -> Vec<String>`
- `broken_links_for(&self, path: &str) -> Vec<String>`

## 5. `SearchIndex` (Implemented by `search/`)
In-RAM lightweight plain-text search index (no HTML cached).

- `hydrate(&mut self, notes: Vec<(String, String, String)>)` *(tuples of `(path, title, plain_content)`)*
- `upsert_note(&mut self, path: &str, title: &str, plain_content: &str)`
- `remove_note(&mut self, path: &str)`
- `rename_note(&mut self, old_path: &str, new_path: &str, new_title: &str)`
- `search(&self, query: &str) -> Vec<SearchHit>`
