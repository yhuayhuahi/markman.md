//! Pure Markdown-to-sanitized-HTML rendering (`003-markdown-and-links`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.
//! HTML contract: `specs/003-markdown-and-links/contracts/html-output.md`.

mod extensions;
mod highlight;
mod syntax;

use crate::domain::MarkdownRenderer;
use extensions::{MathSpan, find_math_spans, render_math_html, transform_callouts};
use highlight::render_code_block;
use pulldown_cmark::{CodeBlockKind, CowStr, Event, Parser, Tag, TagEnd, html};
use std::borrow::Cow;
use std::collections::HashSet;
use std::ops::Range;
use syntax::{
    Catalog, WikiLinkRef, excluded_ranges, find_wikilinks, markdown_options, strip_frontmatter,
};

/// Delimiters of placeholders that stand for wikilinks and math spans while Markdown is parsed.
const OPEN: char = '\u{E000}';
const CLOSE: char = '\u{E001}';
const MATH_OPEN: char = '\u{E002}';
const MATH_CLOSE: char = '\u{E003}';

type Links = [(Range<usize>, WikiLinkRef)];

#[derive(Debug, Default)]
pub struct PureMarkdownRenderer;

impl MarkdownRenderer for PureMarkdownRenderer {
    fn render_html(&self, markdown: &str, existing_paths: &[String]) -> String {
        if markdown.is_empty() {
            return String::new();
        }
        let source_full = markdown.replace([OPEN, CLOSE, MATH_OPEN, MATH_CLOSE], "\u{FFFD}");
        let split = strip_frontmatter(&source_full);
        let body = split.body;
        let links: Vec<(Range<usize>, WikiLinkRef)> = find_wikilinks(&source_full)
            .into_iter()
            .filter_map(|(r, link)| {
                (r.start >= split.body_offset)
                    .then(|| (r.start - split.body_offset..r.end - split.body_offset, link))
            })
            .collect();
        let excluded = excluded_ranges(body);
        let math_spans = find_math_spans(body, &excluded);
        let prepared = insert_placeholders(body, &links, &math_spans);
        let catalog = Catalog::new(existing_paths);
        let events = expand_events(&prepared, body, &links, &math_spans, &catalog);
        let events = transform_callouts(events);
        let mut unsafe_html = String::new();
        html::push_html(&mut unsafe_html, events.into_iter());
        sanitize(&unsafe_html)
    }
}

fn insert_placeholders(body: &str, links: &Links, math_spans: &[MathSpan]) -> String {
    #[derive(Clone, Copy)]
    enum Replacement {
        Link(usize),
        Math(usize),
    }

    let mut replacements: Vec<(Range<usize>, Replacement)> = Vec::with_capacity(links.len() + math_spans.len());
    for (i, span) in math_spans.iter().enumerate() {
        replacements.push((span.range.clone(), Replacement::Math(i)));
    }
    for (i, (range, _)) in links.iter().enumerate() {
        let inside_math = math_spans
            .iter()
            .any(|m| range.start >= m.range.start && range.end <= m.range.end);
        if !inside_math {
            replacements.push((range.clone(), Replacement::Link(i)));
        }
    }
    replacements.sort_by_key(|(r, _)| r.start);

    let mut prepared = String::with_capacity(body.len());
    let mut last = 0;
    for (range, kind) in replacements {
        if range.start < last {
            continue;
        }
        prepared.push_str(&body[last..range.start]);
        match kind {
            Replacement::Link(index) => prepared.push_str(&format!("{OPEN}{index}{CLOSE}")),
            Replacement::Math(index) => prepared.push_str(&format!("{MATH_OPEN}{index}{MATH_CLOSE}")),
        }
        last = range.end;
    }
    prepared.push_str(&body[last..]);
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

fn expand_inline_text<'a>(
    text: &str,
    links: &Links,
    math_spans: &[MathSpan],
    link_depth: usize,
    catalog: &Catalog,
    out: &mut Vec<Event<'a>>,
) {
    let mut rest = text;
    while !rest.is_empty() {
        let next_link = rest.find(OPEN);
        let next_math = rest.find(MATH_OPEN);
        match (next_link, next_math) {
            (Some(l), Some(m)) if l <= m => {
                if l > 0 {
                    out.push(Event::Text(rest[..l].to_string().into()));
                }
                let after = &rest[l + OPEN.len_utf8()..];
                if let Some((num, tail)) = after.split_once(CLOSE)
                    && let Ok(index) = num.parse::<usize>()
                    && index < links.len()
                {
                    if link_depth > 0 {
                        out.push(Event::Text(label(&links[index].1).into()));
                    } else {
                        out.push(Event::InlineHtml(anchor(&links[index].1, catalog).into()));
                    }
                    rest = tail;
                } else {
                    out.push(Event::Text(rest[l..l + OPEN.len_utf8()].to_string().into()));
                    rest = after;
                }
            }
            (_, Some(m)) => {
                if m > 0 {
                    out.push(Event::Text(rest[..m].to_string().into()));
                }
                let after = &rest[m + MATH_OPEN.len_utf8()..];
                if let Some((num, tail)) = after.split_once(MATH_CLOSE)
                    && let Ok(index) = num.parse::<usize>()
                    && index < math_spans.len()
                {
                    let html = render_math_html(&math_spans[index]);
                    out.push(Event::InlineHtml(html.into()));
                    rest = tail;
                } else {
                    out.push(Event::Text(rest[m..m + MATH_OPEN.len_utf8()].to_string().into()));
                    rest = after;
                }
            }
            (Some(l), None) => {
                if l > 0 {
                    out.push(Event::Text(rest[..l].to_string().into()));
                }
                let after = &rest[l + OPEN.len_utf8()..];
                if let Some((num, tail)) = after.split_once(CLOSE)
                    && let Ok(index) = num.parse::<usize>()
                    && index < links.len()
                {
                    if link_depth > 0 {
                        out.push(Event::Text(label(&links[index].1).into()));
                    } else {
                        out.push(Event::InlineHtml(anchor(&links[index].1, catalog).into()));
                    }
                    rest = tail;
                } else {
                    out.push(Event::Text(rest[l..l + OPEN.len_utf8()].to_string().into()));
                    rest = after;
                }
            }
            (None, None) => {
                out.push(Event::Text(rest.to_string().into()));
                break;
            }
        }
    }
}

fn expand_events<'a>(
    prepared: &'a str,
    source: &str,
    links: &Links,
    math_spans: &[MathSpan],
    catalog: &Catalog,
) -> Vec<Event<'a>> {
    let mut events = Vec::new();
    let mut link_depth = 0usize;
    let mut code_block_info: Option<String> = None;
    let mut code_block_buf = String::new();

    for event in Parser::new_ext(prepared, markdown_options()) {
        if let Some(info) = code_block_info.as_ref() {
            match event {
                Event::Text(text) => {
                    code_block_buf.push_str(&restore(text, source, links));
                }
                Event::End(TagEnd::CodeBlock) => {
                    let rendered = render_code_block(info, &code_block_buf);
                    events.push(Event::Html(rendered.into()));
                    code_block_info = None;
                    code_block_buf.clear();
                }
                _ => {}
            }
            continue;
        }

        let event = match event {
            Event::Text(text) if text.contains(OPEN) || text.contains(MATH_OPEN) => {
                expand_inline_text(&text, links, math_spans, link_depth, catalog, &mut events);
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
                let info = match kind {
                    CodeBlockKind::Fenced(info) => restore(info, source, links).into_string(),
                    CodeBlockKind::Indented => String::new(),
                };
                code_block_info = Some(info);
                code_block_buf.clear();
                continue;
            }
            other => other,
        };
        events.push(event);
    }
    if let Some(info) = code_block_info {
        let rendered = render_code_block(&info, &code_block_buf);
        events.push(Event::Html(rendered.into()));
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

fn is_allowed_span_class(value: &str) -> bool {
    !value.is_empty()
        && value.split_whitespace().all(|token| {
            token.starts_with("tok-") || matches!(token, "mm-math" | "mm-math-inline")
        })
}

fn is_allowed_div_class(value: &str) -> bool {
    !value.is_empty()
        && value.split_whitespace().all(|token| {
            matches!(
                token,
                "mm-math"
                    | "mm-math-block"
                    | "mm-callout"
                    | "mm-callout-title"
                    | "mm-callout-body"
                    | "mm-callout-note"
                    | "mm-callout-tip"
                    | "mm-callout-important"
                    | "mm-callout-warning"
                    | "mm-callout-caution"
            )
        })
}

/// Restricts the few attribute values that are allowed beyond the defaults.
fn filter_attribute<'v>(element: &str, attribute: &str, value: &'v str) -> Option<Cow<'v, str>> {
    let allowed = match (element, attribute) {
        ("a", "class") => matches!(value, "wikilink" | "wikilink wikilink-broken"),
        ("code", "class") => value.starts_with("language-"),
        ("span", "class") => is_allowed_span_class(value),
        ("div", "class") => is_allowed_div_class(value),
        ("span", "data-math") => value == "inline",
        ("div", "data-math") => value == "block",
        ("div", "data-callout") => {
            matches!(value, "note" | "tip" | "important" | "warning" | "caution")
        }
        ("pre" | "code", "data-diagram") => value == "mermaid",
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
        .add_tags([
            "input", "details", "summary", "kbd", "mark", "sub", "sup", "br", "div", "span",
        ])
        .add_tag_attributes("a", ["class", "data-target", "data-section", "data-broken"])
        .add_tag_attributes("pre", ["data-lang", "data-diagram"])
        .add_tag_attributes("code", ["class", "data-lang", "data-diagram"])
        .add_tag_attributes("span", ["class", "data-math"])
        .add_tag_attributes("div", ["class", "data-math", "data-callout"])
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
    fn omits_closed_frontmatter_and_preserves_unclosed() {
        let closed = "---\ntitle: Nota\ntags: [rust]\n---\n\n# Título\n";
        let html_closed = render(closed);
        assert!(!html_closed.contains("title: Nota"), "{html_closed}");
        assert_contains(&html_closed, &["<h1>Título</h1>"]);

        let unclosed = "---\ntitle: Sin cierre\n# Título\n";
        let html_unclosed = render(unclosed);
        assert_contains(&html_unclosed, &["<hr>", "title: Sin cierre"]);
    }

    #[test]
    fn highlights_fenced_code_blocks_and_preserves_mermaid() {
        let md = "```rust\nfn main() {\n    let x = 42;\n}\n```\n\n~~~python\n# c\ndef hi():\n    return \"ok\"\n~~~\n\n```mermaid\ngraph TD\n  A --> B\n```\n\n```desconocido\n<script>raw</script>\n```\n";
        let html = render(md);
        assert_contains(
            &html,
            &[
                "data-lang=\"rust\"",
                "class=\"language-rust\"",
                "<span class=\"tok-keyword\">fn</span>",
                "<span class=\"tok-fn\">main</span>",
                "<span class=\"tok-number\">42</span>",
                "data-lang=\"python\"",
                "<span class=\"tok-comment\"># c</span>",
                "<span class=\"tok-string\">\"ok\"</span>",
                "data-lang=\"mermaid\" data-diagram=\"mermaid\"",
                "A --&gt; B",
                "data-lang=\"desconocido\"",
                "&lt;script&gt;raw&lt;/script&gt;",
            ],
        );
        assert!(!html.contains("<script>"), "{html}");
    }

    #[test]
    fn renders_math_spans_and_avoids_currency_false_positives() {
        let md = "Precio $10 y $20.\n\nFórmula $E = mc^2$ y con guiones $a_b * c$.\n\n$$\n\\sum_{i=1}^n i\n$$\n\n`$no_math$`";
        let html = render(md);
        assert_contains(
            &html,
            &[
                "Precio $10 y $20.",
                "<span class=\"mm-math mm-math-inline\" data-math=\"inline\">E = mc^2</span>",
                "<span class=\"mm-math mm-math-inline\" data-math=\"inline\">a_b * c</span>",
                "<div class=\"mm-math mm-math-block\" data-math=\"block\">\\sum_{i=1}^n i</div>",
                "<code>$no_math$</code>",
            ],
        );
        assert!(!html.contains("<em>"), "{html}");
    }

    #[test]
    fn renders_all_callouts_and_degrades_unknown_markers() {
        let md = "\
> [!note]
> Nota por defecto.

> [!WARNING] Cuidado
> Cuerpo con **negrita** y [[guia]].

> [!TiP] Consejo
> Hazlo simple.

> [!IMPORTANT] Clave
> Detalle.

> [!caution] Peligro
> Revisa antes.

> [!CUSTOM] Desconocido
> Debe ser blockquote normal.";
        let html = render(md);
        assert_contains(
            &html,
            &[
                "class=\"mm-callout mm-callout-note\" data-callout=\"note\"",
                "<div class=\"mm-callout-title\">Note</div>",
                "class=\"mm-callout mm-callout-warning\" data-callout=\"warning\"",
                "<div class=\"mm-callout-title\">Cuidado</div>",
                "<strong>negrita</strong>",
                "data-target=\"guia.md\"",
                "class=\"mm-callout mm-callout-tip\" data-callout=\"tip\"",
                "class=\"mm-callout mm-callout-important\" data-callout=\"important\"",
                "class=\"mm-callout mm-callout-caution\" data-callout=\"caution\"",
                "<blockquote>\n<p>[!CUSTOM] Desconocido",
            ],
        );
    }

    #[test]
    fn allows_safe_html_tags_and_blocks_v2_xss_vectors() {
        let md = "<details><summary>Ver</summary><kbd>Ctrl</kbd> <mark>resaltado</mark> H<sub>2</sub>O x<sup>2</sup><br></details>\n\n<span class=\"tok-keyword\" onclick=\"alert(1)\">x</span>\n\n<div class=\"mm-callout mm-callout-note\" data-callout=\"note\" onmouseover=\"evil()\"><script>alert(1)</script>ok</div>";
        let html = render(md);
        assert_contains(
            &html,
            &[
                "<details><summary>Ver</summary><kbd>Ctrl</kbd> <mark>resaltado</mark> H<sub>2</sub>O x<sup>2</sup><br></details>",
                "<span class=\"tok-keyword\">x</span>",
                "<div class=\"mm-callout mm-callout-note\" data-callout=\"note\">ok</div>",
            ],
        );
        assert!(!html.contains("onclick"), "{html}");
        assert!(!html.contains("onmouseover"), "{html}");
        assert!(!html.contains("<script"), "{html}");
    }

    #[test]
    #[cfg_attr(debug_assertions, ignore = "timing is only meaningful with --release")]
    fn renders_a_large_note_under_50ms() {
        let mut note = String::from("---\ntitle: Benchmark\ntags: [rust, perf]\n---\n\n");
        for i in 0..100 {
            note.push_str(&format!("## S{i}\n\n[[guia|enlace {i}]] $E = mc^2$ "));
            note.push_str(&"palabra ".repeat(93));
            note.push_str("\n\n> [!NOTE] Nota\n> Detalle.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```rust\nfn f() { let x = 1; }\n```\n\n```mermaid\ngraph TD\n  A --> B\n```\n\n");
        }
        let start = std::time::Instant::now();
        render(&note);
        let elapsed = start.elapsed();
        assert!(elapsed.as_millis() < 50, "took {elapsed:?}");
    }
}
