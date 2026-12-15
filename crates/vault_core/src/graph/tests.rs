use super::*;

fn owned(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| s.to_string()).collect()
}

fn graph(notes: &[(&str, &[&str])]) -> MemoryLinkGraph {
    let mut graph = MemoryLinkGraph::default();
    let links = notes
        .iter()
        .map(|(path, targets)| (path.to_string(), owned(targets)))
        .collect();
    let paths: Vec<String> = notes.iter().map(|(path, _)| path.to_string()).collect();
    graph.hydrate(links, &paths);
    graph
}

fn sample() -> MemoryLinkGraph {
    graph(&[
        (
            "nota-a.md",
            &["destino", "faltante", "Faltante.md", "nota-a"],
        ),
        ("nota-b.md", &["destino", "destino", "destino"]),
        ("destino.md", &[]),
    ])
}

#[test]
fn reports_backlinks_and_broken_links_without_duplicates() {
    let graph = sample();
    assert_eq!(
        graph.backlinks_for("destino.md"),
        ["nota-a.md", "nota-b.md"]
    );
    assert_eq!(graph.broken_links_for("nota-a.md"), ["faltante"]);
    assert!(graph.backlinks_for("nota-a.md").is_empty());
    assert!(graph.backlinks_for("no-existe.md").is_empty());
}

#[test]
fn editing_removes_old_edges() {
    let mut graph = sample();
    graph.upsert_note("nota-a.md", &[], &[]);
    assert_eq!(graph.backlinks_for("destino.md"), ["nota-b.md"]);
    assert!(graph.broken_links_for("nota-a.md").is_empty());
}

#[test]
fn creating_heals_and_deleting_breaks() {
    let mut graph = sample();
    graph.upsert_note("carpeta/faltante.md", &[], &[]);
    assert!(graph.broken_links_for("nota-a.md").is_empty());
    assert_eq!(graph.backlinks_for("carpeta/faltante.md"), ["nota-a.md"]);

    graph.remove_note("destino.md");
    assert_eq!(graph.broken_links_for("nota-b.md"), ["destino"]);
    assert!(graph.backlinks_for("destino.md").is_empty());
}

#[test]
fn renaming_moves_outgoing_links_and_rebinds_incoming() {
    let mut graph = sample();
    graph.rename_note("nota-a.md", "z/nueva.md");
    assert_eq!(
        graph.backlinks_for("destino.md"),
        ["nota-b.md", "z/nueva.md"]
    );
    graph.rename_note("destino.md", "otro.md");
    assert_eq!(graph.broken_links_for("nota-b.md"), ["destino"]);
    assert!(graph.backlinks_for("otro.md").is_empty());
    graph.rename_note("no-existe.md", "x.md");
    assert!(graph.backlinks_for("x.md").is_empty());
}

#[test]
fn a_closer_match_takes_over_the_backlinks() {
    let mut graph = graph(&[("a.md", &["resumen"]), ("z/resumen.md", &[])]);
    assert_eq!(graph.backlinks_for("z/resumen.md"), ["a.md"]);
    graph.upsert_note("resumen.md", &[], &[]);
    assert_eq!(graph.backlinks_for("resumen.md"), ["a.md"]);
    assert!(graph.backlinks_for("z/resumen.md").is_empty());
}

#[test]
fn incremental_updates_match_a_fresh_hydration() {
    let name = |i: usize| format!("d{}/n{}.md", i % 7, i % 60);
    let targets = |i: usize| vec![format!("n{}", (i * 13) % 80), name(i * 5)];
    let mut live = MemoryLinkGraph::default();
    let mut model: HashMap<String, Vec<String>> = HashMap::new();

    for step in 0..600 {
        let path = name(step * 11);
        match step % 4 {
            0 | 1 => {
                live.upsert_note(&path, &targets(step), &[]);
                model.insert(path, targets(step));
            }
            2 => {
                live.remove_note(&path);
                model.remove(&path);
            }
            _ => {
                let new_path = name(step * 17 + 1);
                if !model.contains_key(&new_path)
                    && let Some(links) = model.remove(&path)
                {
                    live.rename_note(&path, &new_path);
                    model.insert(new_path, links);
                }
            }
        }
    }

    let mut fresh = MemoryLinkGraph::default();
    let paths: Vec<String> = model.keys().cloned().collect();
    fresh.hydrate(model.clone().into_iter().collect(), &paths);
    assert!(!model.is_empty());
    for path in model.keys() {
        assert_eq!(
            live.backlinks_for(path),
            fresh.backlinks_for(path),
            "{path}"
        );
        assert_eq!(
            live.broken_links_for(path),
            fresh.broken_links_for(path),
            "{path}"
        );
    }
}

#[test]
fn handles_cycles_without_infinite_recursion() {
    let graph = graph(&[
        ("a.md", &["b"]),
        ("b.md", &["c"]),
        ("c.md", &["a"]),
    ]);
    assert_eq!(graph.backlinks_for("a.md"), ["c.md"]);
    assert_eq!(graph.backlinks_for("b.md"), ["a.md"]);
    assert_eq!(graph.backlinks_for("c.md"), ["b.md"]);

    let snap = graph.snapshot(&crate::domain::GraphQuery {
        center_path: Some("a.md".into()),
        depth: 5,
        include_tags: false,
    });
    assert_eq!(snap.nodes.len(), 3);
    assert_eq!(snap.edges.len(), 3);
}

#[test]
fn upsert_note_tags_normalizes_preserves_migrates_and_prunes_orphans() {
    let mut graph = graph(&[("nota-a.md", &["destino"]), ("destino.md", &[])]);
    graph.upsert_note_tags(
        "nota-a.md",
        &owned(&["#Rust", " rust ", "", "##Arquitectura"]),
    );

    let snap = graph.snapshot(&crate::domain::GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    let ids: Vec<&str> = snap.nodes.iter().map(|n| n.id.as_str()).collect();
    assert_eq!(
        ids,
        ["destino.md", "nota-a.md", "tag:arquitectura", "tag:rust"]
    );

    // upsert_note preserves tags for nota-a.md
    graph.upsert_note("nota-a.md", &[], &[]);
    let snap_after_upsert = graph.snapshot(&crate::domain::GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    assert!(
        snap_after_upsert
            .nodes
            .iter()
            .any(|n| n.id == "tag:arquitectura")
    );

    // rename_note migrates tags to new_path
    graph.rename_note("nota-a.md", "sub/nota-a.md");
    let snap_after_rename = graph.snapshot(&crate::domain::GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    assert!(snap_after_rename.edges.iter().any(|e| {
        e.source == "sub/nota-a.md"
            && e.target == "tag:rust"
            && e.kind == crate::domain::GraphEdgeKind::Tag
    }));

    // Editing tags prunes orphan tag:arquitectura
    graph.upsert_note_tags("sub/nota-a.md", &owned(&["rust"]));
    let snap_after_edit = graph.snapshot(&crate::domain::GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    assert!(!snap_after_edit.nodes.iter().any(|n| n.id == "tag:arquitectura"));
    assert!(snap_after_edit.nodes.iter().any(|n| n.id == "tag:rust"));

    // remove_note prunes tag:rust when degree reaches 0
    graph.remove_note("sub/nota-a.md");
    let snap_after_remove = graph.snapshot(&crate::domain::GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    assert_eq!(snap_after_remove.nodes.len(), 1);
    assert_eq!(snap_after_remove.nodes[0].id, "destino.md");

    // hydrate clears all previous tags
    graph.upsert_note_tags("destino.md", &owned(&["temp"]));
    graph.hydrate(vec![("nueva.md".into(), vec![])], &["nueva.md".into()]);
    let snap_after_hydrate = graph.snapshot(&crate::domain::GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    assert_eq!(snap_after_hydrate.nodes.len(), 1);
    assert_eq!(snap_after_hydrate.nodes[0].id, "nueva.md");
}

#[test]
fn snapshot_global_and_local_bfs_respects_depth_tags_and_ordering() {
    use crate::domain::{GraphEdgeKind, GraphNodeKind, GraphQuery};

    let mut graph = graph(&[
        ("carpeta/Alfa.md", &["Beta", "Faltante", "Alfa"]),
        ("Beta.md", &["Gamma"]),
        ("Gamma.md", &[]),
    ]);
    graph.upsert_note_tags("carpeta/Alfa.md", &owned(&["rust"]));
    graph.upsert_note_tags("Beta.md", &owned(&["rust", "diseno"]));

    // Global without tags omits tag nodes/edges, broken links, and self-links.
    let no_tags = graph.snapshot(&GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: false,
    });
    assert_eq!(
        no_tags
            .nodes
            .iter()
            .map(|n| (n.id.as_str(), n.label.as_str(), n.degree))
            .collect::<Vec<_>>(),
        vec![
            ("Beta.md", "Beta", 2),
            ("Gamma.md", "Gamma", 1),
            ("carpeta/Alfa.md", "Alfa", 1),
        ]
    );
    assert_eq!(no_tags.edges.len(), 2);

    // Global with tags orders nodes by id and edges by (source, target, kind).
    let with_tags = graph.snapshot(&GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    });
    assert!(
        with_tags
            .nodes
            .iter()
            .any(|n| n.id == "tag:rust" && n.label == "#rust" && n.kind == GraphNodeKind::Tag && n.degree == 2)
    );
    assert_eq!(
        with_tags
            .edges
            .iter()
            .map(|e| (e.source.as_str(), e.target.as_str(), e.kind))
            .collect::<Vec<_>>(),
        vec![
            ("Beta.md", "Gamma.md", GraphEdgeKind::Wikilink),
            ("Beta.md", "tag:diseno", GraphEdgeKind::Tag),
            ("Beta.md", "tag:rust", GraphEdgeKind::Tag),
            ("carpeta/Alfa.md", "Beta.md", GraphEdgeKind::Wikilink),
            ("carpeta/Alfa.md", "tag:rust", GraphEdgeKind::Tag),
        ]
    );

    // Local depth == 0 returns only center node with degree 0.
    let depth0 = graph.snapshot(&GraphQuery {
        center_path: Some("carpeta/Alfa.md".into()),
        depth: 0,
        include_tags: true,
    });
    assert_eq!(depth0.nodes.len(), 1);
    assert_eq!(depth0.nodes[0].id, "carpeta/Alfa.md");
    assert_eq!(depth0.nodes[0].degree, 0);
    assert!(depth0.edges.is_empty());

    // Local depth == 1 reaches Beta.md and tag:rust, not Gamma.md or tag:diseno.
    let depth1 = graph.snapshot(&GraphQuery {
        center_path: Some("carpeta/Alfa.md".into()),
        depth: 1,
        include_tags: true,
    });
    let depth1_ids: Vec<&str> = depth1.nodes.iter().map(|n| n.id.as_str()).collect();
    assert_eq!(depth1_ids, ["Beta.md", "carpeta/Alfa.md", "tag:rust"]);

    // Missing center_path returns empty snapshot.
    let missing = graph.snapshot(&GraphQuery {
        center_path: Some("no-existe.md".into()),
        depth: 2,
        include_tags: true,
    });
    assert!(missing.nodes.is_empty());
    assert!(missing.edges.is_empty());
}

#[test]
fn incremental_unified_graph_matches_fresh_hydration() {
    use crate::domain::GraphQuery;

    let name = |i: usize| format!("d{}/n{}.md", i % 5, i % 40);
    let targets = |i: usize| vec![format!("n{}", (i * 13) % 50), name(i * 3)];
    let tags_for = |i: usize| vec![format!("#tag{}", i % 7), format!("cat{}", i % 4)];

    let mut live = MemoryLinkGraph::default();
    let mut links_model: HashMap<String, Vec<String>> = HashMap::new();
    let mut tags_model: HashMap<String, Vec<String>> = HashMap::new();

    for step in 0..260 {
        let path = name(step * 7);
        match step % 5 {
            0 | 1 => {
                live.upsert_note(&path, &targets(step), &[]);
                links_model.insert(path.clone(), targets(step));
                if step % 2 == 0 {
                    let t = tags_for(step);
                    live.upsert_note_tags(&path, &t);
                    tags_model.insert(path, t);
                }
            }
            2 => {
                let t = tags_for(step + 1);
                live.upsert_note_tags(&path, &t);
                if links_model.contains_key(&path) {
                    tags_model.insert(path, t);
                }
            }
            3 => {
                live.remove_note(&path);
                links_model.remove(&path);
                tags_model.remove(&path);
            }
            _ => {
                let new_path = name(step * 11 + 1);
                if !links_model.contains_key(&new_path)
                    && let Some(links) = links_model.remove(&path)
                {
                    live.rename_note(&path, &new_path);
                    links_model.insert(new_path.clone(), links);
                    if let Some(t) = tags_model.remove(&path) {
                        tags_model.insert(new_path, t);
                    }
                }
            }
        }
    }

    let mut fresh = MemoryLinkGraph::default();
    let paths: Vec<String> = links_model.keys().cloned().collect();
    fresh.hydrate(links_model.into_iter().collect(), &paths);
    for (path, tags) in tags_model {
        fresh.upsert_note_tags(&path, &tags);
    }

    let global_q = GraphQuery {
        center_path: None,
        depth: 2,
        include_tags: true,
    };
    assert_eq!(live.snapshot(&global_q), fresh.snapshot(&global_q));

    if let Some(sample_path) = paths.first() {
        let local_q = GraphQuery {
            center_path: Some(sample_path.clone()),
            depth: 1,
            include_tags: true,
        };
        assert_eq!(live.snapshot(&local_q), fresh.snapshot(&local_q));
    }
}
