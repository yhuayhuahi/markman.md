//! In-RAM link graph stub (`004-graph-and-search`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

use crate::domain::LinkGraph;

#[derive(Debug, Default)]
pub struct MemoryLinkGraph;

impl LinkGraph for MemoryLinkGraph {
    fn hydrate(&mut self, _notes_links: Vec<(String, Vec<String>)>, _existing_paths: &[String]) {}

    fn upsert_note(&mut self, _path: &str, _targets: &[String], _existing_paths: &[String]) {}

    fn remove_note(&mut self, _path: &str) {}

    fn rename_note(&mut self, _old_path: &str, _new_path: &str) {}

    fn backlinks_for(&self, _path: &str) -> Vec<String> {
        Vec::new()
    }

    fn broken_links_for(&self, _path: &str) -> Vec<String> {
        Vec::new()
    }
}
