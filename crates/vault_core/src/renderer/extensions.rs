//! Pure math expression scanner (`$...$` / `$$...$$`) and callout transformer (`> [!TIPO]`).

use crate::renderer::highlight::escape_html;
use pulldown_cmark::{Event, Tag, TagEnd};
use std::ops::Range;

/// Kind of LaTeX math delimiter.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum MathKind {
    Inline,
    Block,
}

/// Extracted math expression outside code/HTML ranges.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct MathSpan {
    pub range: Range<usize>,
    pub kind: MathKind,
    pub content: String,
}

/// Supported callout variants (case-insensitive input, lowercase output).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CalloutKind {
    Note,
    Tip,
    Important,
    Warning,
    Caution,
}

impl CalloutKind {
    pub(crate) fn parse(raw: &str) -> Option<Self> {
        match raw.to_ascii_lowercase().as_str() {
            "note" => Some(Self::Note),
            "tip" => Some(Self::Tip),
            "important" => Some(Self::Important),
            "warning" => Some(Self::Warning),
            "caution" => Some(Self::Caution),
            _ => None,
        }
    }

    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Note => "note",
            Self::Tip => "tip",
            Self::Important => "important",
            Self::Warning => "warning",
            Self::Caution => "caution",
        }
    }

    pub(crate) fn default_title(self) -> &'static str {
        match self {
            Self::Note => "Note",
            Self::Tip => "Tip",
            Self::Important => "Important",
            Self::Warning => "Warning",
            Self::Caution => "Caution",
        }
    }
}

fn is_excluded(ranges: &[Range<usize>], position: usize) -> bool {
    let next = ranges.partition_point(|range| range.start <= position);
    next > 0 && position < ranges[next - 1].end
}

fn is_escaped(bytes: &[u8], position: usize) -> bool {
    let backslashes = bytes[..position].iter().rev().take_while(|&&b| b == b'\\');
    backslashes.count() % 2 == 1
}

/// Finds non-overlapping `$$...$$` and `$...$` math spans outside `excluded` code/HTML ranges.
///
/// Inline math requires no whitespace immediately after the opening `$` or before the closing `$`,
/// stays on a single line, and rejects closing `$` followed by an ASCII digit (e.g. `$10 y $20`).
pub(crate) fn find_math_spans(body: &str, excluded: &[Range<usize>]) -> Vec<MathSpan> {
    let bytes = body.as_bytes();
    let len = bytes.len();
    let mut spans = Vec::new();
    let mut i = 0;

    while i < len {
        if bytes[i] != b'$' || is_excluded(excluded, i) || is_escaped(bytes, i) {
            i += 1;
            continue;
        }

        // Block math: $$...$$
        if bytes.get(i + 1) == Some(&b'$') {
            if let Some(close) = find_closing_block_math(bytes, i + 2, excluded) {
                let inner = body[i + 2..close].trim();
                if !inner.is_empty() {
                    spans.push(MathSpan {
                        range: i..close + 2,
                        kind: MathKind::Block,
                        content: inner.to_string(),
                    });
                    i = close + 2;
                    continue;
                }
            }
            i += 2;
            continue;
        }

        // Inline math: $...$
        if let Some(next_ch) = body[i + 1..].chars().next()
            && !next_ch.is_whitespace()
            && let Some(close) = find_closing_inline_math(bytes, i + 1, excluded)
        {
            let inner = body[i + 1..close].trim();
            if !inner.is_empty() {
                spans.push(MathSpan {
                    range: i..close + 1,
                    kind: MathKind::Inline,
                    content: inner.to_string(),
                });
                i = close + 1;
                continue;
            }
        }

        i += 1;
    }

    spans
}

fn find_closing_block_math(bytes: &[u8], start: usize, excluded: &[Range<usize>]) -> Option<usize> {
    let mut j = start;
    while j + 1 < bytes.len() {
        if bytes[j] == b'$'
            && bytes[j + 1] == b'$'
            && !is_excluded(excluded, j)
            && !is_escaped(bytes, j)
        {
            return Some(j);
        }
        j += 1;
    }
    None
}

fn find_closing_inline_math(bytes: &[u8], start: usize, excluded: &[Range<usize>]) -> Option<usize> {
    let mut j = start;
    while j < bytes.len() {
        if bytes[j] == b'\n' || bytes[j] == b'\r' {
            return None;
        }
        if bytes[j] == b'$'
            && bytes.get(j + 1) != Some(&b'$')
            && !is_excluded(excluded, j)
            && !is_escaped(bytes, j)
        {
            let prev_is_space = j > start && bytes[j - 1].is_ascii_whitespace();
            let next_is_digit = bytes.get(j + 1).is_some_and(u8::is_ascii_digit);
            if !prev_is_space && !next_is_digit {
                return Some(j);
            }
        }
        j += 1;
    }
    None
}

/// Formats a `MathSpan` into its contracted HTML representation.
pub(crate) fn render_math_html(span: &MathSpan) -> String {
    let escaped = escape_html(&span.content);
    match span.kind {
        MathKind::Inline => {
            format!("<span class=\"mm-math mm-math-inline\" data-math=\"inline\">{escaped}</span>")
        }
        MathKind::Block => {
            format!("<div class=\"mm-math mm-math-block\" data-math=\"block\">{escaped}</div>")
        }
    }
}

/// Transforms `> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]` blockquotes into semantic callout divs.
pub(crate) fn transform_callouts<'a>(events: Vec<Event<'a>>) -> Vec<Event<'a>> {
    let mut out = Vec::with_capacity(events.len());
    let mut quote_stack: Vec<bool> = Vec::new();
    let mut i = 0;

    while i < events.len() {
        match &events[i] {
            Event::Start(Tag::BlockQuote(_)) => {
                if let Some((kind, title, consume_until, remaining_first_line)) =
                    detect_callout(&events, i + 1)
                {
                    quote_stack.push(true);
                    let kind_str = kind.as_str();
                    let title_escaped = escape_html(&title);
                    out.push(Event::Html(
                        format!(
                            "<div class=\"mm-callout mm-callout-{kind_str}\" data-callout=\"{kind_str}\"><div class=\"mm-callout-title\">{title_escaped}</div><div class=\"mm-callout-body\">"
                        )
                        .into(),
                    ));
                    if let Some(rest) = remaining_first_line {
                        out.push(Event::Start(Tag::Paragraph));
                        out.push(Event::Text(rest.into()));
                    }
                    i = consume_until;
                    continue;
                }
                quote_stack.push(false);
                out.push(events[i].clone());
            }
            Event::End(TagEnd::BlockQuote(_)) => {
                if quote_stack.pop() == Some(true) {
                    out.push(Event::Html("</div></div>".into()));
                } else {
                    out.push(events[i].clone());
                }
            }
            _ => out.push(events[i].clone()),
        }
        i += 1;
    }

    out
}

/// Checks whether a blockquote starts with `[!<KIND>]` (case-insensitive) in its first paragraph.
///
/// Returns `(kind, title, next_event_index, optional_remaining_paragraph_text)`.
fn detect_callout<'a>(
    events: &[Event<'a>],
    start: usize,
) -> Option<(CalloutKind, String, usize, Option<String>)> {
    if !matches!(events.get(start), Some(Event::Start(Tag::Paragraph))) {
        return None;
    }

    let mut first_line = String::new();
    let mut cursor = start + 1;
    let mut hit_break = false;
    let mut hit_end_para = false;

    while let Some(ev) = events.get(cursor) {
        match ev {
            Event::Text(t) | Event::Code(t) => {
                if let Some((before_nl, after_nl)) = t.split_once('\n') {
                    first_line.push_str(before_nl);
                    let (kind, title, _) = parse_callout_marker(&first_line)?;
                    let resolved_title = if title.is_empty() {
                        kind.default_title().to_string()
                    } else {
                        title.to_string()
                    };
                    return Some((kind, resolved_title, cursor + 1, Some(after_nl.to_string())));
                }
                first_line.push_str(t);
                cursor += 1;
            }
            Event::SoftBreak | Event::HardBreak => {
                hit_break = true;
                cursor += 1;
                break;
            }
            Event::End(TagEnd::Paragraph) => {
                hit_end_para = true;
                cursor += 1;
                break;
            }
            _ => return None,
        }
    }

    let (kind, title, _) = parse_callout_marker(&first_line)?;
    let resolved_title = if title.is_empty() {
        kind.default_title().to_string()
    } else {
        title.to_string()
    };

    if hit_end_para {
        Some((kind, resolved_title, cursor, None))
    } else if hit_break {
        if matches!(events.get(cursor), Some(Event::End(TagEnd::Paragraph))) {
            Some((kind, resolved_title, cursor + 1, None))
        } else {
            Some((kind, resolved_title, cursor, Some(String::new())))
        }
    } else {
        None
    }
}

fn parse_callout_marker(text: &str) -> Option<(CalloutKind, &str, Option<&str>)> {
    let rest = text.strip_prefix("[!")?;
    let close_idx = rest.find(']')?;
    let raw_kind = &rest[..close_idx];
    let kind = CalloutKind::parse(raw_kind)?;
    let after_bracket = &rest[close_idx + 1..];

    if let Some((line, next_lines)) = after_bracket.split_once('\n') {
        if !line.is_empty() && !line.starts_with([' ', '\t', '\r']) {
            return None;
        }
        return Some((kind, line.trim(), Some(next_lines)));
    }

    if !after_bracket.is_empty() && !after_bracket.starts_with([' ', '\t']) {
        return None;
    }
    Some((kind, after_bracket.trim(), None))
}
