# Domain Module Contracts (`crates/vault_core/src/domain.rs` — v2.0 Evolution)

**Spec**: [../spec.md](../spec.md) | **Data Model**: [../data-model.md](../data-model.md)

All 5 module boundaries below are defined exclusively in `crates/vault_core/src/domain.rs`. No sibling module (`storage/`, `renderer/`, `parser/`, `graph/`, `search/`) may import another sibling module; only `service.rs` (`VaultService`) coordinates them.

New v2.0 methods marked *(default stub in `001`)* provide minimal default implementations on the trait in `domain.rs` so existing v1.0 module implementations continue compiling cleanly until their owning v2.0 features (`002`, `003`, `004`) override them with real logic.

## 1. `VaultStorage` (Implemented by `storage/`)
Handles local vault scanning, atomic file persistence (`.md` and `.markman/`), path-traversal protection, and external file watching.

- `open_vault(&mut self, root_path: &str) -> Result<VaultNode, VaultError>`
- `scan_tree(&self) -> Result<VaultNode, VaultError>`
- `read_note(&self, relative_path: &str) -> Result<String, VaultError>`
- `save_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError>` *(returns `NotFound` if note does not exist; atomic temp+sync+rename)*
- `create_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError>` *(returns `AlreadyExists` if note exists)*
- `rename_note(&self, old_path: &str, new_path: &str) -> Result<(), VaultError>`
- `delete_note(&self, relative_path: &str) -> Result<(), VaultError>`
- `watch_events(&mut self) -> Result<std::sync::mpsc::Receiver<ExternalChangeEvent>, VaultError>`
- `read_config(&self) -> Result<VaultConfig, VaultError>` *(v2.0, default stub in `001`: returns `Ok(VaultConfig::default())`; real atomic `.markman/config.json` read with corrupt-JSON fallback implemented in `002`)*
- `save_config(&self, config: &VaultConfig) -> Result<VaultConfig, VaultError>` *(v2.0, default stub in `001`: returns `Ok(config.clone())`; real atomic `.markman/config.json` write implemented in `002`)*
- `list_themes(&self) -> Result<Vec<ThemeDefinition>, VaultError>` *(v2.0, default stub in `001`: returns `Ok(Vec::new())`; real preset + `.markman/themes/*.json` loader implemented in `002`)*

## 2. `WikiLinkParser` (Implemented by `parser/`)
Pure, stateless `[[wikilink]]`, YAML frontmatter property, and `#tag` extraction and target resolution.

- `extract_wikilinks(&self, markdown: &str) -> Vec<String>` *(ignores fenced/inline code blocks; normalizes target reference)*
- `resolve_wikilink(&self, target: &str, existing_paths: &[String]) -> Option<String>` *(returns canonical relative path or `None` if broken)*
- `extract_properties(&self, markdown: &str) -> std::collections::BTreeMap<String, PropertyValue>` *(v2.0, default stub in `001`: returns empty `BTreeMap`; real YAML frontmatter extraction implemented in `003`)*
- `extract_tags(&self, markdown: &str) -> Vec<String>` *(v2.0, default stub in `001`: returns empty `Vec`; real `#tag` + frontmatter `tags` deduplicated extraction implemented in `003`)*

## 3. `MarkdownRenderer` (Implemented by `renderer/`)
Pure, stateless Markdown-to-sanitized-HTML transformation.

- `render_html(&self, markdown: &str, existing_paths: &[String]) -> String` *(renders Markdown + wikilink anchors/broken markers, fenced `` ``` ``/`~~~` code blocks with `data-lang`/`tok-*`, callouts, safe HTML allowlist, omitting frontmatter, and strips XSS vectors; empty input returns `""`)*

## 4. `LinkGraph` (Implemented by `graph/`)
In-RAM directed unified graph of notes, tags, outgoing links, backlinks, broken links, and global/local topology snapshots.

- `hydrate(&mut self, notes_links: Vec<(String, Vec<String>)>, existing_paths: &[String])`
- `upsert_note(&mut self, path: &str, targets: &[String], existing_paths: &[String])`
- `remove_note(&mut self, path: &str)`
- `rename_note(&mut self, old_path: &str, new_path: &str)`
- `backlinks_for(&self, path: &str) -> Vec<String>`
- `broken_links_for(&self, path: &str) -> Vec<String>`
- `upsert_note_tags(&mut self, path: &str, tags: &[String])` *(v2.0, default stub in `001`: no-op; real unified `note`↔`tag` indexing implemented in `004`)*
- `snapshot(&self, query: &GraphQuery) -> VaultGraphSnapshot` *(v2.0, default stub in `001`: returns empty `VaultGraphSnapshot`; real global/local snapshot with `include_tags`, `center_path`, and `depth` implemented in `004`)*

## 5. `SearchIndex` (Implemented by `search/`)
In-RAM lightweight plain-text, tag, and property search index (no HTML cached).

- `hydrate(&mut self, notes: Vec<(String, String, String)>)` *(tuples of `(path, title, plain_content)`)*
- `upsert_note(&mut self, path: &str, title: &str, plain_content: &str)`
- `remove_note(&mut self, path: &str)`
- `rename_note(&mut self, old_path: &str, new_path: &str, new_title: &str)`
- `search(&self, query: &str) -> Vec<SearchHit>`
- `upsert_note_metadata(&mut self, path: &str, tags: &[String], properties: &std::collections::BTreeMap<String, PropertyValue>)` *(v2.0, default stub in `001`: no-op; real `#tag` and `prop:valor` indexing implemented in `004`)*
