//! `[[wikilink]]` syntax and target resolution.
//!
//! `parser/syntax.rs` and `renderer/syntax.rs` are identical copies: sibling modules
//! may not import each other (Zero-Collision). Edit both; `tests/wikilink_parity.rs`
//! fails when they differ.

use pulldown_cmark::{Event, Options, Parser, Tag};
use std::collections::HashMap;
use std::ops::Range;

/// One `[[target#section|alias]]` reference found outside code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WikiLinkRef {
    /// Requested note name or relative path, trimmed.
    pub target: String,
    /// Heading after `#`, if any.
    pub section: Option<String>,
    /// Visible text after `|`, if any.
    pub alias: Option<String>,
}

/// Markdown extensions enabled for both scanning and rendering.
pub(crate) fn markdown_options() -> Options {
    Options::ENABLE_TABLES | Options::ENABLE_TASKLISTS | Options::ENABLE_STRIKETHROUGH
}

/// Byte ranges of code and raw HTML, in document order.
pub(crate) fn excluded_ranges(markdown: &str) -> Vec<Range<usize>> {
    Parser::new_ext(markdown, markdown_options())
        .into_offset_iter()
        .filter(|(event, _)| {
            matches!(
                event,
                Event::Start(Tag::CodeBlock(_) | Tag::HtmlBlock)
                    | Event::Code(_)
                    | Event::InlineHtml(_)
            )
        })
        .map(|(_, range)| range)
        .collect()
}

pub(crate) fn is_excluded(ranges: &[Range<usize>], position: usize) -> bool {
    let next = ranges.partition_point(|range| range.start <= position);
    next > 0 && position < ranges[next - 1].end
}

/// Result of splitting optional closed YAML frontmatter on line 1 from the Markdown body.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct FrontmatterSplit<'a> {
    /// Inner YAML text between opening `---` and closing `---` or `...`, if closed.
    pub frontmatter: Option<&'a str>,
    /// Remaining Markdown body after the closing delimiter (or the full document when `None`).
    pub body: &'a str,
    /// Byte offset in the original document where `body` starts.
    pub body_offset: usize,
}

/// Splits a closed YAML frontmatter block starting on line 1 (`---` ... `---` or `...`).
///
/// If line 1 is not `---` or no closing delimiter exists, returns `frontmatter: None` and the
/// full document as `body` with `body_offset: 0`.
pub(crate) fn strip_frontmatter(markdown: &str) -> FrontmatterSplit<'_> {
    let mut lines = markdown.split_inclusive('\n');
    let Some(first) = lines.next() else {
        return FrontmatterSplit {
            frontmatter: None,
            body: markdown,
            body_offset: 0,
        };
    };
    if first.trim_end_matches(['\r', '\n']).trim_end_matches([' ', '\t']) != "---" {
        return FrontmatterSplit {
            frontmatter: None,
            body: markdown,
            body_offset: 0,
        };
    }

    let fm_start = first.len();
    let mut offset = fm_start;
    for line in lines {
        let trimmed = line.trim_end_matches(['\r', '\n']).trim_end_matches([' ', '\t']);
        if trimmed == "---" || trimmed == "..." {
            let body_offset = offset + line.len();
            return FrontmatterSplit {
                frontmatter: Some(&markdown[fm_start..offset]),
                body: &markdown[body_offset..],
                body_offset,
            };
        }
        offset += line.len();
    }

    FrontmatterSplit {
        frontmatter: None,
        body: markdown,
        body_offset: 0,
    }
}

fn non_empty(text: &str) -> Option<String> {
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_string())
}

fn parse_inner(inner: &str) -> Option<WikiLinkRef> {
    if inner.contains(['[', ']', '\r']) {
        return None;
    }
    let (destination, alias) = match inner.split_once('|') {
        // Tables require the pipe to be written as `\|`.
        Some((left, right)) => (left.strip_suffix('\\').unwrap_or(left), non_empty(right)),
        None => (inner, None),
    };
    let (target, section) = match destination.split_once('#') {
        Some((left, right)) => (left, non_empty(right)),
        None => (destination, None),
    };
    if normalize(target).is_empty() {
        return None;
    }
    Some(WikiLinkRef {
        target: target.trim().to_string(),
        section,
        alias,
    })
}

fn is_escaped(bytes: &[u8], position: usize) -> bool {
    let backslashes = bytes[..position].iter().rev().take_while(|&&b| b == b'\\');
    backslashes.count() % 2 == 1
}

/// Every wikilink outside code, with its byte range, in order of appearance.
///
/// Links never span lines. Nested brackets are literal text. Runs in linear time.
pub(crate) fn find_wikilinks(markdown: &str) -> Vec<(Range<usize>, WikiLinkRef)> {
    struct Open {
        start: usize,
        found_before: usize,
        nested: bool,
    }

    let split = strip_frontmatter(markdown);
    let body = split.body;
    let base = split.body_offset;
    let excluded = excluded_ranges(body);
    let mut found = Vec::new();
    let mut offset = 0;
    for line in body.split_inclusive('\n') {
        let bytes = line.as_bytes();
        let mut open: Vec<Open> = Vec::new();
        let mut i = 0;
        while i + 1 < bytes.len() {
            let pair = &bytes[i..i + 2];
            if (pair != b"[[" && pair != b"]]") || is_excluded(&excluded, offset + i) {
                i += 1;
            } else if pair == b"[[" {
                if bytes.get(i + 2) == Some(&b'[') || is_escaped(bytes, i) {
                    i += 1;
                    continue;
                }
                open.push(Open {
                    start: i,
                    found_before: found.len(),
                    nested: false,
                });
                i += 2;
            } else if let Some(current) = open.pop() {
                if current.nested {
                    found.truncate(current.found_before);
                } else if let Some(link) = parse_inner(&line[current.start + 2..i]) {
                    found.push((base + offset + current.start..base + offset + i + 2, link));
                }
                if let Some(parent) = open.last_mut() {
                    parent.nested = true;
                }
                i += 2;
            } else {
                i += 1;
            }
        }
        offset += line.len();
    }
    found
}

/// Comparison key: case, outer spaces, `\` and the `.md` suffix are ignored.
fn normalize(path: &str) -> String {
    let path = path.trim().replace('\\', "/").to_lowercase();
    let path = path.trim_start_matches("./").trim_start_matches('/');
    path.strip_suffix(".md")
        .unwrap_or(path)
        .trim_end()
        .to_string()
}

/// Lookup over the vault paths received for one call.
pub(crate) struct Catalog<'a> {
    by_path: HashMap<String, &'a str>,
    by_name: HashMap<String, (String, &'a str)>,
}

impl<'a> Catalog<'a> {
    pub(crate) fn new(existing_paths: &'a [String]) -> Self {
        let mut by_path: HashMap<String, &'a str> = HashMap::new();
        let mut by_name: HashMap<String, (String, &'a str)> = HashMap::new();
        for path in existing_paths {
            let path = path.as_str();
            let key = normalize(path);
            let name = key.rsplit('/').next().unwrap_or(&key).to_string();
            by_path
                .entry(key.clone())
                .and_modify(|current| *current = (*current).min(path))
                .or_insert(path);
            let candidate = (key, path);
            by_name
                .entry(name)
                .and_modify(|current| {
                    if candidate < *current {
                        current.clone_from(&candidate);
                    }
                })
                .or_insert_with(|| candidate.clone());
        }
        Self { by_path, by_name }
    }

    /// Canonical path for `target`, or `None` when the link is broken.
    ///
    /// A full path wins (so a root note beats nested ones); a bare name then picks
    /// the lexicographically smallest normalized path.
    pub(crate) fn resolve(&self, target: &str) -> Option<&'a str> {
        let key = normalize(target);
        if let Some(path) = self.by_path.get(&key) {
            return Some(path);
        }
        if key.contains('/') {
            return None;
        }
        self.by_name.get(&key).map(|(_, path)| *path)
    }
}
