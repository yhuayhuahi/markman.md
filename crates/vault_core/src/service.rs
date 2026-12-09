//! `VaultService` coordinator stub.
//!
//! Authorized sole coordinator wiring `storage`, `renderer`, `parser`, `graph`, and `search`.

use crate::domain::{
    LinkGraph, MarkdownRenderer, NoteDocument, SearchHit, SearchIndex, VaultError, VaultNode,
    VaultStorage, WikiLinkParser,
};
use crate::graph::MemoryLinkGraph;
use crate::parser::PureWikiLinkParser;
use crate::renderer::PureMarkdownRenderer;
use crate::search::MemorySearchIndex;
use crate::storage::LocalVaultStorage;

#[derive(Debug, Default)]
pub struct VaultService {
    storage: LocalVaultStorage,
    renderer: PureMarkdownRenderer,
    parser: PureWikiLinkParser,
    graph: MemoryLinkGraph,
    search: MemorySearchIndex,
}

impl VaultService {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_vault(&mut self, root_path: &str) -> Result<VaultNode, VaultError> {
        self.storage.open_vault(root_path)
    }

    pub fn read_note(&self, relative_path: &str) -> Result<NoteDocument, VaultError> {
        let _ = self.storage.read_note(relative_path)?;
        Err(VaultError::NotFound(relative_path.into()))
    }

    pub fn save_note(
        &mut self,
        relative_path: &str,
        content: &str,
    ) -> Result<NoteDocument, VaultError> {
        self.storage.save_note(relative_path, content)?;
        Err(VaultError::NotFound(relative_path.into()))
    }

    pub fn create_note(
        &mut self,
        relative_path: &str,
        content: &str,
    ) -> Result<NoteDocument, VaultError> {
        self.storage.create_note(relative_path, content)?;
        Err(VaultError::VaultNotOpen("stub".into()))
    }

    pub fn delete_note(&mut self, relative_path: &str) -> Result<(), VaultError> {
        self.storage.delete_note(relative_path)
    }

    pub fn rename_note(
        &mut self,
        old_path: &str,
        new_path: &str,
    ) -> Result<NoteDocument, VaultError> {
        self.storage.rename_note(old_path, new_path)?;
        Err(VaultError::NotFound(old_path.into()))
    }

    pub fn preview_markdown(&self, markdown: &str) -> String {
        if markdown.is_empty() {
            return String::new();
        }
        let _ = self.parser.extract_wikilinks(markdown);
        self.renderer.render_html(markdown, &[])
    }

    pub fn search_notes(&self, query: &str) -> Result<Vec<SearchHit>, VaultError> {
        let _ = self.graph.backlinks_for("");
        let _ = self.search.search(query);
        Err(VaultError::VaultNotOpen("No vault is currently open".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_notes_returns_vault_not_open_when_uninitialized() {
        let service = VaultService::new();
        assert!(matches!(
            service.search_notes("alpha"),
            Err(VaultError::VaultNotOpen(_))
        ));
    }
}
