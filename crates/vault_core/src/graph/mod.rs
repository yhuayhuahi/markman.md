//! In-RAM link graph (`004-graph-and-search`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`. Targets are resolved with the
//! same rules as `parser/`; `tests/link_resolution_parity.rs` keeps them aligned.

#[cfg(test)]
mod tests;

use std::cmp::Ordering;
use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};

use crate::domain::{
    GraphEdge, GraphEdgeKind, GraphNode, GraphNodeKind, GraphQuery, LinkGraph, VaultGraphSnapshot,
};

/// Comparison key: case, outer spaces, `\` and the `.md` suffix are ignored.
fn normalize(path: &str) -> String {
    let path = path.trim().replace('\\', "/").to_lowercase();
    let path = path.trim_start_matches("./").trim_start_matches('/');
    path.strip_suffix(".md")
        .unwrap_or(path)
        .trim_end()
        .to_string()
}

fn base_name(key: &str) -> &str {
    key.rsplit('/').next().unwrap_or(key)
}

fn normalize_tag(tag: &str) -> String {
    tag.trim().trim_start_matches('#').trim().to_lowercase()
}

fn note_label(path: &str) -> String {
    let file_name = path.rsplit('/').next().unwrap_or(path);
    if file_name.to_ascii_lowercase().ends_with(".md") {
        file_name[..file_name.len() - 3].to_string()
    } else {
        file_name.to_string()
    }
}

fn edge_kind_rank(kind: GraphEdgeKind) -> u8 {
    match kind {
        GraphEdgeKind::Tag => 0,
        GraphEdgeKind::Wikilink => 1,
    }
}

/// Borrowed graph node reference avoiding heap allocations during snapshot assembly.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
enum NodeRef<'a> {
    Note(&'a str),
    Tag(&'a str),
}

fn cmp_tag_id_with_str(tag: &str, other: &str) -> Ordering {
    let other_bytes = other.as_bytes();
    let prefix: &[u8] = b"tag:";
    match prefix.cmp(&other_bytes[..other_bytes.len().min(prefix.len())]) {
        Ordering::Equal => {
            if other_bytes.len() < prefix.len() {
                Ordering::Greater
            } else {
                tag.as_bytes().cmp(&other_bytes[prefix.len()..])
            }
        }
        ord => ord,
    }
}

impl Ord for NodeRef<'_> {
    fn cmp(&self, other: &Self) -> Ordering {
        match (*self, *other) {
            (Self::Note(a), Self::Note(b)) => a.cmp(b),
            (Self::Tag(a), Self::Tag(b)) => a.cmp(b),
            (Self::Tag(a), Self::Note(b)) => {
                cmp_tag_id_with_str(a, b).then(Ordering::Greater)
            }
            (Self::Note(a), Self::Tag(b)) => {
                cmp_tag_id_with_str(b, a).reverse().then(Ordering::Less)
            }
        }
    }
}

impl PartialOrd for NodeRef<'_> {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl NodeRef<'_> {
    fn into_id(self) -> String {
        match self {
            Self::Note(path) => path.to_string(),
            Self::Tag(tag) => format!("tag:{tag}"),
        }
    }
}

#[derive(Debug)]
struct Target {
    raw: String,
    key: String,
}

#[derive(Debug, Default)]
pub struct MemoryLinkGraph {
    /// Every note of the vault.
    paths: HashSet<String>,
    by_key: HashMap<String, BTreeSet<String>>,
    by_name: HashMap<String, BTreeSet<(String, String)>>,
    /// Outgoing references of each note, resolved or not.
    outgoing: HashMap<String, Vec<Target>>,
    /// Target key to the notes that reference it.
    referrers: HashMap<String, BTreeSet<String>>,
    /// Normalized tags associated with each note.
    note_tags: HashMap<String, BTreeSet<String>>,
    /// Active note paths referencing each normalized tag (never empty).
    tag_notes: HashMap<String, BTreeSet<String>>,
}

impl MemoryLinkGraph {
    fn add_path(&mut self, path: &str) {
        if !self.paths.insert(path.to_string()) {
            return;
        }
        let key = normalize(path);
        self.by_name
            .entry(base_name(&key).to_string())
            .or_default()
            .insert((key.clone(), path.to_string()));
        self.by_key.entry(key).or_default().insert(path.to_string());
    }

    fn remove_path(&mut self, path: &str) {
        if !self.paths.remove(path) {
            return;
        }
        let key = normalize(path);
        if let Some(set) = self.by_name.get_mut(base_name(&key)) {
            set.remove(&(key.clone(), path.to_string()));
            if set.is_empty() {
                self.by_name.remove(base_name(&key));
            }
        }
        if let Some(set) = self.by_key.get_mut(&key) {
            set.remove(path);
            if set.is_empty() {
                self.by_key.remove(&key);
            }
        }
    }

    /// Full path first; a bare name then picks the smallest normalized path.
    fn resolve(&self, key: &str) -> Option<&str> {
        if let Some(path) = self.by_key.get(key).and_then(BTreeSet::first) {
            return Some(path);
        }
        if key.contains('/') {
            return None;
        }
        let (_, path) = self.by_name.get(key)?.first()?;
        Some(path)
    }

    fn set_targets(&mut self, source: &str, targets: &[String]) {
        self.clear_targets(source);
        let targets: Vec<Target> = targets
            .iter()
            .map(|raw| Target {
                raw: raw.clone(),
                key: normalize(raw),
            })
            .filter(|target| !target.key.is_empty())
            .collect();
        for target in &targets {
            self.referrers
                .entry(target.key.clone())
                .or_default()
                .insert(source.to_string());
        }
        self.outgoing.insert(source.to_string(), targets);
    }

    fn clear_targets(&mut self, source: &str) -> Vec<Target> {
        let targets = self.outgoing.remove(source).unwrap_or_default();
        for target in &targets {
            if let Some(set) = self.referrers.get_mut(&target.key) {
                set.remove(source);
                if set.is_empty() {
                    self.referrers.remove(&target.key);
                }
            }
        }
        targets
    }

    fn clear_note_tags(&mut self, path: &str) {
        if let Some(tags) = self.note_tags.remove(path) {
            for tag in tags {
                if let Some(notes) = self.tag_notes.get_mut(&tag) {
                    notes.remove(path);
                    if notes.is_empty() {
                        self.tag_notes.remove(&tag);
                    }
                }
            }
        }
    }

    fn set_note_tags(&mut self, path: &str, tags: BTreeSet<String>) {
        self.clear_note_tags(path);
        if tags.is_empty() {
            return;
        }
        for tag in &tags {
            self.tag_notes
                .entry(tag.clone())
                .or_default()
                .insert(path.to_string());
        }
        self.note_tags.insert(path.to_string(), tags);
    }
}

impl LinkGraph for MemoryLinkGraph {
    fn hydrate(&mut self, notes_links: Vec<(String, Vec<String>)>, existing_paths: &[String]) {
        *self = Self::default();
        for path in existing_paths {
            self.add_path(path);
        }
        for (path, targets) in notes_links {
            self.add_path(&path);
            self.set_targets(&path, &targets);
        }
    }

    fn upsert_note(&mut self, path: &str, targets: &[String], existing_paths: &[String]) {
        for existing in existing_paths {
            self.add_path(existing);
        }
        self.add_path(path);
        self.set_targets(path, targets);
    }

    fn remove_note(&mut self, path: &str) {
        self.clear_targets(path);
        self.clear_note_tags(path);
        self.remove_path(path);
    }

    fn rename_note(&mut self, old_path: &str, new_path: &str) {
        if !self.paths.contains(old_path) {
            return;
        }
        let targets: Vec<String> = self
            .clear_targets(old_path)
            .into_iter()
            .map(|target| target.raw)
            .collect();
        let tags = self.note_tags.get(old_path).cloned().unwrap_or_default();
        self.clear_note_tags(old_path);
        self.remove_path(old_path);
        self.add_path(new_path);
        self.set_targets(new_path, &targets);
        self.set_note_tags(new_path, tags);
    }

    /// Sorted, without duplicates and without the note itself.
    fn backlinks_for(&self, path: &str) -> Vec<String> {
        if !self.paths.contains(path) {
            return Vec::new();
        }
        let key = normalize(path);
        let name = base_name(&key);
        let mut keys = vec![key.as_str()];
        if name != key {
            keys.push(name);
        }
        let sources: BTreeSet<&String> = keys
            .into_iter()
            .filter(|k| self.resolve(k) == Some(path))
            .filter_map(|k| self.referrers.get(k))
            .flatten()
            .filter(|source| source.as_str() != path)
            .collect();
        sources.into_iter().cloned().collect()
    }

    fn broken_links_for(&self, path: &str) -> Vec<String> {
        let mut seen = HashSet::new();
        let mut broken: Vec<String> = self
            .outgoing
            .get(path)
            .into_iter()
            .flatten()
            .filter(|t| self.resolve(&t.key).is_none() && seen.insert(t.key.as_str()))
            .map(|t| t.raw.clone())
            .collect();
        broken.sort();
        broken
    }

    fn upsert_note_tags(&mut self, path: &str, tags: &[String]) {
        let normalized: BTreeSet<String> = tags
            .iter()
            .map(|tag| normalize_tag(tag))
            .filter(|tag| !tag.is_empty())
            .collect();
        self.set_note_tags(path, normalized);
    }

    fn snapshot(&self, query: &GraphQuery) -> VaultGraphSnapshot {
        if let Some(center) = query.center_path.as_deref()
            && !self.paths.contains(center)
        {
            return VaultGraphSnapshot::default();
        }

        // Deduplicate and deterministically order edges by (source, target_id, kind_rank)
        // using borrowed references to avoid intermediate String allocations.
        let estimated_edges = self.outgoing.len() * 4
            + if query.include_tags {
                self.note_tags.len() * 2
            } else {
                0
            };
        let mut edge_list: Vec<(&str, NodeRef<'_>, u8)> = Vec::with_capacity(estimated_edges);
        for source in &self.paths {
            let source_str = source.as_str();
            if let Some(targets) = self.outgoing.get(source_str) {
                for target in targets {
                    if let Some(dest) = self.resolve(&target.key)
                        && dest != source_str
                    {
                        edge_list.push((
                            source_str,
                            NodeRef::Note(dest),
                            edge_kind_rank(GraphEdgeKind::Wikilink),
                        ));
                    }
                }
            }
            if query.include_tags
                && let Some(tags) = self.note_tags.get(source_str)
            {
                for tag in tags {
                    edge_list.push((
                        source_str,
                        NodeRef::Tag(tag.as_str()),
                        edge_kind_rank(GraphEdgeKind::Tag),
                    ));
                }
            }
        }
        edge_list.sort_unstable();
        edge_list.dedup();

        let (mut node_refs, filtered_edges): (Vec<NodeRef<'_>>, Vec<(&str, NodeRef<'_>, u8)>) =
            if let Some(center) = query.center_path.as_deref() {
                let center_ref = NodeRef::Note(self.paths.get(center).map_or(center, String::as_str));
                let mut adj: HashMap<NodeRef<'_>, Vec<NodeRef<'_>>> = HashMap::new();
                for &(src, dst, _) in &edge_list {
                    let src_ref = NodeRef::Note(src);
                    adj.entry(src_ref).or_default().push(dst);
                    adj.entry(dst).or_default().push(src_ref);
                }

                let mut visited: HashSet<NodeRef<'_>> = HashSet::new();
                let mut queue: VecDeque<(NodeRef<'_>, usize)> = VecDeque::new();
                visited.insert(center_ref);
                queue.push_back((center_ref, 0));

                while let Some((node_ref, dist)) = queue.pop_front() {
                    if dist >= usize::from(query.depth) {
                        continue;
                    }
                    if let Some(neighbors) = adj.get(&node_ref) {
                        for &nb in neighbors {
                            if visited.insert(nb) {
                                queue.push_back((nb, dist + 1));
                            }
                        }
                    }
                }

                let kept_edges = edge_list
                    .into_iter()
                    .filter(|&(src, dst, _)| {
                        visited.contains(&NodeRef::Note(src)) && visited.contains(&dst)
                    })
                    .collect();
                let nodes: Vec<NodeRef<'_>> = visited.into_iter().collect();
                (nodes, kept_edges)
            } else {
                let mut nodes: Vec<NodeRef<'_>> = Vec::with_capacity(
                    self.paths.len() + if query.include_tags { self.tag_notes.len() } else { 0 },
                );
                for path in &self.paths {
                    nodes.push(NodeRef::Note(path.as_str()));
                }
                if query.include_tags {
                    for (tag, notes) in &self.tag_notes {
                        if notes.iter().any(|n| self.paths.contains(n)) {
                            nodes.push(NodeRef::Tag(tag.as_str()));
                        }
                    }
                }
                (nodes, edge_list)
            };

        node_refs.sort_unstable();

        let mut degrees: HashMap<NodeRef<'_>, usize> = HashMap::with_capacity(node_refs.len());
        let mut edges: Vec<GraphEdge> = Vec::with_capacity(filtered_edges.len());
        for (source, target, rank) in filtered_edges {
            *degrees.entry(NodeRef::Note(source)).or_default() += 1;
            *degrees.entry(target).or_default() += 1;
            let kind = if rank == edge_kind_rank(GraphEdgeKind::Tag) {
                GraphEdgeKind::Tag
            } else {
                GraphEdgeKind::Wikilink
            };
            edges.push(GraphEdge {
                source: source.to_string(),
                target: target.into_id(),
                kind,
            });
        }

        let nodes = node_refs
            .into_iter()
            .map(|node_ref| {
                let degree = degrees.get(&node_ref).copied().unwrap_or(0);
                let (id, label, kind) = match node_ref {
                    NodeRef::Note(path) => (path.to_string(), note_label(path), GraphNodeKind::Note),
                    NodeRef::Tag(tag) => {
                        (format!("tag:{tag}"), format!("#{tag}"), GraphNodeKind::Tag)
                    }
                };
                GraphNode {
                    id,
                    label,
                    kind,
                    degree,
                }
            })
            .collect();

        VaultGraphSnapshot { nodes, edges }
    }
}
