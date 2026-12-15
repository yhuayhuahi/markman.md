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

#[test]
fn upsert_note_metadata_lifecycle_is_order_independent() {
    let mut index = MemorySearchIndex::default();
    let mut props = BTreeMap::new();
    props.insert("estado".into(), PropertyValue::String("borrador".into()));

    // Metadata registered before upsert_note is preserved when upsert_note runs.
    index.upsert_note_metadata("a.md", &["#Arquitectura".into()], &props);
    index.upsert_note("a.md", "Nota A", "contenido inicial");
    assert_eq!(paths(&index, "#arquitectura"), ["a.md"]);
    assert_eq!(paths(&index, "estado:borrador"), ["a.md"]);

    // Subsequent upsert_note preserves existing metadata.
    index.upsert_note("a.md", "Nota A", "contenido actualizado");
    assert_eq!(paths(&index, "#arquitectura"), ["a.md"]);

    // rename_note migrates metadata to new_path.
    index.rename_note("a.md", "b.md", "Nota B");
    assert_eq!(paths(&index, "#arquitectura"), ["b.md"]);

    // remove_note deletes metadata.
    index.remove_note("b.md");
    assert!(paths(&index, "#arquitectura").is_empty());

    // hydrate clears metadata.
    index.upsert_note("c.md", "Nota C", "cuerpo");
    index.upsert_note_metadata("c.md", &["temporal".into()], &props);
    index.hydrate(vec![("c.md".into(), "Nota C".into(), "cuerpo".into())]);
    assert!(paths(&index, "#temporal").is_empty());
    assert!(paths(&index, "estado:borrador").is_empty());
}

#[test]
fn structured_filters_and_mixed_queries() {
    let mut index = index(&[
        ("a.md", "Diseño Árbol", "Primer párrafo con contenido útil."),
        ("b.md", "Notas Rust", "Segundo documento sobre grafos."),
    ]);

    let mut props_a = BTreeMap::new();
    props_a.insert("activo".into(), PropertyValue::Bool(true));
    props_a.insert("prioridad".into(), PropertyValue::Number(2.0));
    props_a.insert(
        "proyecto".into(),
        PropertyValue::String("Markman v2 Árbol".into()),
    );
    props_a.insert(
        "temas".into(),
        PropertyValue::List(vec!["Grafo Local".into(), "Rust".into()]),
    );
    index.upsert_note_metadata(
        "a.md",
        &["#Diseño".into(), "árbol".into()],
        &props_a,
    );

    let mut props_b = BTreeMap::new();
    props_b.insert("activo".into(), PropertyValue::Bool(false));
    props_b.insert("prioridad".into(), PropertyValue::Number(1.0));
    index.upsert_note_metadata("b.md", &["rust".into()], &props_b);

    // Tag folding preserves ñ and folds accents.
    assert_eq!(paths(&index, "#diseño"), ["a.md"]);
    assert!(paths(&index, "#diseno").is_empty());
    assert_eq!(paths(&index, "#arbol"), ["a.md"]);

    // Property matching across Bool, Number, String, and List (including quoted spaces).
    assert_eq!(paths(&index, "activo:true"), ["a.md"]);
    assert_eq!(paths(&index, "activo:false"), ["b.md"]);
    assert_eq!(paths(&index, "prioridad:2"), ["a.md"]);
    assert_eq!(paths(&index, "proyecto:\"markman v2\""), ["a.md"]);
    assert_eq!(paths(&index, "temas:\"grafo local\""), ["a.md"]);
    assert_eq!(paths(&index, "temas:rust"), ["a.md"]);

    // Mixed AND query (#tag + prop:valor + free text).
    assert_eq!(paths(&index, "#arbol activo:true contenido"), ["a.md"]);
    assert!(paths(&index, "#arbol activo:false contenido").is_empty());

    // Filter-only query produces deterministic positive score and body-start snippet.
    let filter_hits = index.search("#diseño");
    assert_eq!(filter_hits.len(), 1);
    assert!(filter_hits[0].score > 0.0);
    assert!(filter_hits[0].snippet.starts_with("Primer párrafo"));

    // Tolerant edge cases without panic.
    for edge in ["#", ":", "proyecto:\"sin cerrar", "proyecto:\"\"", "# 🚀"] {
        let _ = index.search(edge);
    }
}

#[test]
fn incremental_metadata_updates_match_fresh_hydration() {
    let mut live = MemorySearchIndex::default();
    let mut notes_model: BTreeMap<String, (String, String)> = BTreeMap::new();
    let mut meta_model: BTreeMap<String, (Vec<String>, BTreeMap<String, PropertyValue>)> =
        BTreeMap::new();

    for step in 0..240usize {
        let path = format!("d{}/n{}.md", step % 5, (step * 7) % 35);
        match step % 5 {
            0 | 1 => {
                let title = format!("Nota Árbol {}", step % 9);
                let body = format!("Cuerpo sobre diseño y grafo paso {step}.");
                live.upsert_note(&path, &title, &body);
                notes_model.insert(path.clone(), (title, body));
                if step % 2 == 0 {
                    let tags = vec![format!("#tag{}", step % 4), "árbol".into()];
                    let mut props = BTreeMap::new();
                    props.insert("activo".into(), PropertyValue::Bool(step % 3 == 0));
                    props.insert(
                        "proyecto".into(),
                        PropertyValue::String(format!("Proyecto {}", step % 5)),
                    );
                    live.upsert_note_metadata(&path, &tags, &props);
                    meta_model.insert(path, (tags, props));
                }
            }
            2 => {
                let tags = vec![format!("tag{}", (step + 1) % 4)];
                let mut props = BTreeMap::new();
                props.insert("prioridad".into(), PropertyValue::Number((step % 5) as f64));
                live.upsert_note_metadata(&path, &tags, &props);
                meta_model.insert(path, (tags, props));
            }
            3 => {
                live.remove_note(&path);
                notes_model.remove(&path);
                meta_model.remove(&path);
            }
            _ => {
                let new_path = format!("d{}/n{}.md", (step + 1) % 5, (step * 11 + 3) % 35);
                if !notes_model.contains_key(&new_path)
                    && let Some((_, body)) = notes_model.remove(&path)
                {
                    let new_title = format!("Renombrada {}", step % 7);
                    live.rename_note(&path, &new_path, &new_title);
                    notes_model.insert(new_path.clone(), (new_title, body));
                    if let Some(meta) = meta_model.remove(&path) {
                        meta_model.insert(new_path, meta);
                    }
                }
            }
        }
    }

    let mut fresh = MemorySearchIndex::default();
    fresh.hydrate(
        notes_model
            .iter()
            .map(|(p, (t, b))| (p.clone(), t.clone(), b.clone()))
            .collect(),
    );
    for (path, (tags, props)) in &meta_model {
        if notes_model.contains_key(path) {
            fresh.upsert_note_metadata(path, tags, props);
        }
    }

    for query in [
        "#arbol",
        "#tag0",
        "activo:true",
        "proyecto:\"proyecto 2\"",
        "#arbol activo:true diseño",
        "prioridad:3",
    ] {
        assert_eq!(live.search(query), fresh.search(query), "{query}");
    }
}
