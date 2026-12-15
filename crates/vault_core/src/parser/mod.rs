//! Pure `[[wikilink]]` extraction and resolution (`003-markdown-and-links`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

mod frontmatter;
mod syntax;
mod tags;

use crate::domain::{PropertyValue, WikiLinkParser};
use std::collections::BTreeMap;
pub use syntax::WikiLinkRef;
use syntax::{Catalog, find_wikilinks, strip_frontmatter};

#[derive(Debug, Default)]
pub struct PureWikiLinkParser;

impl PureWikiLinkParser {
    /// Like `extract_wikilinks`, keeping each link's section and alias.
    pub fn extract_references(&self, markdown: &str) -> Vec<WikiLinkRef> {
        find_wikilinks(markdown)
            .into_iter()
            .map(|(_, link)| link)
            .collect()
    }
}

impl WikiLinkParser for PureWikiLinkParser {
    /// Targets only, in order of appearance, duplicates included.
    fn extract_wikilinks(&self, markdown: &str) -> Vec<String> {
        self.extract_references(markdown)
            .into_iter()
            .map(|link| link.target)
            .collect()
    }

    fn resolve_wikilink(&self, target: &str, existing_paths: &[String]) -> Option<String> {
        Catalog::new(existing_paths)
            .resolve(target)
            .map(str::to_string)
    }

    fn extract_properties(&self, markdown: &str) -> BTreeMap<String, PropertyValue> {
        let split = strip_frontmatter(markdown);
        match split.frontmatter {
            Some(yaml) => frontmatter::parse_frontmatter(yaml),
            None => BTreeMap::new(),
        }
    }

    fn extract_tags(&self, markdown: &str) -> Vec<String> {
        let properties = self.extract_properties(markdown);
        tags::extract_tags(markdown, &properties)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn targets(markdown: &str) -> Vec<String> {
        PureWikiLinkParser.extract_wikilinks(markdown)
    }

    fn resolve(target: &str, paths: &[&str]) -> Option<String> {
        let paths: Vec<String> = paths.iter().map(|p| p.to_string()).collect();
        PureWikiLinkParser.resolve_wikilink(target, &paths)
    }

    fn reference(target: &str, section: Option<&str>, alias: Option<&str>) -> WikiLinkRef {
        WikiLinkRef {
            target: target.into(),
            section: section.map(Into::into),
            alias: alias.map(Into::into),
        }
    }

    #[test]
    fn extracts_every_supported_form_in_order() {
        let text = "[[nota]] [[proyectos/arquitectura]] [[glosario|Término Clave]]\n\
                    [[guia#instalacion]] [[guia#instalacion|Paso 1]]";
        assert_eq!(
            PureWikiLinkParser.extract_references(text),
            vec![
                reference("nota", None, None),
                reference("proyectos/arquitectura", None, None),
                reference("glosario", None, Some("Término Clave")),
                reference("guia", Some("instalacion"), None),
                reference("guia", Some("instalacion"), Some("Paso 1")),
            ]
        );
    }

    #[test]
    fn ignores_links_inside_code() {
        let text = "`[[a]]` ``x ` [[b]]``\n\n```md\n[[c]]\n```\n\n~~~\n[[d]]\n~~~\n\n    [[e]]\n\n\
                    - item\n\n  ```\n  [[f]]\n  ```\n\n[[real]]\n\n```\n[[unclosed]]";
        assert_eq!(targets(text), vec!["real"]);
    }

    #[test]
    fn ignores_links_inside_raw_html() {
        assert_eq!(
            targets("<!-- [[a]] -->\n\n<div>\n[[b]]\n</div>\n\n[[c]]"),
            vec!["c"]
        );
    }

    #[test]
    fn rejects_malformed_links() {
        for text in [
            "[[]]",
            "[[   ]]",
            "[[sin cerrar",
            "[[#solo-seccion]]",
            "[[|alias]]",
            "[[.md]]",
            "[[salto\nde línea]]",
            "[[a [[b]] c]]",
            "[[a]b]]",
            "\\[[escapado]]",
        ] {
            assert_eq!(targets(text), Vec::<String>::new(), "{text:?}");
        }
    }

    #[test]
    fn recovers_after_unbalanced_brackets() {
        assert_eq!(targets("[[sin cerrar [[ok]]"), vec!["ok"]);
        assert_eq!(targets("[[[triple]]]"), vec!["triple"]);
    }

    #[test]
    fn accepts_escaped_pipe_inside_tables() {
        let text = "| a |\n|---|\n| [[nota\\|alias]] |";
        assert_eq!(
            PureWikiLinkParser.extract_references(text),
            vec![reference("nota", None, Some("alias"))]
        );
    }

    #[test]
    fn handles_many_unclosed_brackets_quickly() {
        assert!(targets(&"[[".repeat(100_000)).is_empty());
        assert_eq!(targets(&"[[a]] ".repeat(5_000)).len(), 5_000);
    }

    #[test]
    fn resolution_ignores_case_spaces_and_extension() {
        let paths = ["Carpeta/Mi Nota.md", "Índice.md"];
        for target in [
            "   Carpeta/Mi Nota.MD ",
            "carpeta/mi nota",
            "carpeta\\mi nota",
        ] {
            assert_eq!(
                resolve(target, &paths).as_deref(),
                Some("Carpeta/Mi Nota.md")
            );
        }
        assert_eq!(resolve("índice", &paths).as_deref(), Some("Índice.md"));
    }

    #[test]
    fn bare_name_prefers_root_then_smallest_path() {
        let nested = ["proyectos/resumen.md", "notas/resumen.md"];
        assert_eq!(
            resolve("resumen", &nested).as_deref(),
            Some("notas/resumen.md")
        );
        let reversed = ["notas/resumen.md", "proyectos/resumen.md"];
        assert_eq!(
            resolve("resumen", &reversed).as_deref(),
            Some("notas/resumen.md")
        );
        let with_root = ["a/resumen.md", "resumen.md"];
        assert_eq!(
            resolve("resumen", &with_root).as_deref(),
            Some("resumen.md")
        );
    }

    #[test]
    fn missing_targets_are_broken() {
        let paths = ["a/b/nota.md"];
        assert_eq!(resolve("otra", &paths), None);
        assert_eq!(resolve("b/nota", &paths), None);
        assert_eq!(resolve("../nota", &paths), None);
        assert_eq!(resolve("", &paths), None);
    }

    #[test]
    fn skips_closed_yaml_frontmatter_when_extracting_wikilinks() {
        let closed = "---\nrelated: \"[[en-frontmatter]]\"\n---\nTexto con [[en-cuerpo]].\n";
        assert_eq!(targets(closed), vec!["en-cuerpo"]);

        let unclosed = "---\nrelated: [[sin-cierre]]\nTexto [[normal]].\n";
        assert_eq!(targets(unclosed), vec!["sin-cierre", "normal"]);
    }

    #[test]
    fn extracts_yaml_properties_with_coercion_and_error_tolerance() {
        let md = "\
---
title: \"Markman v2\"
draft: false
version: 2.5
empty_val: null
tilde_val: ~
mixed_list: [\"uno\", 42, true, null]
block_list:
  - alpha
  - 99
meta:
  author: Ana
  year: 2026
---
Cuerpo";
        let props = PureWikiLinkParser.extract_properties(md);
        assert_eq!(
            props.get("title"),
            Some(&PropertyValue::String("Markman v2".to_string()))
        );
        assert_eq!(props.get("draft"), Some(&PropertyValue::Bool(false)));
        assert_eq!(props.get("version"), Some(&PropertyValue::Number(2.5)));
        assert!(!props.contains_key("empty_val"));
        assert!(!props.contains_key("tilde_val"));
        assert_eq!(
            props.get("mixed_list"),
            Some(&PropertyValue::List(vec![
                "uno".to_string(),
                "42".to_string(),
                "true".to_string()
            ]))
        );
        assert_eq!(
            props.get("block_list"),
            Some(&PropertyValue::List(vec![
                "alpha".to_string(),
                "99".to_string()
            ]))
        );
        assert_eq!(
            props.get("meta"),
            Some(&PropertyValue::String("{author: Ana, year: 2026}".to_string()))
        );

        // Invalid YAML -> empty map
        let invalid = "---\n: sin_clave\n  mal_indentado\n---\nCuerpo";
        assert!(PureWikiLinkParser.extract_properties(invalid).is_empty());

        // Unclosed YAML -> empty map
        let unclosed = "---\ntitle: Sin cierre\nCuerpo";
        assert!(PureWikiLinkParser.extract_properties(unclosed).is_empty());

        // Closing with `...` is valid
        let dots = "---\nstatus: ok\n...\nCuerpo";
        assert_eq!(
            PureWikiLinkParser.extract_properties(dots).get("status"),
            Some(&PropertyValue::String("ok".to_string()))
        );
    }

    #[test]
    fn extracts_deduplicated_sorted_tags_excluding_code_urls_and_numbers() {
        let md = "\
---
tags: [\"Rust\", \"#UI/Tema\", 2026]
tag: \"notas, Árbol\"
---
Texto con #Rust #proyecto/v2 #123 #99-01 y palabra#no_tag.
También `#en_codigo` y `https://ejemplo.com/ruta#ancla` y [link](https://a.com/#frag).
```rust
let x = \"#en_bloque\";
```
Final con #añejo y #a_b.
";
        let tags = PureWikiLinkParser.extract_tags(md);
        assert_eq!(
            tags,
            vec![
                "a_b",
                "añejo",
                "notas",
                "proyecto/v2",
                "rust",
                "ui/tema",
                "árbol",
            ]
        );
    }
}
