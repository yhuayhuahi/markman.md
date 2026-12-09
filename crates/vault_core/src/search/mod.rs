//! In-RAM full-text search index stub (`004-graph-and-search`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

use crate::domain::{SearchHit, SearchIndex};

#[derive(Debug, Default)]
pub struct MemorySearchIndex;

impl SearchIndex for MemorySearchIndex {
    fn hydrate(&mut self, _notes: Vec<(String, String, String)>) {}

    fn upsert_note(&mut self, _path: &str, _title: &str, _plain_content: &str) {}

    fn remove_note(&mut self, _path: &str) {}

    fn rename_note(&mut self, _old_path: &str, _new_path: &str, _new_title: &str) {}

    fn search(&self, _query: &str) -> Vec<SearchHit> {
        Vec::new()
    }
}
