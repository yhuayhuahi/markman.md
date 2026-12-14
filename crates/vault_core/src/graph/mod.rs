//! In-RAM link graph (`004-graph-and-search`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`. Targets are resolved with the
//! same rules as `parser/`; `tests/link_resolution_parity.rs` keeps them aligned.

#[cfg(test)]
mod tests;

use std::collections::{BTreeSet, HashMap, HashSet};

use crate::domain::LinkGraph;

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
        self.remove_path(old_path);
        self.add_path(new_path);
        self.set_targets(new_path, &targets);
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
}
