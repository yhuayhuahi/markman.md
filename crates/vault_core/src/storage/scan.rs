//! Deterministic snapshot of the visible folders and notes of a vault.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::Path;
use std::time::SystemTime;

use super::paths::is_note_name;
use crate::domain::VaultNode;

/// What identifies a note version without reading it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Stamp {
    pub len: u64,
    pub modified: Option<SystemTime>,
}

impl Stamp {
    pub(super) fn of(metadata: &fs::Metadata) -> Self {
        Self {
            len: metadata.len(),
            modified: metadata.modified().ok(),
        }
    }
}

/// Relative path to `None` for folders and `Some(stamp)` for notes.
pub(super) type Snapshot = BTreeMap<String, Option<Stamp>>;

/// Hidden entries and symlinks are skipped; unreadable subfolders are ignored.
pub(super) fn snapshot(root: &Path) -> io::Result<Snapshot> {
    snapshot_dir(root, "")
}

/// Same as `snapshot`, for the folder `directory` whose vault path is `prefix`.
/// Entries are keyed by their full vault path; `directory` itself is not listed.
pub(super) fn snapshot_dir(directory: &Path, prefix: &str) -> io::Result<Snapshot> {
    let mut entries = Snapshot::new();
    let mut first = true;
    let mut pending = vec![(directory.to_path_buf(), prefix.to_string())];
    while let Some((directory, prefix)) = pending.pop() {
        let listing = match fs::read_dir(&directory) {
            Ok(listing) => listing,
            Err(error) if std::mem::take(&mut first) => return Err(error),
            Err(_) => continue,
        };
        first = false;
        for entry in listing.flatten() {
            let (Ok(name), Ok(kind)) = (entry.file_name().into_string(), entry.file_type()) else {
                continue;
            };
            if name.starts_with('.') || kind.is_symlink() {
                continue;
            }
            let relative = if prefix.is_empty() {
                name.clone()
            } else {
                format!("{prefix}/{name}")
            };
            if kind.is_dir() {
                pending.push((entry.path(), relative.clone()));
                entries.insert(relative, None);
            } else if is_note_name(&name)
                && let Ok(metadata) = entry.metadata()
            {
                entries.insert(relative, Some(Stamp::of(&metadata)));
            }
        }
    }
    Ok(entries)
}

/// Builds the tree with folders first, then notes, each ignoring case.
pub(super) fn tree(root_name: String, entries: &Snapshot) -> VaultNode {
    let mut children: BTreeMap<&str, Vec<(&str, bool)>> = BTreeMap::new();
    for (path, stamp) in entries {
        let parent = path.rsplit_once('/').map_or("", |(parent, _)| parent);
        children
            .entry(parent)
            .or_default()
            .push((path, stamp.is_none()));
    }
    build(root_name, "", true, &children)
}

fn build(
    name: String,
    path: &str,
    is_dir: bool,
    children: &BTreeMap<&str, Vec<(&str, bool)>>,
) -> VaultNode {
    let mut nodes: Vec<VaultNode> = children
        .get(path)
        .filter(|_| is_dir)
        .into_iter()
        .flatten()
        .map(|(child, child_is_dir)| {
            let base = child.rsplit('/').next().unwrap_or(child).to_string();
            build(base, child, *child_is_dir, children)
        })
        .collect();
    nodes.sort_by_cached_key(|n| (!n.is_dir, n.name.to_lowercase(), n.name.clone()));
    VaultNode {
        name,
        path: path.to_string(),
        is_dir,
        children: nodes,
    }
}
