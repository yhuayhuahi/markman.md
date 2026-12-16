//! Pure `#tag` extractor combining YAML frontmatter `tags`/`tag` and Markdown body tags.

use crate::domain::PropertyValue;
use crate::parser::syntax::{excluded_ranges, is_excluded, strip_frontmatter};
use std::collections::{BTreeMap, BTreeSet};

/// Extracts normalized, deduplicated, lexicographically sorted tags from frontmatter and body.
///
/// Body tags inside code blocks, inline code, raw HTML, and URLs are ignored. Tags require at
/// least one Unicode letter (purely numeric `#123` is excluded) and are returned lowercase without
/// a leading `#`.
pub(crate) fn extract_tags(
    markdown: &str,
    properties: &BTreeMap<String, PropertyValue>,
) -> Vec<String> {
    let mut tags = BTreeSet::new();

    collect_frontmatter_tags(properties, &mut tags);

    let split = strip_frontmatter(markdown);
    collect_body_tags(split.body, &mut tags);

    tags.into_iter().collect()
}

fn collect_frontmatter_tags(
    properties: &BTreeMap<String, PropertyValue>,
    out: &mut BTreeSet<String>,
) {
    for key in ["tags", "tag"] {
        let Some(value) = properties.get(key) else {
            continue;
        };
        match value {
            PropertyValue::List(items) => {
                for item in items {
                    for token in item.split(',') {
                        if let Some(norm) = normalize_tag(token.trim()) {
                            out.insert(norm);
                        }
                    }
                }
            }
            PropertyValue::String(s) => {
                for token in s.split(|c: char| c == ',' || c.is_whitespace()) {
                    if let Some(norm) = normalize_tag(token) {
                        out.insert(norm);
                    }
                }
            }
            PropertyValue::Number(_) | PropertyValue::Bool(_) => {}
        }
    }
}

fn collect_body_tags(body: &str, out: &mut BTreeSet<String>) {
    let excluded = excluded_ranges(body);
    let mut iter = body.char_indices().peekable();

    while let Some((idx, ch)) = iter.next() {
        if ch != '#' || is_excluded(&excluded, idx) {
            continue;
        }
        if !is_valid_tag_prefix(body, idx) {
            continue;
        }

        let start = idx + '#'.len_utf8();
        let mut end = start;
        while let Some(&(next_idx, next_ch)) = iter.peek() {
            if is_tag_char(next_ch) {
                end = next_idx + next_ch.len_utf8();
                iter.next();
            } else {
                break;
            }
        }
        if end > start
            && let Some(norm) = normalize_tag(&body[start..end])
        {
            out.insert(norm);
        }
    }
}

fn is_valid_tag_prefix(body: &str, hash_idx: usize) -> bool {
    if hash_idx == 0 {
        return true;
    }
    let before = &body[..hash_idx];
    let Some(prev) = before.chars().next_back() else {
        return true;
    };
    if prev.is_alphanumeric() || prev == '_' || prev == '#' {
        return false;
    }
    // Reject URL fragments such as `https://example.com/#section` or `mailto:a@b#c`.
    let token_start = before
        .char_indices()
        .rev()
        .find(|&(_, c)| c.is_whitespace() || matches!(c, '(' | '<' | '"' | '\'' | '['))
        .map_or(0, |(pos, c)| pos + c.len_utf8());
    let token = &before[token_start..];
    !(token.contains("://") || token.starts_with("mailto:"))
}

fn is_tag_char(ch: char) -> bool {
    ch.is_alphanumeric() || matches!(ch, '_' | '-' | '/')
}

fn normalize_tag(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_start_matches('#').trim_end_matches('/');
    if trimmed.is_empty() || trimmed.starts_with('/') || trimmed.contains("//") {
        return None;
    }
    let mut has_letter = false;
    for ch in trimmed.chars() {
        if !is_tag_char(ch) {
            return None;
        }
        if ch.is_alphabetic() {
            has_letter = true;
        }
    }
    if !has_letter {
        return None;
    }
    Some(trimmed.to_lowercase())
}
