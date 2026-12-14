//! SC-001 and SC-002 of `004-graph-and-search`; run with `--release`.

use std::time::Instant;

use vault_core::domain::{LinkGraph, SearchIndex};
use vault_core::graph::MemoryLinkGraph;
use vault_core::search::MemorySearchIndex;

#[test]
#[cfg_attr(debug_assertions, ignore = "timing is only meaningful with --release")]
fn a_thousand_notes_stay_interactive() {
    let paths: Vec<String> = (0..1000).map(|i| format!("d{}/n{i}.md", i % 20)).collect();
    let body = "canción árbol palabra texto nota ".repeat(100);
    let links: Vec<(String, Vec<String>)> = paths
        .iter()
        .enumerate()
        .map(|(i, p)| {
            (
                p.clone(),
                (1..=5).map(|k| format!("n{}", (i + k) % 1000)).collect(),
            )
        })
        .collect();
    let notes = paths
        .iter()
        .map(|p| (p.clone(), p.clone(), body.clone()))
        .collect();

    let (mut graph, mut search) = (MemoryLinkGraph::default(), MemorySearchIndex::default());
    let start = Instant::now();
    graph.hydrate(links, &paths);
    search.hydrate(notes);
    let hydration = start.elapsed();

    let start = Instant::now();
    assert_eq!(graph.backlinks_for(&paths[500]).len(), 5);
    assert!(graph.broken_links_for(&paths[500]).is_empty());
    assert_eq!(search.search("n500").len(), 1);
    let query = start.elapsed();

    let start = Instant::now();
    graph.upsert_note(&paths[1], &["n2".into()], &paths);
    search.upsert_note(&paths[1], "t", &body);
    let update = start.elapsed();

    println!("hydration {hydration:?}, queries {query:?}, update {update:?}");
    assert!(hydration.as_millis() < 250, "hydration {hydration:?}");
    assert!(query.as_millis() < 15, "queries {query:?}");
    assert!(update.as_millis() < 5, "update {update:?}");
}
