//! Markdown-to-sanitized-HTML renderer stub (`003-markdown-and-links`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

use crate::domain::MarkdownRenderer;

#[derive(Debug, Default)]
pub struct PureMarkdownRenderer;

impl MarkdownRenderer for PureMarkdownRenderer {
    fn render_html(&self, _markdown: &str, _existing_paths: &[String]) -> String {
        String::new()
    }
}
