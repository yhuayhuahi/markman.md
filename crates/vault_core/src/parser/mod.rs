//! `[[wikilink]]` parser stub (`003-markdown-and-links`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

use crate::domain::WikiLinkParser;

#[derive(Debug, Default)]
pub struct PureWikiLinkParser;

impl WikiLinkParser for PureWikiLinkParser {
    fn extract_wikilinks(&self, _markdown: &str) -> Vec<String> {
        Vec::new()
    }

    fn resolve_wikilink(&self, _target: &str, _existing_paths: &[String]) -> Option<String> {
        None
    }
}
