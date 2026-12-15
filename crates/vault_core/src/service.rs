//! Coordinates storage, Markdown, links and search for the active vault.

use crate::domain::{
    LinkGraph, MarkdownRenderer, NoteDocument, SearchHit, SearchIndex, VaultError, VaultNode,
    VaultStorage, WikiLinkParser,
};
use crate::graph::MemoryLinkGraph;
use crate::parser::PureWikiLinkParser;
use crate::renderer::PureMarkdownRenderer;
use crate::search::MemorySearchIndex;
use crate::storage::{LocalVaultStorage, note_revision};

#[derive(Debug, Default)]
pub struct VaultService {
    storage: LocalVaultStorage,
    renderer: PureMarkdownRenderer,
    parser: PureWikiLinkParser,
    graph: MemoryLinkGraph,
    search: MemorySearchIndex,
    paths: Option<Vec<String>>,
}

impl VaultService {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_vault(&mut self, root_path: &str) -> Result<VaultNode, VaultError> {
        let mut storage = LocalVaultStorage::default();
        let tree = storage.open_vault(root_path)?;
        let mut paths = Vec::new();
        collect_note_paths(&tree, &mut paths);
        paths.sort_unstable();

        let mut graph = MemoryLinkGraph::default();
        graph.hydrate(Vec::new(), &paths);
        let mut search = MemorySearchIndex::default();
        for path in &paths {
            let content = storage.read_note(path)?;
            graph.upsert_note(path, &self.parser.extract_wikilinks(&content), &[]);
            search.upsert_note(path, &note_title(path, &content), &content);
        }

        self.storage = storage;
        self.graph = graph;
        self.search = search;
        self.paths = Some(paths);
        Ok(tree)
    }

    pub fn read_note(&self, relative_path: &str) -> Result<NoteDocument, VaultError> {
        let path = self.storage.normalized_note_path(relative_path)?;
        let content = self.storage.read_note(&path)?;
        Ok(self.document(path, content))
    }

    pub fn save_note(
        &mut self,
        relative_path: &str,
        content: &str,
        expected_revision: &str,
    ) -> Result<NoteDocument, VaultError> {
        let path = self.storage.normalized_note_path(relative_path)?;
        self.storage.save_note_if_current(&path, content, expected_revision)?;
        self.index_note(&path, content);
        Ok(self.document(path, content.into()))
    }

    pub fn create_note(
        &mut self,
        relative_path: &str,
        content: &str,
    ) -> Result<NoteDocument, VaultError> {
        let path = self.storage.normalized_note_path(relative_path)?;
        self.storage.create_note(&path, content)?;
        self.index_note(&path, content);
        Ok(self.document(path, content.into()))
    }

    pub fn delete_note(&mut self, relative_path: &str) -> Result<(), VaultError> {
        let path = self.storage.normalized_note_path(relative_path)?;
        self.storage.delete_note(&path)?;
        self.remove_from_indexes(&path);
        Ok(())
    }

    pub fn rename_note(
        &mut self,
        old_path: &str,
        new_path: &str,
    ) -> Result<NoteDocument, VaultError> {
        let old_path = self.storage.normalized_note_path(old_path)?;
        let new_path = self.storage.normalized_note_path(new_path)?;
        let content = self.storage.read_note(&old_path)?;
        self.storage.rename_note(&old_path, &new_path)?;
        self.remove_from_indexes(&old_path);
        self.index_note(&new_path, &content);
        Ok(self.document(new_path, content))
    }

    pub fn preview_markdown(&self, markdown: &str) -> String {
        if markdown.is_empty() {
            return String::new();
        }
        self.renderer
            .render_html(markdown, self.paths.as_deref().unwrap_or_default())
    }

    pub fn search_notes(&self, query: &str) -> Result<Vec<SearchHit>, VaultError> {
        self.paths
            .as_ref()
            .ok_or_else(|| VaultError::VaultNotOpen("No vault is currently open".into()))?;
        Ok(self.search.search(query))
    }

    fn index_note(&mut self, path: &str, content: &str) {
        if let Some(paths) = &mut self.paths {
            if let Err(index) = paths.binary_search_by(|known| known.as_str().cmp(path)) {
                paths.insert(index, path.into());
            }
        }
        self.graph
            .upsert_note(path, &self.parser.extract_wikilinks(content), &[]);
        self.search.upsert_note(path, &note_title(path, content), content);
    }

    fn remove_from_indexes(&mut self, path: &str) {
        if let Some(paths) = &mut self.paths {
            if let Ok(index) = paths.binary_search_by(|known| known.as_str().cmp(path)) {
                paths.remove(index);
            }
        }
        self.graph.remove_note(path);
        self.search.remove_note(path);
    }

    fn document(&self, path: String, content: String) -> NoteDocument {
        NoteDocument {
            title: note_title(&path, &content),
            html: self.preview_markdown(&content),
            revision: note_revision(&content),
            backlinks: self.graph.backlinks_for(&path),
            broken_links: self.graph.broken_links_for(&path),
            path,
            content,
        }
    }
}

fn collect_note_paths(node: &VaultNode, paths: &mut Vec<String>) {
    if node.is_dir {
        for child in &node.children {
            collect_note_paths(child, paths);
        }
    } else {
        paths.push(node.path.clone());
    }
}

fn note_title(path: &str, content: &str) -> String {
    content
        .lines()
        .filter_map(|line| line.strip_prefix('#'))
        .filter(|heading| heading.starts_with(char::is_whitespace))
        .map(str::trim)
        .find(|heading| !heading.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| {
            std::path::Path::new(path)
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or(path)
                .to_owned()
        })
}
