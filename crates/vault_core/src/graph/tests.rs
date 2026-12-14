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
