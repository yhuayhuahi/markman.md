//! `graph/` cannot import `parser/`; both must still resolve links the same way.

use vault_core::domain::{LinkGraph, WikiLinkParser};
use vault_core::graph::MemoryLinkGraph;
use vault_core::parser::PureWikiLinkParser;

#[test]
fn graph_and_parser_agree_on_every_target() {
    let paths: Vec<String> = [
        "resumen.md",
        "a/resumen.md",
        "b/Guía Útil.md",
        "a/guía útil.md",
        "Carpeta/Mi Nota.md",
        "origen.md",
    ]
    .map(String::from)
    .to_vec();
    let targets = [
        "resumen",
        "A/Resumen.md",
        "guía útil",
        "  CARPETA\\mi nota ",
        "mi nota",
        "./resumen",
        "b/resumen",
        "nada",
    ];

    for target in targets {
        let mut graph = MemoryLinkGraph::default();
        graph.hydrate(vec![("origen.md".into(), vec![target.into()])], &paths);
        match PureWikiLinkParser.resolve_wikilink(target, &paths) {
            Some(path) => assert_eq!(graph.backlinks_for(&path), ["origen.md"], "{target}"),
            None => assert_eq!(graph.broken_links_for("origen.md"), [target], "{target}"),
        }
    }
}
