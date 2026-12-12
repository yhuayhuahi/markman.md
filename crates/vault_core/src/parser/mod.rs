//! Pure `[[wikilink]]` extraction and resolution (`003-markdown-and-links`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

mod syntax;

use crate::domain::WikiLinkParser;
pub use syntax::WikiLinkRef;
use syntax::{Catalog, find_wikilinks};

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
}
