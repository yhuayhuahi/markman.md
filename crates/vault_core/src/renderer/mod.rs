//! Pure Markdown-to-sanitized-HTML rendering (`003-markdown-and-links`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.
//! HTML contract: `specs/003-markdown-and-links/contracts/html-output.md`.

mod syntax;

use crate::domain::MarkdownRenderer;
use pulldown_cmark::{CodeBlockKind, CowStr, Event, Parser, Tag, TagEnd, html};
use std::borrow::Cow;
use std::collections::HashSet;
use std::ops::Range;
use syntax::{Catalog, WikiLinkRef, find_wikilinks, markdown_options};

/// Delimiters of the placeholder that stands for a wikilink while Markdown is parsed.
const OPEN: char = '\u{E000}';
const CLOSE: char = '\u{E001}';

type Links = [(Range<usize>, WikiLinkRef)];

#[derive(Debug, Default)]
pub struct PureMarkdownRenderer;

impl MarkdownRenderer for PureMarkdownRenderer {
    fn render_html(&self, markdown: &str, existing_paths: &[String]) -> String {
        if markdown.is_empty() {
            return String::new();
        }
        let source = markdown.replace([OPEN, CLOSE], "\u{FFFD}");
        let links = find_wikilinks(&source);
        let prepared = insert_placeholders(&source, &links);
        let catalog = Catalog::new(existing_paths);
        let events = expand_events(&prepared, &source, &links, &catalog);
        let mut unsafe_html = String::new();
        html::push_html(&mut unsafe_html, events.into_iter());
        sanitize(&unsafe_html)
    }
}

fn insert_placeholders(source: &str, links: &Links) -> String {
    let mut prepared = String::with_capacity(source.len());
    let mut last = 0;
    for (index, (range, _)) in links.iter().enumerate() {
        prepared.push_str(&source[last..range.start]);
        prepared.push_str(&format!("{OPEN}{index}{CLOSE}"));
        last = range.end;
    }
    prepared.push_str(&source[last..]);
    prepared
}

enum Piece<'a> {
    Literal(&'a str),
    Link(usize),
}

fn pieces<'a>(text: &'a str, links: &Links) -> Vec<Piece<'a>> {
    let mut pieces = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find(OPEN) {
        let after = &rest[start + OPEN.len_utf8()..];
        let placeholder = after.split_once(CLOSE).and_then(|(number, tail)| {
            let index = number.parse::<usize>().ok()?;
            (index < links.len()).then_some((index, tail))
        });
        match placeholder {
            Some((index, tail)) => {
                pieces.push(Piece::Literal(&rest[..start]));
                pieces.push(Piece::Link(index));
                rest = tail;
            }
            // Only reachable through entities such as `&#xE000;`.
            None => {
                pieces.push(Piece::Literal(&rest[..start + OPEN.len_utf8()]));
                rest = after;
            }
        }
    }
    pieces.push(Piece::Literal(rest));
    pieces
}

/// Puts the original `[[...]]` source back where a link cannot be rendered.
fn restore<'a>(text: CowStr<'a>, source: &str, links: &Links) -> CowStr<'a> {
    if !text.contains(OPEN) {
        return text;
    }
    let restored: String = pieces(&text, links)
        .into_iter()
        .map(|piece| match piece {
            Piece::Literal(literal) => literal,
            Piece::Link(index) => &source[links[index].0.clone()],
        })
        .collect();
    restored.into()
}

fn expand_events<'a>(
    prepared: &'a str,
    source: &str,
    links: &Links,
    catalog: &Catalog,
) -> Vec<Event<'a>> {
    let mut events = Vec::new();
    let mut link_depth = 0usize;
    let mut in_code_block = false;
    for event in Parser::new_ext(prepared, markdown_options()) {
        let event = match event {
            Event::Text(text) if !in_code_block && text.contains(OPEN) => {
                for piece in pieces(&text, links) {
                    events.push(match piece {
                        Piece::Literal(literal) => Event::Text(literal.to_string().into()),
                        // An anchor cannot nest inside another link or an image.
                        Piece::Link(index) if link_depth > 0 => {
                            Event::Text(label(&links[index].1).into())
                        }
                        Piece::Link(index) => {
                            Event::InlineHtml(anchor(&links[index].1, catalog).into())
                        }
                    });
                }
                continue;
            }
            Event::Text(text) => Event::Text(restore(text, source, links)),
            Event::Code(text) => Event::Code(restore(text, source, links)),
            Event::Html(text) => Event::Html(restore(text, source, links)),
            Event::InlineHtml(text) => Event::InlineHtml(restore(text, source, links)),
            Event::Start(Tag::Link {
                link_type,
                dest_url,
                title,
                id,
            }) => {
                link_depth += 1;
                Event::Start(Tag::Link {
                    link_type,
                    dest_url: restore(dest_url, source, links),
                    title: restore(title, source, links),
                    id,
                })
            }
            Event::Start(Tag::Image {
                link_type,
                dest_url,
                title,
                id,
            }) => {
                link_depth += 1;
                Event::Start(Tag::Image {
                    link_type,
                    dest_url: restore(dest_url, source, links),
                    title: restore(title, source, links),
                    id,
                })
            }
            Event::End(end @ (TagEnd::Link | TagEnd::Image)) => {
                link_depth = link_depth.saturating_sub(1);
                Event::End(end)
            }
            Event::Start(Tag::CodeBlock(kind)) => {
                in_code_block = true;
                let kind = match kind {
                    CodeBlockKind::Fenced(info) => {
                        CodeBlockKind::Fenced(restore(info, source, links))
                    }
                    indented => indented,
                };
                Event::Start(Tag::CodeBlock(kind))
            }
            Event::End(TagEnd::CodeBlock) => {
                in_code_block = false;
                Event::End(TagEnd::CodeBlock)
            }
            other => other,
        };
        events.push(event);
    }
    events
}

/// Visible text: the alias, or the target without `.md` plus its section.
fn label(link: &WikiLinkRef) -> String {
    if let Some(alias) = &link.alias {
        return alias.clone();
    }
    let target = &link.target;
    let bytes = target.as_bytes();
    let has_extension = bytes.len() > 3 && bytes[bytes.len() - 3..].eq_ignore_ascii_case(b".md");
    let name = if has_extension {
        &target[..target.len() - 3]
    } else {
        target
    };
    match &link.section {
        Some(section) => format!("{name} > {section}"),
        None => name.to_string(),
    }
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn anchor(link: &WikiLinkRef, catalog: &Catalog) -> String {
    let (class, target, broken) = match catalog.resolve(&link.target) {
        Some(path) => ("wikilink", path, ""),
        None => (
            "wikilink wikilink-broken",
            link.target.as_str(),
            " data-broken=\"true\"",
        ),
    };
    let section = link
        .section
        .as_ref()
        .map(|section| format!(" data-section=\"{}\"", escape(section)))
        .unwrap_or_default();
    format!(
        "<a href=\"#\" class=\"{class}\" data-target=\"{}\"{section}{broken}>{}</a>",
        escape(target),
        escape(&label(link)),
    )
}

/// Restricts the few attribute values that are allowed beyond the defaults.
fn filter_attribute<'v>(element: &str, attribute: &str, value: &'v str) -> Option<Cow<'v, str>> {
    let allowed = match (element, attribute) {
        ("a", "class") => matches!(value, "wikilink" | "wikilink wikilink-broken"),
        ("code", "class") => value.starts_with("language-"),
        ("input", "type") => value == "checkbox",
        ("th" | "td", "style") => matches!(
            value,
            "text-align: left" | "text-align: center" | "text-align: right"
        ),
        _ => true,
    };
    allowed.then(|| value.into())
}

/// Final allow-list pass over everything, including raw HTML written in the note.
fn sanitize(unsafe_html: &str) -> String {
    ammonia::Builder::default()
        .add_tags(["input"])
        .add_tag_attributes("a", ["class", "data-target", "data-section", "data-broken"])
        .add_tag_attributes("code", ["class"])
        .add_tag_attributes("input", ["type", "checked", "disabled"])
        .add_tag_attributes("th", ["style"])
        .add_tag_attributes("td", ["style"])
        .set_tag_attribute_value("input", "disabled", "")
        .url_schemes(HashSet::from(["http", "https", "mailto"]))
        .attribute_filter(filter_attribute)
        .clean(unsafe_html)
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render(markdown: &str) -> String {
        let paths = vec!["carpeta/nota.md".to_string(), "guia.md".to_string()];
        PureMarkdownRenderer.render_html(markdown, &paths)
    }

    fn assert_contains(html: &str, fragments: &[&str]) {
        for fragment in fragments {
            assert!(html.contains(fragment), "missing {fragment:?} in {html}");
        }
    }

    #[test]
    fn renders_extended_markdown() {
        let html = render(
            "# T1\n###### T6\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n\n- [x] hecho\n- [ ] no\n\n\
             1. uno\n\n~~tachado~~ *énfasis* **fuerte**\n\n> cita\n\n---\n\n```rust\nfn f() {}\n```\n\n\
             [web](https://example.com) [correo](mailto:a@example.com) ![img](foto.png)",
        );
        assert_contains(
            &html,
            &[
                "<h1>T1</h1>",
                "<h6>T6</h6>",
                "<table>",
                "style=\"text-align: left\"",
                "style=\"text-align: right\"",
                "type=\"checkbox\"",
                "checked",
                "disabled",
                "<ol>",
                "<del>tachado</del>",
                "<em>énfasis</em>",
                "<strong>fuerte</strong>",
                "<blockquote>",
                "<hr>",
                "class=\"language-rust\"",
                "href=\"https://example.com\"",
                "href=\"mailto:a@example.com\"",
                "src=\"foto.png\"",
            ],
        );
    }

    #[test]
    fn strips_executable_content() {
        let html = render(
            "<script>alert(1)</script>\n\n<iframe src=x></iframe>\n\n<object></object><embed>\n\n\
             <form><meta><base href=x></form>\n\n<style>p{}</style>\n\n\
             <img src=x onerror=alert(1)> <b onclick=\"alert(1)\" onload=x>b</b>\n\n\
             [js](javascript:alert(1)) [vb](vbscript:x) [data](data:text/html,x) \
             <a href=\"JaVaScRiPt:alert(1)\">j</a>\n\n<div style=\"x\" class=\"wikilink\">d</div>",
        )
        .to_lowercase();
        for banned in [
            "<script",
            "<iframe",
            "<object",
            "<embed",
            "<form",
            "<meta",
            "<base",
            "<style",
            "onerror",
            "onclick",
            "onload",
            "javascript:",
            "vbscript:",
            "data:",
            "style=",
            "class=",
        ] {
            assert!(!html.contains(banned), "{banned} survived in {html}");
        }
    }

    #[test]
    fn renders_valid_and_broken_wikilinks() {
        let html = render("[[carpeta/nota|Ver Resumen]] [[guia#inicio]] [[no-existe|Borrador]]");
        assert_contains(
            &html,
            &[
                "class=\"wikilink\" data-target=\"carpeta/nota.md\"",
                ">Ver Resumen</a>",
                "data-target=\"guia.md\" data-section=\"inicio\"",
                ">guia &gt; inicio</a>",
                "class=\"wikilink wikilink-broken\" data-target=\"no-existe\" data-broken=\"true\"",
                ">Borrador</a>",
            ],
        );
    }

    #[test]
    fn leaves_code_and_malformed_links_as_text() {
        let html = render("`[[guia]]`\n\n```\n[[guia]]\n```\n\n[[]] \\[[guia]]");
        assert!(!html.contains("<a "), "{html}");
        assert_contains(&html, &["<code>[[guia]]</code>", "[[]]"]);
    }

    #[test]
    fn wikilinks_work_in_tables_and_emphasis() {
        let html = render("| x |\n|---|\n| [[guia|G]] |\n\n**[[guia]]**");
        assert_contains(&html, &[">G</a></td>", "<strong><a "]);
    }

    #[test]
    fn wikilink_inside_markdown_link_is_plain_text() {
        let html = render("[ver [[guia]]](https://example.com) ![[[guia]]](x.png)");
        assert!(!html.contains("wikilink"), "{html}");
        assert_contains(&html, &[">ver guia</a>", "alt=\"guia\""]);
    }

    #[test]
    fn wikilink_fields_cannot_inject_markup() {
        let html = render(
            "[[guia|<script>alert(1)</script>]]\n\n[[\"><img src=x onerror=alert(1)>]]\n\n\
             [[guia#\" onclick=\"x]]",
        );
        assert!(!html.contains("<script"), "{html}");
        assert!(!html.contains("<img"), "{html}");
        // The quote stays inside the attribute value instead of opening a new attribute.
        assert_contains(&html, &["data-section=\"&quot; onclick=&quot;x\""]);
    }

    #[test]
    fn placeholder_characters_in_the_note_are_harmless() {
        let html = render("\u{E000}0\u{E001} &#xE000;7&#xE001; &#xE000; [[guia]]");
        assert_eq!(html.matches("<a ").count(), 1, "{html}");
    }

    #[test]
    fn is_deterministic_and_total() {
        let note = "# A\n[[guia]] <b>sin cerrar\n\n```\nabierto";
        assert_eq!(render(note), render(note));
        assert_eq!(render(""), "");
        render("   \n\n  ");
        render(&">".repeat(5_000));
        render(&"[".repeat(5_000));
        render(&"*a **".repeat(2_000));
        render("<div><table><a><p>\0 👩‍💻 \u{202E}");
    }

    #[test]
    #[cfg_attr(debug_assertions, ignore = "timing is only meaningful with --release")]
    fn renders_a_large_note_under_50ms() {
        let mut note = String::new();
        for i in 0..100 {
            note.push_str(&format!("## S{i}\n\n[[guia|enlace {i}]] "));
            note.push_str(&"palabra ".repeat(95));
            note.push_str("\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```rust\nfn f() {}\n```\n\n");
        }
        let start = std::time::Instant::now();
        render(&note);
        let elapsed = start.elapsed();
        assert!(elapsed.as_millis() < 50, "took {elapsed:?}");
    }
}
