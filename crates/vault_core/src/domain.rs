//! Frozen domain DTOs, error catalog, and module boundary traits.
//!
//! Mirrored 1:1 in `src/types/contracts.ts`.

use serde::{Deserialize, Serialize};
use std::sync::mpsc::Receiver;
use thiserror::Error;

/// Complete Markdown note delivered for editing and reading.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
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
}

/// Pure, stateless `[[wikilink]]` extraction and target resolution boundary.
pub trait WikiLinkParser {
    fn extract_wikilinks(&self, markdown: &str) -> Vec<String>;
    fn resolve_wikilink(&self, target: &str, existing_paths: &[String]) -> Option<String>;
}

/// Pure, stateless Markdown-to-sanitized-HTML rendering boundary.
pub trait MarkdownRenderer {
    fn render_html(&self, markdown: &str, existing_paths: &[String]) -> String;
}

/// In-RAM directed graph of outgoing links, backlinks, and broken links.
pub trait LinkGraph {
    fn hydrate(&mut self, notes_links: Vec<(String, Vec<String>)>, existing_paths: &[String]);
    fn upsert_note(&mut self, path: &str, targets: &[String], existing_paths: &[String]);
    fn remove_note(&mut self, path: &str);
    fn rename_note(&mut self, old_path: &str, new_path: &str);
    fn backlinks_for(&self, path: &str) -> Vec<String>;
    fn broken_links_for(&self, path: &str) -> Vec<String>;
}

/// In-RAM lightweight plain-text search index boundary.
pub trait SearchIndex {
    fn hydrate(&mut self, notes: Vec<(String, String, String)>);
    fn upsert_note(&mut self, path: &str, title: &str, plain_content: &str);
    fn remove_note(&mut self, path: &str);
    fn rename_note(&mut self, old_path: &str, new_path: &str, new_title: &str);
    fn search(&self, query: &str) -> Vec<SearchHit>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn note_document_round_trip_and_wire_shape() {
        let doc = NoteDocument {
            path: "projects/alpha.md".into(),
            title: "Alpha".into(),
            content: "# Alpha\nSee [[beta]] and [[missing]].".into(),
            revision: "test-revision".into(),
            html: "<h1>Alpha</h1>".into(),
            backlinks: vec!["index.md".into()],
            broken_links: vec!["missing".into()],
        };
        let json = serde_json::to_string(&doc).expect("serialize NoteDocument");
        let parsed: NoteDocument = serde_json::from_str(&json).expect("deserialize NoteDocument");
        assert_eq!(doc, parsed);

        let value: serde_json::Value = serde_json::from_str(&json).expect("valid json");
        assert_eq!(value["path"], "projects/alpha.md");
        assert_eq!(value["revision"], "test-revision");
        assert_eq!(value["backlinks"][0], "index.md");
        assert_eq!(value["broken_links"][0], "missing");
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
