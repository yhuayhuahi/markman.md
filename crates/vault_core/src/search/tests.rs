use super::*;

fn index(notes: &[(&str, &str, &str)]) -> MemorySearchIndex {
    let mut index = MemorySearchIndex::default();
    index.hydrate(
        notes
            .iter()
            .map(|(p, t, b)| (p.to_string(), t.to_string(), b.to_string()))
            .collect(),
    );
    index
}

fn paths(index: &MemorySearchIndex, query: &str) -> Vec<String> {
    index.search(query).into_iter().map(|h| h.path).collect()
}

#[test]
fn ignores_case_and_accents_and_ranks_titles_first() {
    let index = index(&[
        ("a.md", "Notas Generales", "sobre arboles arboles arboles"),
        ("b.md", "Diseño de Árboles", "nada"),
    ]);
    for query in ["arbol", "ÁRBOL", "árbol"] {
        assert_eq!(paths(&index, query), ["b.md", "a.md"], "{query}");
    }
    assert!(paths(&index, "disenio").is_empty());
    assert_eq!(paths(&index, "diseño arbol"), ["b.md"]);
    assert!(paths(&index, "diseno").is_empty());
}

#[test]
fn requires_every_term_and_ignores_empty_queries() {
    let index = index(&[("a.md", "Uno", "alfa beta"), ("b.md", "Dos", "alfa")]);
    assert_eq!(paths(&index, "alfa beta"), ["a.md"]);
    assert_eq!(paths(&index, "alfa"), ["a.md", "b.md"]);
    for query in ["", "   ", "??", "gamma"] {
        assert!(paths(&index, query).is_empty(), "{query:?}");
    }
}

#[test]
fn snippets_respect_multibyte_boundaries() {
    let body = format!(
        "{}\nCanción final 🚀{}",
        "á🚀 ".repeat(100),
        " ñu".repeat(100)
    );
    let index = index(&[("a.md", "T", &body), ("b.md", "cancion", "corto")]);
    let hits = index.search("cancion");
    assert_eq!(hits[0].snippet, "corto");
    let snippet = &hits[1].snippet;
    assert!(
        snippet.starts_with('…') && snippet.ends_with('…'),
        "{snippet}"
    );
    assert!(snippet.contains("Canción final 🚀"), "{snippet}");
    assert!(snippet.chars().count() <= BEFORE + AFTER + 2);
}

#[test]
fn updates_only_the_affected_note() {
    let mut index = index(&[("a.md", "A", "viejo"), ("b.md", "B", "otro")]);
    index.upsert_note("a.md", "A", "nuevo");
    assert!(paths(&index, "viejo").is_empty());
    assert_eq!(paths(&index, "nuevo"), ["a.md"]);
    index.rename_note("a.md", "c/z.md", "Zeta");
    assert_eq!(paths(&index, "nuevo"), ["c/z.md"]);
    assert_eq!(paths(&index, "zeta"), ["c/z.md"]);
    index.remove_note("c/z.md");
    index.remove_note("no-existe.md");
    index.rename_note("no-existe.md", "x.md", "X");
    assert!(paths(&index, "nuevo").is_empty());
    assert_eq!(index.notes.len(), 1);
}

#[test]
fn incremental_updates_match_a_fresh_hydration() {
    use std::collections::BTreeMap;

    let mut live = MemorySearchIndex::default();
    let mut model: BTreeMap<String, (String, String)> = BTreeMap::new();
    let words = ["árbol", "canción", "diseño", "grafo", "ñandú", "bóveda"];

    for step in 0..400usize {
        let path = format!("d{}/n{}.md", step % 5, (step * 7) % 45);
        match step % 4 {
            0 | 1 => {
                let title = format!("Título {} {}", words[step % words.len()], step % 11);
                let body = format!(
                    "Texto sobre {} y {} en paso {step}.",
                    words[(step + 1) % words.len()],
                    words[(step + 3) % words.len()]
                );
                live.upsert_note(&path, &title, &body);
                model.insert(path, (title, body));
            }
            2 => {
                live.remove_note(&path);
                model.remove(&path);
            }
            _ => {
                let new_path = format!("d{}/n{}.md", (step + 2) % 5, (step * 13 + 1) % 45);
                if !model.contains_key(&new_path)
                    && let Some((_, body)) = model.remove(&path)
                {
                    let new_title = format!("Renombrada {}", words[(step + 2) % words.len()]);
                    live.rename_note(&path, &new_path, &new_title);
                    model.insert(new_path, (new_title, body));
                }
            }
        }
    }

    let mut fresh = MemorySearchIndex::default();
    fresh.hydrate(
        model
            .iter()
            .map(|(p, (t, b))| (p.clone(), t.clone(), b.clone()))
            .collect(),
    );
    assert!(!model.is_empty());

    for query in [
        "arbol",
        "CANCION",
        "diseño grafo",
        "ñandu",
        "renombrada boveda",
        "inexistente",
    ] {
        assert_eq!(live.search(query), fresh.search(query), "{query}");
    }
}
