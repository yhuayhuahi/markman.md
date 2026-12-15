//! In-RAM full-text search index (`004-graph-and-search`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`. Holds plain text, never HTML.

#[cfg(test)]
mod tests;

use std::collections::{BTreeMap, BTreeSet, HashMap};

use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::domain::{PropertyValue, SearchHit, SearchIndex};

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

#[derive(Debug, Clone)]
enum FoldedProperty {
    Bool(bool),
    Number(f64, String),
    String(String),
    List(Vec<String>),
}

impl FoldedProperty {
    fn from_value(value: &PropertyValue) -> Self {
        match value {
            PropertyValue::Bool(b) => Self::Bool(*b),
            PropertyValue::Number(n) => Self::Number(*n, fold(&n.to_string())),
            PropertyValue::String(s) => Self::String(fold(s)),
            PropertyValue::List(items) => {
                Self::List(items.iter().map(|item| fold(item)).collect())
            }
        }
    }

    fn matches(&self, query_val: &str) -> bool {
        match self {
            Self::Bool(b) => (*b && query_val == "true") || (!*b && query_val == "false"),
            Self::Number(n, folded_str) => {
                query_val == folded_str
                    || query_val.parse::<f64>().ok().is_some_and(|q| q == *n)
            }
            Self::String(s) => s.contains(query_val),
            Self::List(items) => items.iter().any(|item| item.contains(query_val)),
        }
    }
}

#[derive(Debug, Default)]
struct ParsedQuery {
    tags: Vec<String>,
    props: Vec<(String, String)>,
    terms: Vec<String>,
}

impl ParsedQuery {
    fn is_empty(&self) -> bool {
        self.tags.is_empty() && self.props.is_empty() && self.terms.is_empty()
    }
}

fn tokenize_query(query: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;

    for ch in query.chars() {
        if ch == '"' {
            in_quotes = !in_quotes;
            current.push(ch);
        } else if ch.is_whitespace() && !in_quotes {
            if !current.is_empty() {
                tokens.push(std::mem::take(&mut current));
            }
        } else {
            current.push(ch);
        }
    }
    if !current.is_empty() {
        tokens.push(current);
    }
    tokens
}

fn parse_query(query: &str) -> ParsedQuery {
    let mut parsed = ParsedQuery::default();
    for raw in tokenize_query(query) {
        if raw.starts_with('#') {
            let tag = fold(raw.trim_start_matches('#').trim());
            if !tag.is_empty() {
                parsed.tags.push(tag);
            }
        } else if let Some((raw_k, raw_v)) = raw.split_once(':') {
            let key = fold(raw_k.trim());
            let trimmed_v = raw_v.trim();
            let unquoted = trimmed_v.strip_prefix('"').unwrap_or(trimmed_v);
            let unquoted = unquoted.strip_suffix('"').unwrap_or(unquoted);
            let val = fold(unquoted.trim());
            if !key.is_empty() && !val.is_empty() {
                parsed.props.push((key, val));
            }
        } else {
            let folded = fold(&raw);
            for term in folded.split_whitespace() {
                if !term.is_empty() {
                    parsed.terms.push(term.to_string());
                }
            }
        }
    }
    parsed
}

#[derive(Debug, Default)]
struct NoteMetadata {
    tags: BTreeSet<String>,
    properties: BTreeMap<String, FoldedProperty>,
}

#[derive(Debug, Default)]
pub struct MemorySearchIndex {
    notes: BTreeMap<String, Entry>,
    metadata: HashMap<String, NoteMetadata>,
}

impl SearchIndex for MemorySearchIndex {
    fn hydrate(&mut self, notes: Vec<(String, String, String)>) {
        self.notes = notes
            .into_iter()
            .map(|(path, title, body)| (path, Entry::new(&title, &body)))
            .collect();
        self.metadata.clear();
    }

    fn upsert_note(&mut self, path: &str, title: &str, plain_content: &str) {
        self.notes
            .insert(path.to_string(), Entry::new(title, plain_content));
    }

    fn remove_note(&mut self, path: &str) {
        self.notes.remove(path);
        self.metadata.remove(path);
    }

    fn rename_note(&mut self, old_path: &str, new_path: &str, new_title: &str) {
        if let Some(mut entry) = self.notes.remove(old_path) {
            entry.title = new_title.to_string();
            entry.folded_title = fold(new_title);
            self.notes.insert(new_path.to_string(), entry);
            if let Some(meta) = self.metadata.remove(old_path) {
                self.metadata.insert(new_path.to_string(), meta);
            }
        }
    }

    /// All filters and terms must match (AND); results go by score, then path.
    fn search(&self, query: &str) -> Vec<SearchHit> {
        let parsed = parse_query(query);
        if parsed.is_empty() {
            return Vec::new();
        }
        let term_refs: Vec<&str> = parsed.terms.iter().map(String::as_str).collect();
        let has_filters = !parsed.tags.is_empty() || !parsed.props.is_empty();

        let mut hits: Vec<SearchHit> = self
            .notes
            .iter()
            .filter_map(|(path, entry)| {
                if has_filters {
                    let meta = self.metadata.get(path)?;
                    if !parsed.tags.iter().all(|t| meta.tags.contains(t)) {
                        return None;
                    }
                    if !parsed
                        .props
                        .iter()
                        .all(|(k, v)| meta.properties.get(k).is_some_and(|prop| prop.matches(v)))
                    {
                        return None;
                    }
                }

                let (score, snippet) = if term_refs.is_empty() {
                    (1.0, excerpt(&entry.body, 0))
                } else {
                    (entry.score(&term_refs)?, entry.snippet(&term_refs))
                };

                Some(SearchHit {
                    path: path.clone(),
                    title: entry.title.clone(),
                    score,
                    snippet,
                })
            })
            .collect();
        // Stable: equal scores keep the path order of the map.
        hits.sort_by(|a, b| b.score.total_cmp(&a.score));
        hits
    }

    fn upsert_note_metadata(
        &mut self,
        path: &str,
        tags: &[String],
        properties: &BTreeMap<String, PropertyValue>,
    ) {
        let folded_tags: BTreeSet<String> = tags
            .iter()
            .map(|t| fold(t.trim().trim_start_matches('#').trim()))
            .filter(|t| !t.is_empty())
            .collect();
        let mut folded_props = BTreeMap::new();
        for (k, v) in properties {
            let fk = fold(k.trim());
            if !fk.is_empty() {
                folded_props.insert(fk, FoldedProperty::from_value(v));
            }
        }
        if folded_tags.is_empty() && folded_props.is_empty() {
            self.metadata.remove(path);
        } else {
            self.metadata.insert(
                path.to_string(),
                NoteMetadata {
                    tags: folded_tags,
                    properties: folded_props,
                },
            );
        }
    }
}
