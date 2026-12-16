//! Coordinates storage, Markdown, links and search for the active vault.

use std::sync::mpsc::Receiver;

use crate::domain::{
    ExternalChangeEvent, GraphQuery, LinkGraph, MarkdownRenderer, NoteDocument, SearchHit,
    SearchIndex, ThemeDefinition, VaultConfig, VaultError, VaultGraphSnapshot, VaultNode,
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
    generation: u64,
    events: Option<Receiver<ExternalChangeEvent>>,
}

impl VaultService {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_vault(&mut self, root_path: &str) -> Result<VaultNode, VaultError> {
        let mut storage = LocalVaultStorage::default();
        let tree = storage.open_vault(root_path)?;
        let events = storage.watch_events()?;
        let mut paths = Vec::new();
        collect_note_paths(&tree, &mut paths);
        paths.sort_unstable();

        let (graph, search) = self.hydrate_indexes(&storage, &paths, false)?;

        self.storage = storage;
        self.graph = graph;
        self.search = search;
        self.paths = Some(paths);
        self.generation = self.generation.wrapping_add(1);
        self.events = Some(events);
        Ok(tree)
    }

    /// Rebuilds derived indexes from disk when incremental reconciliation fails.
    /// Returns `false` when `generation` no longer matches the active session.
    pub fn recover_from_disk(&mut self, generation: u64) -> Result<bool, VaultError> {
        if generation != self.generation || self.paths.is_none() {
            return Ok(false);
        }
        let tree = self.storage.scan_tree()?;
        let mut paths = Vec::new();
        collect_note_paths(&tree, &mut paths);
        paths.sort_unstable();
        let (graph, search) = self.hydrate_indexes(&self.storage, &paths, true)?;
        self.paths = Some(paths);
        self.graph = graph;
        self.search = search;
        Ok(true)
    }

    fn hydrate_indexes(
        &self,
        storage: &LocalVaultStorage,
        paths: &[String],
        tolerate_unreadable: bool,
    ) -> Result<(MemoryLinkGraph, MemorySearchIndex), VaultError> {
        let mut graph = MemoryLinkGraph::default();
        graph.hydrate(Vec::new(), paths);
        let mut search = MemorySearchIndex::default();
        for path in paths {
            let content = match storage.read_note(path) {
                Ok(content) => content,
                Err(_) if tolerate_unreadable => continue,
                Err(error) => return Err(error),
            };
            let links = self.parser.extract_wikilinks(&content);
            let properties = self.parser.extract_properties(&content);
            let tags = self.parser.extract_tags(&content);
            let title = note_title(path, &content);
            graph.upsert_note(path, &links, &[]);
            graph.upsert_note_tags(path, &tags);
            search.upsert_note(path, &title, &content);
            search.upsert_note_metadata(path, &tags, &properties);
        }
        Ok((graph, search))
    }

    /// Transfers the active session's receiver to the desktop adapter.
    pub fn take_watch_events(&mut self) -> Option<(u64, Receiver<ExternalChangeEvent>)> {
        self.events.take().map(|events| (self.generation, events))
    }

    /// Updates derived state before an external event is published.
    /// Returns false when the event belongs to a closed session.
    pub fn reconcile_external_change(
        &mut self,
        generation: u64,
        event: &ExternalChangeEvent,
    ) -> Result<bool, VaultError> {
        if generation != self.generation || self.paths.is_none() {
            return Ok(false);
        }
        match event {
            ExternalChangeEvent::Created { path } | ExternalChangeEvent::Modified { path } => {
                self.refresh_external_path(path)?;
            }
            ExternalChangeEvent::Deleted { path } => {
                self.refresh_external_path(path)?;
            }
            ExternalChangeEvent::Renamed { old_path, new_path } => {
                self.refresh_external_path(new_path)?;
                self.refresh_external_path(old_path)?;
            }
        }
        Ok(true)
    }

    fn refresh_external_path(&mut self, path: &str) -> Result<(), VaultError> {
        match self.storage.read_note(path) {
            Ok(content) => self.index_note(path, &content),
            Err(VaultError::NotFound(_)) | Err(VaultError::InvalidName(_)) => {
                let prefix = format!("{path}/");
                let removed = self
                    .paths
                    .as_deref()
                    .unwrap_or_default()
                    .iter()
                    .filter(|candidate| {
                        candidate.as_str() == path || candidate.starts_with(&prefix)
                    })
                    .cloned()
                    .collect::<Vec<_>>();
                if !removed.is_empty() {
                    // A folder event can precede or follow its child events.
                    // Keep descendants that are still present in the current tree.
                    let tree = self.storage.scan_tree()?;
                    let mut current = Vec::new();
                    collect_note_paths(&tree, &mut current);
                    current.sort_unstable();
                    for old_path in removed {
                        if current.binary_search(&old_path).is_err() {
                            self.remove_from_indexes(&old_path);
                        }
                    }
                }
            }
            Err(error) => return Err(error),
        }
        Ok(())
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
        self.storage
            .save_note_if_current(&path, content, expected_revision)?;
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

    pub fn create_folder(&mut self, relative_path: &str) -> Result<VaultNode, VaultError> {
        let path = self.storage.normalized_folder_path(relative_path)?;
        self.storage.create_folder(&path)?;
        self.storage.scan_tree()
    }

    /// Moves a folder and re-indexes every note inside it under its new path.
    pub fn rename_folder(
        &mut self,
        old_path: &str,
        new_path: &str,
    ) -> Result<VaultNode, VaultError> {
        let old = self.storage.normalized_folder_path(old_path)?;
        let new = self.storage.normalized_folder_path(new_path)?;
        let moved = self.notes_under(&old);
        self.storage.rename_folder(&old, &new)?;
        for old_note in moved {
            let new_note = format!("{new}{}", &old_note[old.len()..]);
            self.remove_from_indexes(&old_note);
            if let Ok(content) = self.storage.read_note(&new_note) {
                self.index_note(&new_note, &content);
            }
        }
        self.storage.scan_tree()
    }

    pub fn delete_folder(&mut self, relative_path: &str) -> Result<VaultNode, VaultError> {
        let path = self.storage.normalized_folder_path(relative_path)?;
        let removed = self.notes_under(&path);
        self.storage.delete_folder(&path)?;
        for note in removed {
            self.remove_from_indexes(&note);
        }
        self.storage.scan_tree()
    }

    fn notes_under(&self, folder: &str) -> Vec<String> {
        let prefix = format!("{folder}/");
        let known = self.paths.as_deref().unwrap_or_default();
        known
            .iter()
            .filter(|path| path.starts_with(&prefix))
            .cloned()
            .collect()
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

    pub fn read_config(&self) -> Result<VaultConfig, VaultError> {
        self.paths
            .as_ref()
            .ok_or_else(|| VaultError::VaultNotOpen("No vault is currently open".into()))?;
        self.storage.read_config()
    }

    pub fn save_config(&self, config: &VaultConfig) -> Result<VaultConfig, VaultError> {
        self.paths
            .as_ref()
            .ok_or_else(|| VaultError::VaultNotOpen("No vault is currently open".into()))?;
        self.storage.save_config(config)
    }

    pub fn list_themes(&self) -> Result<Vec<ThemeDefinition>, VaultError> {
        self.paths
            .as_ref()
            .ok_or_else(|| VaultError::VaultNotOpen("No vault is currently open".into()))?;
        self.storage.list_themes()
    }

    pub fn get_graph(&self, query: GraphQuery) -> Result<VaultGraphSnapshot, VaultError> {
        self.paths
            .as_ref()
            .ok_or_else(|| VaultError::VaultNotOpen("No vault is currently open".into()))?;
        Ok(self.graph.snapshot(&query))
    }

    fn index_note(&mut self, path: &str, content: &str) {
        if let Some(paths) = &mut self.paths
            && let Err(index) = paths.binary_search_by(|known| known.as_str().cmp(path))
        {
            paths.insert(index, path.into());
        }
        let links = self.parser.extract_wikilinks(content);
        let properties = self.parser.extract_properties(content);
        let tags = self.parser.extract_tags(content);
        let title = note_title(path, content);
        self.graph.upsert_note(path, &links, &[]);
        self.graph.upsert_note_tags(path, &tags);
        self.search.upsert_note(path, &title, content);
        self.search.upsert_note_metadata(path, &tags, &properties);
    }

    fn remove_from_indexes(&mut self, path: &str) {
        if let Some(paths) = &mut self.paths
            && let Ok(index) = paths.binary_search_by(|known| known.as_str().cmp(path))
        {
            paths.remove(index);
        }
        self.graph.remove_note(path);
        self.search.remove_note(path);
    }

    fn document(&self, path: String, content: String) -> NoteDocument {
        let properties = self.parser.extract_properties(&content);
        let tags = self.parser.extract_tags(&content);
        NoteDocument {
            title: note_title(&path, &content),
            html: self.preview_markdown(&content),
            revision: note_revision(&content),
            properties,
            tags,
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

fn strip_leading_frontmatter(content: &str) -> &str {
    let Some(rest) = content
        .strip_prefix("---\r\n")
        .or_else(|| content.strip_prefix("---\n"))
    else {
        return content;
    };
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        offset += line.len();
        if trimmed == "---" || trimmed == "..." {
            return &rest[offset..];
        }
    }
    content
}

fn note_title(path: &str, content: &str) -> String {
    strip_leading_frontmatter(content)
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
