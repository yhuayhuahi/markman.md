//! In-RAM full-text search index (`004-graph-and-search`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`. Holds plain text, never HTML.

#[cfg(test)]
mod tests;

use std::collections::BTreeMap;

use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::domain::{SearchHit, SearchIndex};

/// Context kept before and after a match, in characters.
const BEFORE: usize = 40;
const AFTER: usize = 100;

/// Appends `c` lowercased and without accents. `ñ` stays a letter of its own.
fn fold_into(c: char, out: &mut String) {
    if c.is_ascii() {
        out.push(c.to_ascii_lowercase());
    } else if matches!(c, 'ñ' | 'Ñ') {
        out.push('ñ');
    } else {
        std::iter::once(c)
            .nfd()
            .filter(|d| !is_combining_mark(*d))
            .for_each(|d| out.extend(d.to_lowercase()));
    }
}

fn fold(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    text.chars().for_each(|c| fold_into(c, &mut out));
    out
}

/// Byte position in `text` of the character that produced folded byte `target`.
fn original_offset(text: &str, target: usize) -> usize {
    let mut folded = String::new();
    for (offset, c) in text.char_indices() {
        fold_into(c, &mut folded);
        if folded.len() > target {
            return offset;
        }
    }
    text.len()
}

/// Readable excerpt around byte `position`, cut on character boundaries.
fn excerpt(text: &str, position: usize) -> String {
    let start = text[..position]
        .char_indices()
        .rev()
        .nth(BEFORE - 1)
        .map_or(0, |(i, _)| i);
    let end = text[position..]
        .char_indices()
        .nth(AFTER)
        .map_or(text.len(), |(i, _)| position + i);
    let words: Vec<&str> = text[start..end].split_whitespace().collect();
    let prefix = if start > 0 { "…" } else { "" };
    let suffix = if end < text.len() { "…" } else { "" };
    format!("{prefix}{}{suffix}", words.join(" "))
}

#[derive(Debug)]
struct Entry {
    title: String,
    body: String,
    folded_title: String,
    folded_body: String,
}

impl Entry {
    fn new(title: &str, body: &str) -> Self {
        Self {
            title: title.to_string(),
            body: body.to_string(),
            folded_title: fold(title),
            folded_body: fold(body),
        }
    }

    /// `None` unless every term appears in the title or the body.
    fn score(&self, terms: &[&str]) -> Option<f32> {
        terms.iter().try_fold(0.0, |total, term| {
            let in_title = self.folded_title.contains(term);
            let in_body = self.folded_body.matches(term).take(10).count();
            if !in_title && in_body == 0 {
                return None;
            }
            // A title match outweighs any number of body matches.
            let title = if in_title { 10.0 } else { 0.0 };
            let body = if in_body > 0 {
                1.0 + in_body as f32 * 0.1
            } else {
                0.0
            };
            Some(total + title + body)
        })
    }

    fn snippet(&self, terms: &[&str]) -> String {
        let first = terms.iter().filter_map(|t| self.folded_body.find(t)).min();
        excerpt(
            &self.body,
            first.map_or(0, |at| original_offset(&self.body, at)),
        )
    }
}

#[derive(Debug, Default)]
pub struct MemorySearchIndex {
    notes: BTreeMap<String, Entry>,
}

impl SearchIndex for MemorySearchIndex {
    fn hydrate(&mut self, notes: Vec<(String, String, String)>) {
        self.notes = notes
            .into_iter()
            .map(|(path, title, body)| (path, Entry::new(&title, &body)))
            .collect();
    }

    fn upsert_note(&mut self, path: &str, title: &str, plain_content: &str) {
        self.notes
            .insert(path.to_string(), Entry::new(title, plain_content));
    }

    fn remove_note(&mut self, path: &str) {
        self.notes.remove(path);
    }

    fn rename_note(&mut self, old_path: &str, new_path: &str, new_title: &str) {
        if let Some(mut entry) = self.notes.remove(old_path) {
            entry.title = new_title.to_string();
            entry.folded_title = fold(new_title);
            self.notes.insert(new_path.to_string(), entry);
        }
    }

    /// All terms must match; results go by score, then path.
    fn search(&self, query: &str) -> Vec<SearchHit> {
        let folded = fold(query);
        let terms: Vec<&str> = folded.split_whitespace().collect();
        if terms.is_empty() {
            return Vec::new();
        }
        let mut hits: Vec<SearchHit> = self
            .notes
            .iter()
            .filter_map(|(path, entry)| {
                Some(SearchHit {
                    path: path.clone(),
                    title: entry.title.clone(),
                    score: entry.score(&terms)?,
                    snippet: entry.snippet(&terms),
                })
            })
            .collect();
        // Stable: equal scores keep the path order of the map.
        hits.sort_by(|a, b| b.score.total_cmp(&a.score));
        hits
    }
}
