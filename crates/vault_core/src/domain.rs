//! Frozen domain DTOs, error catalog, and module boundary traits.
//!
//! Mirrored 1:1 in `src/types/contracts.ts`.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::mpsc::Receiver;
use thiserror::Error;

/// Closed value union for YAML frontmatter properties.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum PropertyValue {
    Bool(bool),
    Number(f64),
    String(String),
    List(Vec<String>),
}

/// Complete Markdown note delivered for editing and reading.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NoteDocument {
    /// Relative normalized (`/`) path ending in `.md`.
    pub path: String,
    /// Display title derived from filename or H1 heading.
    pub title: String,
    /// Raw UTF-8 Markdown source.
    pub content: String,
    /// Opaque content revision to send with a subsequent save.
    pub revision: String,
    /// Sanitized rendered HTML for preview/reading.
    pub html: String,
    /// YAML frontmatter key-value properties (empty map if absent).
    #[serde(default)]
    pub properties: BTreeMap<String, PropertyValue>,
    /// Normalized unique `#tag` identifiers without leading `#`.
    #[serde(default)]
    pub tags: Vec<String>,
    /// Normalized relative paths of notes linking to this note.
    pub backlinks: Vec<String>,
    /// Unresolved `[[wikilink]]` target references from this note.
    pub broken_links: Vec<String>,
}

/// Recursive tree node representing folders and `.md` notes in an open vault.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VaultNode {
    /// Entry basename (e.g., `"alpha.md"` or `"projects"`).
    pub name: String,
    /// Relative normalized path from vault root (`""` for root node).
    pub path: String,
    /// `true` for directories, `false` for `.md` files.
    pub is_dir: bool,
    /// Ordered child nodes (empty for files).
    pub children: Vec<VaultNode>,
}

/// Single full-text search result ranked by relevance.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SearchHit {
    /// Normalized relative path of the matching `.md` note.
    pub path: String,
    /// Note display title.
    pub title: String,
    /// Short context excerpt around the match.
    pub snippet: String,
    /// Positive relevance score for descending sort.
    pub score: f32,
}

/// Asynchronous filesystem event emitted on the `vault-changed` channel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum ExternalChangeEvent {
    /// External creation of a visible `.md` note or folder.
    Created { path: String },
    /// External content modification of a visible `.md` note.
    Modified { path: String },
    /// External deletion of a visible `.md` note or folder.
    Deleted { path: String },
    /// External rename or move from `old_path` to `new_path`.
    Renamed { old_path: String, new_path: String },
}

/// Closed catalog of controlled, serializable domain errors.
#[derive(Debug, Clone, PartialEq, Eq, Error, Serialize, Deserialize)]
#[serde(tag = "code", content = "message")]
pub enum VaultError {
    #[error("Not found: {0}")]
    NotFound(String),
    #[error("Already exists: {0}")]
    AlreadyExists(String),
    #[error("Path traversal denied: {0}")]
    PathTraversal(String),
    #[error("Invalid name: {0}")]
    InvalidName(String),
    #[error("Vault not open: {0}")]
    VaultNotOpen(String),
    #[error("I/O error: {0}")]
    IoError(String),
    #[error("Note changed since it was read: {0}")]
    Conflict(String),
}

/// Percentage widths for the 3-pane workspace layout.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct LayoutWidths {
    pub left: u8,
    pub center: u8,
    pub right: u8,
}

impl Default for LayoutWidths {
    fn default() -> Self {
        Self {
            left: 25,
            center: 50,
            right: 25,
        }
    }
}

/// Collapse state for left and right sidebars.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CollapsedPanels {
    pub left: bool,
    pub right: bool,
}

/// Local vault preferences persisted in `.markman/config.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct VaultConfig {
    pub font_family: String,
    pub font_size: u16,
    pub theme_id: String,
    pub layout_widths: LayoutWidths,
    pub collapsed_panels: CollapsedPanels,
    pub daily_notes_folder: String,
    pub templates_folder: String,
}

impl Default for VaultConfig {
    fn default() -> Self {
        Self {
            font_family: "Inter, system-ui, sans-serif".to_string(),
            font_size: 16,
            theme_id: "one-dark-pro".to_string(),
            layout_widths: LayoutWidths::default(),
            collapsed_panels: CollapsedPanels::default(),
            daily_notes_folder: "diario".to_string(),
            templates_folder: "templates".to_string(),
        }
    }
}

/// Visual theme polarity (`dark` or `light`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    Dark,
    Light,
}

/// Visual theme descriptor (built-in preset or loaded from `.markman/themes/*.json`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ThemeDefinition {
    pub id: String,
    pub name: String,
    pub mode: ThemeMode,
    pub tokens: BTreeMap<String, String>,
}

/// Kind of node in the unified vault graph.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GraphNodeKind {
    Note,
    Tag,
}

/// Node in the unified note + tag graph snapshot.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GraphNode {
    pub id: String,
    pub label: String,
    pub kind: GraphNodeKind,
    pub degree: usize,
}

/// Kind of edge in the unified vault graph.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GraphEdgeKind {
    Wikilink,
    Tag,
}

/// Directed edge in the unified note + tag graph snapshot.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    pub kind: GraphEdgeKind,
}

/// Serializable snapshot of the unified note + tag graph.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct VaultGraphSnapshot {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

fn default_include_tags() -> bool {
    true
}

fn default_graph_depth() -> u8 {
    1
}

/// Query parameters for global or local graph snapshots.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GraphQuery {
    #[serde(default = "default_include_tags")]
    pub include_tags: bool,
    #[serde(default)]
    pub center_path: Option<String>,
    #[serde(default = "default_graph_depth")]
    pub depth: u8,
}

impl Default for GraphQuery {
    fn default() -> Self {
        Self {
            include_tags: true,
            center_path: None,
            depth: 1,
        }
    }
}

/// Boundary for local vault scanning, atomic persistence, and file watching.
pub trait VaultStorage {
    fn open_vault(&mut self, root_path: &str) -> Result<VaultNode, VaultError>;
    fn scan_tree(&self) -> Result<VaultNode, VaultError>;
    fn read_note(&self, relative_path: &str) -> Result<String, VaultError>;
    fn save_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError>;
    fn create_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError>;
    fn rename_note(&self, old_path: &str, new_path: &str) -> Result<(), VaultError>;
    fn delete_note(&self, relative_path: &str) -> Result<(), VaultError>;
    fn watch_events(&mut self) -> Result<Receiver<ExternalChangeEvent>, VaultError>;

    /// Creates a folder (and any missing parents); `AlreadyExists` if it is there.
    fn create_folder(&self, _relative_path: &str) -> Result<(), VaultError> {
        Err(VaultError::IoError("folder operations are not supported".into()))
    }

    /// Renames or moves a folder with everything in it.
    fn rename_folder(&self, _old_path: &str, _new_path: &str) -> Result<(), VaultError> {
        Err(VaultError::IoError("folder operations are not supported".into()))
    }

    /// Deletes a folder holding only notes and folders; anything else is refused.
    fn delete_folder(&self, _relative_path: &str) -> Result<(), VaultError> {
        Err(VaultError::IoError("folder operations are not supported".into()))
    }

    /// Reads `.markman/config.json`, falling back to defaults if missing or corrupt.
    fn read_config(&self) -> Result<VaultConfig, VaultError> {
        Ok(VaultConfig::default())
    }

    /// Persists `.markman/config.json` atomically.
    fn save_config(&self, config: &VaultConfig) -> Result<VaultConfig, VaultError> {
        Ok(config.clone())
    }

    /// Lists built-in preset themes plus valid `.markman/themes/*.json` themes.
    fn list_themes(&self) -> Result<Vec<ThemeDefinition>, VaultError> {
        Ok(Vec::new())
    }
}

/// Pure, stateless `[[wikilink]]`, frontmatter, and `#tag` extraction boundary.
pub trait WikiLinkParser {
    fn extract_wikilinks(&self, markdown: &str) -> Vec<String>;
    fn resolve_wikilink(&self, target: &str, existing_paths: &[String]) -> Option<String>;

    /// Extracts YAML frontmatter properties into a sorted key-value map.
    fn extract_properties(&self, _markdown: &str) -> BTreeMap<String, PropertyValue> {
        BTreeMap::new()
    }

    /// Extracts normalized unique `#tag` identifiers without leading `#`.
    fn extract_tags(&self, _markdown: &str) -> Vec<String> {
        Vec::new()
    }
}

/// Pure, stateless Markdown-to-sanitized-HTML rendering boundary.
pub trait MarkdownRenderer {
    fn render_html(&self, markdown: &str, existing_paths: &[String]) -> String;
}

/// In-RAM directed graph of outgoing links, backlinks, broken links, and tags.
pub trait LinkGraph {
    fn hydrate(&mut self, notes_links: Vec<(String, Vec<String>)>, existing_paths: &[String]);
    fn upsert_note(&mut self, path: &str, targets: &[String], existing_paths: &[String]);
    fn remove_note(&mut self, path: &str);
    fn rename_note(&mut self, old_path: &str, new_path: &str);
    fn backlinks_for(&self, path: &str) -> Vec<String>;
    fn broken_links_for(&self, path: &str) -> Vec<String>;

    /// Updates the unified `note` ↔ `tag` edges for a note.
    fn upsert_note_tags(&mut self, _path: &str, _tags: &[String]) {}

    /// Builds a global or local unified graph snapshot.
    fn snapshot(&self, _query: &GraphQuery) -> VaultGraphSnapshot {
        VaultGraphSnapshot::default()
    }
}

/// In-RAM lightweight plain-text, tag, and property search index boundary.
pub trait SearchIndex {
    fn hydrate(&mut self, notes: Vec<(String, String, String)>);
    fn upsert_note(&mut self, path: &str, title: &str, plain_content: &str);
    fn remove_note(&mut self, path: &str);
    fn rename_note(&mut self, old_path: &str, new_path: &str, new_title: &str);
    fn search(&self, query: &str) -> Vec<SearchHit>;

    /// Indexes `#tag` and frontmatter properties for a note.
    fn upsert_note_metadata(
        &mut self,
        _path: &str,
        _tags: &[String],
        _properties: &BTreeMap<String, PropertyValue>,
    ) {
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn note_document_round_trip_and_wire_shape() {
        let mut properties = BTreeMap::new();
        properties.insert("draft".into(), PropertyValue::Bool(true));
        properties.insert("priority".into(), PropertyValue::Number(2.0));
        properties.insert("status".into(), PropertyValue::String("active".into()));
        properties.insert(
            "keywords".into(),
            PropertyValue::List(vec!["rust".into(), "sdd".into()]),
        );

        let doc = NoteDocument {
            path: "projects/alpha.md".into(),
            title: "Alpha".into(),
            content: "# Alpha\nSee [[beta]] and [[missing]].".into(),
            revision: "test-revision".into(),
            html: "<h1>Alpha</h1>".into(),
            properties,
            tags: vec!["rust".into(), "sdd".into()],
            backlinks: vec!["index.md".into()],
            broken_links: vec!["missing".into()],
        };
        let json = serde_json::to_string(&doc).expect("serialize NoteDocument");
        let parsed: NoteDocument = serde_json::from_str(&json).expect("deserialize NoteDocument");
        assert_eq!(doc, parsed);

        let value: serde_json::Value = serde_json::from_str(&json).expect("valid json");
        assert_eq!(value["path"], "projects/alpha.md");
        assert_eq!(value["revision"], "test-revision");
        assert_eq!(value["properties"]["draft"], true);
        assert_eq!(value["properties"]["priority"], 2.0);
        assert_eq!(value["properties"]["status"], "active");
        assert_eq!(value["properties"]["keywords"][0], "rust");
        assert_eq!(value["tags"][1], "sdd");
        assert_eq!(value["backlinks"][0], "index.md");
        assert_eq!(value["broken_links"][0], "missing");
    }

    #[test]
    fn vault_config_partial_json_and_theme_round_trip() {
        let partial = r#"{"font_size":18,"layout_widths":{"left":30,"center":45,"right":25}}"#;
        let parsed: VaultConfig = serde_json::from_str(partial).expect("deserialize partial config");
        assert_eq!(parsed.font_size, 18);
        assert_eq!(parsed.font_family, "Inter, system-ui, sans-serif");
        assert_eq!(parsed.theme_id, "one-dark-pro");
        assert_eq!(parsed.layout_widths.left, 30);
        assert!(!parsed.collapsed_panels.left);
        assert_eq!(parsed.daily_notes_folder, "diario");
        assert_eq!(parsed.templates_folder, "templates");

        let mut tokens = BTreeMap::new();
        tokens.insert("--mm-bg-base".into(), "#1e222a".into());
        let theme = ThemeDefinition {
            id: "one-dark-pro".into(),
            name: "One Dark Pro".into(),
            mode: ThemeMode::Dark,
            tokens,
        };
        let theme_json = serde_json::to_string(&theme).expect("serialize ThemeDefinition");
        let theme_value: serde_json::Value =
            serde_json::from_str(&theme_json).expect("valid theme json");
        assert_eq!(theme_value["mode"], "dark");
        assert_eq!(theme_value["tokens"]["--mm-bg-base"], "#1e222a");
        assert_eq!(
            serde_json::from_str::<ThemeDefinition>(&theme_json).expect("deserialize theme"),
            theme
        );
    }

    #[test]
    fn graph_snapshot_and_query_round_trip() {
        let snapshot = VaultGraphSnapshot {
            nodes: vec![
                GraphNode {
                    id: "index.md".into(),
                    label: "Index".into(),
                    kind: GraphNodeKind::Note,
                    degree: 1,
                },
                GraphNode {
                    id: "tag:rust".into(),
                    label: "#rust".into(),
                    kind: GraphNodeKind::Tag,
                    degree: 1,
                },
            ],
            edges: vec![GraphEdge {
                source: "index.md".into(),
                target: "tag:rust".into(),
                kind: GraphEdgeKind::Tag,
            }],
        };
        let json = serde_json::to_string(&snapshot).expect("serialize VaultGraphSnapshot");
        let value: serde_json::Value = serde_json::from_str(&json).expect("valid snapshot json");
        assert_eq!(value["nodes"][0]["kind"], "note");
        assert_eq!(value["nodes"][1]["kind"], "tag");
        assert_eq!(value["edges"][0]["kind"], "tag");
        assert_eq!(
            serde_json::from_str::<VaultGraphSnapshot>(&json).expect("deserialize snapshot"),
            snapshot
        );

        let query: GraphQuery = serde_json::from_str("{}").expect("default GraphQuery");
        assert!(query.include_tags);
        assert_eq!(query.center_path, None);
        assert_eq!(query.depth, 1);
    }

    #[test]
    fn vault_node_and_search_hit_round_trip() {
        let tree = VaultNode {
            name: "vault".into(),
            path: "".into(),
            is_dir: true,
            children: vec![VaultNode {
                name: "index.md".into(),
                path: "index.md".into(),
                is_dir: false,
                children: vec![],
            }],
        };
        let tree_json = serde_json::to_string(&tree).expect("serialize VaultNode");
        assert_eq!(
            serde_json::from_str::<VaultNode>(&tree_json).expect("deserialize VaultNode"),
            tree
        );

        let hit = SearchHit {
            path: "index.md".into(),
            title: "Index".into(),
            snippet: "...match...".into(),
            score: 1.5,
        };
        let hit_json = serde_json::to_string(&hit).expect("serialize SearchHit");
        assert_eq!(
            serde_json::from_str::<SearchHit>(&hit_json).expect("deserialize SearchHit"),
            hit
        );
    }

    #[test]
    fn external_change_event_wire_shapes() {
        let events = vec![
            (
                ExternalChangeEvent::Created {
                    path: "new.md".into(),
                },
                r#"{"kind":"Created","path":"new.md"}"#,
            ),
            (
                ExternalChangeEvent::Modified {
                    path: "index.md".into(),
                },
                r#"{"kind":"Modified","path":"index.md"}"#,
            ),
            (
                ExternalChangeEvent::Deleted {
                    path: "old.md".into(),
                },
                r#"{"kind":"Deleted","path":"old.md"}"#,
            ),
            (
                ExternalChangeEvent::Renamed {
                    old_path: "a.md".into(),
                    new_path: "b.md".into(),
                },
                r#"{"kind":"Renamed","old_path":"a.md","new_path":"b.md"}"#,
            ),
        ];

        for (event, expected_json) in events {
            let serialized = serde_json::to_string(&event).expect("serialize ExternalChangeEvent");
            assert_eq!(serialized, expected_json);
            let deserialized: ExternalChangeEvent =
                serde_json::from_str(&serialized).expect("deserialize ExternalChangeEvent");
            assert_eq!(deserialized, event);
        }
    }

    #[test]
    fn vault_error_uniform_code_and_message_wire_shapes() {
        let errors = vec![
            (
                VaultError::NotFound("missing.md".into()),
                r#"{"code":"NotFound","message":"missing.md"}"#,
            ),
            (
                VaultError::AlreadyExists("dup.md".into()),
                r#"{"code":"AlreadyExists","message":"dup.md"}"#,
            ),
            (
                VaultError::PathTraversal("../etc/passwd".into()),
                r#"{"code":"PathTraversal","message":"../etc/passwd"}"#,
            ),
            (
                VaultError::InvalidName("bad".into()),
                r#"{"code":"InvalidName","message":"bad"}"#,
            ),
            (
                VaultError::VaultNotOpen("no vault".into()),
                r#"{"code":"VaultNotOpen","message":"no vault"}"#,
            ),
            (
                VaultError::IoError("disk full".into()),
                r#"{"code":"IoError","message":"disk full"}"#,
            ),
            (
                VaultError::Conflict("alpha.md".into()),
                r#"{"code":"Conflict","message":"alpha.md"}"#,
            ),
        ];

        for (err, expected_json) in errors {
            let serialized = serde_json::to_string(&err).expect("serialize VaultError");
            assert_eq!(serialized, expected_json);
            let deserialized: VaultError =
                serde_json::from_str(&serialized).expect("deserialize VaultError");
            assert_eq!(deserialized, err);
        }
    }

    #[allow(dead_code)]
    fn assert_trait_object_safety(
        _s: &dyn VaultStorage,
        _p: &dyn WikiLinkParser,
        _r: &dyn MarkdownRenderer,
        _g: &dyn LinkGraph,
        _i: &dyn SearchIndex,
    ) {
    }
}
