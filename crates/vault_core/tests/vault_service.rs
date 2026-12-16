use std::fs;

use tempfile::tempdir;
use vault_core::domain::VaultError;
use vault_core::service::VaultService;

#[test]
fn vault_lifecycle_updates_disk_and_indexes() {
    let vault = tempdir().unwrap();
    let root = vault.path();
    fs::write(root.join("source.md"), "# Source\n\n[[target]]").unwrap();
    let mut service = VaultService::new();

    assert!(matches!(
        service.search_notes("source"),
        Err(VaultError::VaultNotOpen(_))
    ));
    let tree = service.open_vault(root.to_str().unwrap()).unwrap();
    assert_eq!(tree.children[0].path, "source.md");
    assert_eq!(
        service.read_note("source.md").unwrap().broken_links,
        ["target"]
    );

    let created = service.create_note("target.md", "# Target").unwrap();
    assert_eq!(created.backlinks, ["source.md"]);
    assert!(service.read_note("source.md").unwrap().broken_links.is_empty());
    assert!(service.preview_markdown("[[target]]").contains("target.md"));
    assert!(service.search_notes("temporaryword").unwrap().is_empty());
    service.preview_markdown("temporaryword");
    assert!(service.search_notes("temporaryword").unwrap().is_empty());

    service.save_note("target.md", "# Target\n\nneedle", &created.revision).unwrap();
    assert_eq!(fs::read_to_string(root.join("target.md")).unwrap(), "# Target\n\nneedle");
    assert_eq!(service.search_notes("needle").unwrap()[0].path, "target.md");

    let renamed = service.rename_note("target.md", "folder/renamed.md").unwrap();
    assert_eq!(renamed.path, "folder/renamed.md");
    assert!(!root.join("target.md").exists());
    assert_eq!(service.search_notes("needle").unwrap()[0].path, renamed.path);

    service.delete_note(&renamed.path).unwrap();
    assert!(!root.join(&renamed.path).exists());
    assert!(service.search_notes("needle").unwrap().is_empty());
    assert_eq!(
        service.read_note("source.md").unwrap().broken_links,
        ["target"]
    );
}

#[test]
fn failed_open_keeps_previous_vault() {
    let vault = tempdir().unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    service.create_note("kept.md", "retained").unwrap();

    let missing = vault.path().join("missing");
    assert!(service.open_vault(missing.to_str().unwrap()).is_err());
    assert_eq!(service.read_note("kept.md").unwrap().content, "retained");
    assert_eq!(service.search_notes("retained").unwrap()[0].path, "kept.md");
}

#[test]
fn save_rejects_a_stale_revision_before_watcher_delivery() {
    let vault = tempdir().unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    let original = service.create_note("note.md", "original").unwrap();
    let path = vault.path().join("note.md");
    fs::write(&path, "external").unwrap();

    assert!(matches!(
        service.save_note("note.md", "draft", &original.revision),
        Err(VaultError::Conflict(_))
    ));
    assert_eq!(fs::read_to_string(&path).unwrap(), "external");
    let current = service.read_note("note.md").unwrap();
    let saved = service.save_note("note.md", "draft", &current.revision).unwrap();
    assert_ne!(saved.revision, current.revision);
    assert_eq!(fs::read_to_string(path).unwrap(), "draft");
}

#[test]
fn watcher_updates_search_and_rejects_an_event_from_a_previous_session() {
    use std::time::{Duration, Instant};
    use vault_core::domain::ExternalChangeEvent;

    let vault = tempdir().unwrap();
    let path = vault.path().join("source.md");
    fs::write(&path, "# Source").unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    let (generation, events) = service.take_watch_events().unwrap();

    fs::write(path, "# Source\n\nchangedoutside").unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    let event = loop {
        let event = events.recv_timeout(deadline.saturating_duration_since(Instant::now())).unwrap();
        if event == (ExternalChangeEvent::Modified { path: "source.md".into() }) {
            break event;
        }
    };
    assert!(service.reconcile_external_change(generation, &event).unwrap());
    assert_eq!(service.search_notes("changedoutside").unwrap()[0].path, "source.md");

    // Reopening the same path is also a new session.
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    assert!(!service.reconcile_external_change(generation, &event).unwrap());
}

#[test]
fn incremental_indexes_match_disk_rebuild_after_200_mixed_mutations() {
    let vault = tempdir().unwrap();
    let root = vault.path().to_str().unwrap();
    fs::write(
        vault.path().join("source.md"),
        "# Source\n\n[[target]] [[moved]] [[missing]]\n\nfrase permanente",
    )
    .unwrap();
    fs::write(vault.path().join("stable.md"), "# Stable\n\n[[source]]").unwrap();

    let mut live = VaultService::new();
    live.open_vault(root).unwrap();
    for round in 0..50 {
        for step in 0..4 {
            match step {
                0 => {
                    let created = live.create_note("target.md", "# Target\n\ntexto inicial").unwrap();
                    assert_eq!(created.backlinks, ["source.md"]);
                }
                1 => {
                    let current = live.read_note("target.md").unwrap();
                    live.save_note(
                        "target.md",
                        &format!("# Revisado {round}\n\nCafé distintivo [[stable]]"),
                        &current.revision,
                    )
                    .unwrap();
                }
                2 => {
                    live.rename_note("target.md", "moved.md").unwrap();
                }
                3 => {
                    live.delete_note("moved.md").unwrap();
                }
                _ => unreachable!(),
            }

            let mut rebuilt = VaultService::new();
            rebuilt.open_vault(root).unwrap();
            let mutation = round * 4 + step + 1;
            for path in ["source.md", "stable.md", "target.md", "moved.md"] {
                assert_eq!(live.read_note(path), rebuilt.read_note(path), "mutation {mutation}: {path}");
            }
            for query in ["SOURCE", "frase permanente", "texto inicial", "cafe distintivo", "revisado", "missing"] {
                assert_eq!(
                    live.search_notes(query).unwrap(),
                    rebuilt.search_notes(query).unwrap(),
                    "mutation {mutation}: {query}",
                );
            }
        }
    }
}

#[test]
fn a_failed_reconciliation_can_recover_the_same_event() {
    use vault_core::domain::ExternalChangeEvent;

    let vault = tempdir().unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    let (generation, _events) = service.take_watch_events().unwrap();
    service.create_note("source.md", "previousword [[target]]").unwrap();
    let path = vault.path().join("target.md");
    let event = ExternalChangeEvent::Created { path: "target.md".into() };
    fs::write(&path, [0xff]).unwrap();

    assert!(matches!(
        service.reconcile_external_change(generation, &event),
        Err(VaultError::IoError(_))
    ));
    assert_eq!(service.read_note("source.md").unwrap().broken_links, ["target"]);
    assert!(service.search_notes("recoveredword").unwrap().is_empty());

    fs::write(&path, "# Target\n\nrecoveredword").unwrap();
    assert!(service.reconcile_external_change(generation, &event).unwrap());
    assert_eq!(service.search_notes("recoveredword").unwrap()[0].path, "target.md");
    assert_eq!(service.read_note("target.md").unwrap().backlinks, ["source.md"]);
    assert!(service.read_note("source.md").unwrap().broken_links.is_empty());
}

#[test]
fn recover_from_disk_rebuilds_indexes_and_ignores_stale_sessions() {
    let vault_a = tempdir().unwrap();
    let vault_b = tempdir().unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault_a.path().to_str().unwrap()).unwrap();
    let (gen_a, _) = service.take_watch_events().unwrap();
    service.create_note("alpha.md", "# Alpha\n\n[[beta]]").unwrap();

    fs::write(vault_a.path().join("beta.md"), "# Beta\n\ndiskrecovered").unwrap();
    assert!(service.recover_from_disk(gen_a).unwrap());
    assert_eq!(service.search_notes("diskrecovered").unwrap()[0].path, "beta.md");
    assert_eq!(service.read_note("beta.md").unwrap().backlinks, ["alpha.md"]);
    assert!(service.read_note("alpha.md").unwrap().broken_links.is_empty());

    service.open_vault(vault_b.path().to_str().unwrap()).unwrap();
    assert!(!service.recover_from_disk(gen_a).unwrap());
}

#[test]
fn barrier_coordinated_rapid_saves_and_vault_switch_isolate_sessions() {
    use std::sync::{Arc, Barrier, Mutex};
    use std::thread;

    let vault_a = tempdir().unwrap();
    let vault_b = tempdir().unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault_a.path().to_str().unwrap()).unwrap();
    let (gen_a, _) = service.take_watch_events().unwrap();
    let initial = service.create_note("note.md", "v0").unwrap();
    service.create_note("other.md", "vault-a-only").unwrap();

    let shared = Arc::new(Mutex::new(service));
    let barrier = Arc::new(Barrier::new(3));

    let s1 = Arc::clone(&shared);
    let b1 = Arc::clone(&barrier);
    let rev1 = initial.revision.clone();
    let t1 = thread::spawn(move || {
        b1.wait();
        s1.lock().unwrap().save_note("note.md", "v1-from-t1", &rev1)
    });

    let s2 = Arc::clone(&shared);
    let b2 = Arc::clone(&barrier);
    let rev2 = initial.revision;
    let t2 = thread::spawn(move || {
        b2.wait();
        s2.lock().unwrap().save_note("note.md", "v1-from-t2", &rev2)
    });

    barrier.wait();
    let r1 = t1.join().unwrap();
    let r2 = t2.join().unwrap();
    assert_eq!(
        [r1.is_ok(), r2.is_ok()].into_iter().filter(|ok| *ok).count(),
        1,
        "exactly one concurrent save with the same base revision must win"
    );
    assert!(matches!(
        if r1.is_err() { r1 } else { r2 },
        Err(VaultError::Conflict(_))
    ));

    // Barrier-coordinated vault switch while an older session tries to reconcile.
    let switch_barrier = Arc::new(Barrier::new(2));
    let s3 = Arc::clone(&shared);
    let sb = Arc::clone(&switch_barrier);
    let path_b = vault_b.path().to_str().unwrap().to_owned();
    let switcher = thread::spawn(move || {
        sb.wait();
        s3.lock().unwrap().open_vault(&path_b)
    });

    switch_barrier.wait();
    let _ = switcher.join().unwrap().unwrap();
    let stale_event = vault_core::domain::ExternalChangeEvent::Created {
        path: "stale.md".into(),
    };
    let mut guard = shared.lock().unwrap();
    assert!(!guard.reconcile_external_change(gen_a, &stale_event).unwrap());
    assert!(guard.search_notes("vault-a-only").unwrap().is_empty());
}

#[test]
fn us1_covers_all_12_use_cases_with_v2_metadata_and_graph() {
    use vault_core::domain::{GraphEdgeKind, GraphNodeKind, GraphQuery, PropertyValue};

    let vault = tempdir().unwrap();
    let root = vault.path();
    fs::create_dir_all(root.join(".markman/themes")).unwrap();
    fs::write(root.join(".markman/ignored.md"), "# Internal\n\n#secret-internal").unwrap();
    fs::write(
        root.join(".markman/themes/nord-custom.json"),
        r##"{"id":"nord-custom","name":"Nord Custom","mode":"dark","tokens":{"--mm-bg-base":"#2e3440"}}"##,
    )
    .unwrap();
    fs::write(
        root.join("alpha.md"),
        "---\nstatus: draft\npriority: 2\npublished: false\ntags: [\"#Rust\", \"qa\"]\n---\n# Alpha Title\n\nSee [[beta]] and #inline-tag.\n\n```rust\nlet x = 1;\n```\n\n~~~\nplain tilde\n~~~\n\n> [!NOTE] Callout\n> Body\n\nInline math $x^2 + y^2$.\n",
    )
    .unwrap();

    let mut service = VaultService::new();
    // 1. abrir_boveda excludes .markman/
    let tree = service.open_vault(root.to_str().unwrap()).unwrap();
    assert_eq!(tree.children.len(), 1);
    assert_eq!(tree.children[0].path, "alpha.md");

    // 2. leer_nota returns v2 properties, tags, sanitized HTML, and title skipping frontmatter
    let alpha = service.read_note("alpha.md").unwrap();
    assert_eq!(alpha.title, "Alpha Title");
    assert_eq!(alpha.properties.get("status"), Some(&PropertyValue::String("draft".into())));
    assert_eq!(alpha.properties.get("priority"), Some(&PropertyValue::Number(2.0)));
    assert_eq!(alpha.properties.get("published"), Some(&PropertyValue::Bool(false)));
    assert_eq!(alpha.tags, vec!["inline-tag", "qa", "rust"]);
    assert_eq!(alpha.broken_links, vec!["beta"]);
    assert!(alpha.html.contains("language-rust"));
    assert!(alpha.html.contains("plain tilde"));
    assert!(alpha.html.contains("callout"));
    assert!(alpha.html.contains("x^2 + y^2"));

    // 7. previsualizar_md is pure and sanitizes XSS without side effects
    let preview = service.preview_markdown("<script>alert(1)</script>\n\n# PreviewOnly");
    assert!(!preview.contains("<script>"));
    assert!(service.search_notes("PreviewOnly").unwrap().is_empty());

    // 8. buscar_notas with #tag and prop:valor
    assert_eq!(service.search_notes("#rust").unwrap()[0].path, "alpha.md");
    assert_eq!(service.search_notes("status:draft").unwrap()[0].path, "alpha.md");
    assert!(service.search_notes("#secret-internal").unwrap().is_empty());

    // 4. crear_nota heals broken link from alpha.md
    let beta = service
        .create_note("beta.md", "---\nstatus: active\n---\n# Beta\n\nBack to [[alpha]] #rust")
        .unwrap();
    assert_eq!(beta.backlinks, vec!["alpha.md"]);
    assert!(service.read_note("alpha.md").unwrap().broken_links.is_empty());

    // 3. guardar_nota updates metadata & search
    let updated_beta = service
        .save_note(
            "beta.md",
            "---\nstatus: done\n---\n# Beta Updated\n\nBack to [[alpha]] #qa",
            &beta.revision,
        )
        .unwrap();
    assert_eq!(updated_beta.title, "Beta Updated");
    assert_eq!(updated_beta.tags, vec!["qa"]);
    assert_eq!(service.search_notes("status:done").unwrap()[0].path, "beta.md");
    assert!(service.search_notes("status:active").unwrap().is_empty());

    // 6. renombrar_nota preserves properties & tags in search/graph
    let renamed = service.rename_note("beta.md", "nested/gamma.md").unwrap();
    assert_eq!(renamed.path, "nested/gamma.md");
    assert_eq!(service.search_notes("status:done").unwrap()[0].path, "nested/gamma.md");

    // 12. obtener_grafo returns unified VaultGraphSnapshot (with tags and local BFS)
    let full_graph = service
        .get_graph(GraphQuery {
            include_tags: true,
            center_path: None,
            depth: 1,
        })
        .unwrap();
    assert!(full_graph.nodes.iter().any(|n| n.id == "alpha.md" && n.kind == GraphNodeKind::Note));
    assert!(full_graph.nodes.iter().any(|n| n.kind == GraphNodeKind::Tag && n.id == "tag:qa" && n.label == "#qa"));
    assert!(full_graph.edges.iter().any(|e| e.kind == GraphEdgeKind::Wikilink));
    assert!(full_graph.edges.iter().any(|e| e.kind == GraphEdgeKind::Tag));

    let local_graph = service
        .get_graph(GraphQuery {
            include_tags: false,
            center_path: Some("alpha.md".into()),
            depth: 1,
        })
        .unwrap();
    assert!(local_graph.nodes.iter().all(|n| n.kind == GraphNodeKind::Note));

    // 9 & 10. leer_config and guardar_config
    let mut cfg = service.read_config().unwrap();
    cfg.font_size = 18;
    cfg.theme_id = "nord-custom".into();
    let saved_cfg = service.save_config(&cfg).unwrap();
    assert_eq!(saved_cfg.font_size, 18);
    assert_eq!(service.read_config().unwrap().theme_id, "nord-custom");

    // 11. listar_temas includes built-ins and custom .markman/themes/*.json
    let themes = service.list_themes().unwrap();
    assert!(themes.iter().any(|t| t.id == "nord-custom"));

    // 5. eliminar_nota purges disk, graph, and search
    service.delete_note("nested/gamma.md").unwrap();
    assert!(service.search_notes("status:done").unwrap().is_empty());
    assert_eq!(service.read_note("alpha.md").unwrap().broken_links, vec!["beta"]);
}

#[test]
fn us1_typed_errors_preserve_session_state_on_disk_no_op() {
    use vault_core::domain::GraphQuery;

    let closed = VaultService::new();
    assert!(matches!(closed.read_note("a.md"), Err(VaultError::VaultNotOpen(_))));
    assert!(matches!(closed.read_config(), Err(VaultError::VaultNotOpen(_))));

    let vault = tempdir().unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    service
        .create_note("alpha.md", "---\nstatus: stable\n---\n# Alpha\n\n[[missing]] #keep")
        .unwrap();

    let snapshot_before = service.get_graph(GraphQuery::default()).unwrap();
    let search_before = service.search_notes("#keep").unwrap();
    let doc_before = service.read_note("alpha.md").unwrap();

    assert!(matches!(service.read_note("nope.md"), Err(VaultError::NotFound(_))));
    assert!(matches!(
        service.create_note("alpha.md", "dup"),
        Err(VaultError::AlreadyExists(_))
    ));
    assert!(matches!(
        service.create_note("bad:name.md", "x"),
        Err(VaultError::InvalidName(_))
    ));
    assert!(matches!(
        service.read_note("../outside.md"),
        Err(VaultError::PathTraversal(_))
    ));
    assert!(matches!(
        service.rename_note("alpha.md", "../escape.md"),
        Err(VaultError::PathTraversal(_))
    ));

    assert_eq!(service.get_graph(GraphQuery::default()).unwrap(), snapshot_before);
    assert_eq!(service.search_notes("#keep").unwrap(), search_before);
    assert_eq!(service.read_note("alpha.md").unwrap(), doc_before);
}

#[test]
fn us2_optimistic_concurrency_suppresses_self_echo_and_detects_second_external_change() {
    use std::sync::mpsc::RecvTimeoutError;
    use std::time::Duration;

    let vault = tempdir().unwrap();
    let mut service = VaultService::new();
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    let (_gen, events) = service.take_watch_events().unwrap();

    let created = service.create_note("shared.md", "v0").unwrap();
    let disk_path = vault.path().join("shared.md");

    // Self-echo suppression: internal create_note must not emit external watcher events.
    while events.recv_timeout(Duration::from_millis(50)).is_ok() {}

    // First external modification.
    fs::write(&disk_path, "external-1").unwrap();
    assert!(matches!(
        service.save_note("shared.md", "user-draft", &created.revision),
        Err(VaultError::Conflict(_))
    ));
    assert_eq!(fs::read_to_string(&disk_path).unwrap(), "external-1");

    // User reads current revision, then a second external edit lands before overwrite confirmation.
    let rev1 = service.read_note("shared.md").unwrap().revision;
    fs::write(&disk_path, "external-2").unwrap();
    assert!(matches!(
        service.save_note("shared.md", "user-draft", &rev1),
        Err(VaultError::Conflict(_))
    ));
    assert_eq!(fs::read_to_string(&disk_path).unwrap(), "external-2");

    // Start from a fresh watcher snapshot. The previous receiver can still contain
    // a debounced external edit and must not be used to detect a save echo.
    service.open_vault(vault.path().to_str().unwrap()).unwrap();
    let (_gen, events) = service.take_watch_events().unwrap();
    let rev2 = service.read_note("shared.md").unwrap().revision;
    let saved = service.save_note("shared.md", "user-final", &rev2).unwrap();
    assert_eq!(saved.content, "user-final");
    assert_eq!(fs::read_to_string(&disk_path).unwrap(), "user-final");

    // Own atomic save must not surface as an external change event.
    assert!(matches!(
        events.recv_timeout(Duration::from_millis(150)),
        Err(RecvTimeoutError::Timeout)
    ));
}

#[test]
fn us2_real_watcher_reconciles_under_1s_handles_duplicates_isolates_reopen_and_recovers() {
    use std::time::{Duration, Instant};
    use vault_core::domain::ExternalChangeEvent;

    let vault = tempdir().unwrap();
    let root = vault.path().to_str().unwrap().to_owned();
    let mut service = VaultService::new();
    service.open_vault(&root).unwrap();
    let (gen1, events1) = service.take_watch_events().unwrap();

    let started = Instant::now();
    fs::write(
        vault.path().join("watch.md"),
        "# Watched\n\n#live-tag\n\nfastsync",
    )
    .unwrap();

    let deadline = started + Duration::from_secs(1);
    let event = loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        assert!(!remaining.is_zero(), "watcher did not deliver event within 1s");
        let candidate = events1
            .recv_timeout(remaining)
            .expect("watcher event expected under 1s");
        match &candidate {
            ExternalChangeEvent::Created { path } | ExternalChangeEvent::Modified { path }
                if path == "watch.md" =>
            {
                break candidate;
            }
            _ => {}
        }
    };

    // Reconcile initial event plus grouped/duplicate Modified events idempotently.
    assert!(service.reconcile_external_change(gen1, &event).unwrap());
    let dup = ExternalChangeEvent::Modified {
        path: "watch.md".into(),
    };
    assert!(service.reconcile_external_change(gen1, &dup).unwrap());
    assert!(service.reconcile_external_change(gen1, &dup).unwrap());
    assert_eq!(service.search_notes("fastsync").unwrap()[0].path, "watch.md");
    assert_eq!(service.search_notes("#live-tag").unwrap()[0].path, "watch.md");

    // Reopening the same folder invalidates gen1.
    service.open_vault(&root).unwrap();
    let (gen2, _events2) = service.take_watch_events().unwrap();
    assert!(!service.reconcile_external_change(gen1, &dup).unwrap());
    assert!(!service.recover_from_disk(gen1).unwrap());

    // Full recovery rebuilds indexes for active generation.
    fs::write(vault.path().join("recovered.md"), "# Recovered\n\nrecovered_token").unwrap();
    assert!(service.recover_from_disk(gen2).unwrap());
    assert_eq!(service.search_notes("recovered_token").unwrap()[0].path, "recovered.md");
}

#[test]
fn us4_200_mixed_mutations_preserve_v2_graph_tags_and_properties_parity() {
    use vault_core::domain::GraphQuery;

    let vault = tempdir().unwrap();
    let root = vault.path().to_str().unwrap();
    fs::write(
        vault.path().join("hub.md"),
        "---\nstatus: core\ntags: [\"hub\"]\n---\n# Hub\n\n[[dyn]] [[moved]] [[missing]] #shared",
    )
    .unwrap();

    let mut live = VaultService::new();
    live.open_vault(root).unwrap();

    for round in 0..50 {
        for step in 0..4 {
            match step {
                0 => {
                    live.create_note(
                        "dyn.md",
                        &format!("---\nstatus: draft\nround: {round}\n---\n# Dyn\n\n[[hub]] #alpha"),
                    )
                    .unwrap();
                }
                1 => {
                    let cur = live.read_note("dyn.md").unwrap();
                    live.save_note(
                        "dyn.md",
                        &format!("---\nstatus: published\nround: {round}\n---\n# Dyn {round}\n\n[[hub]] #beta"),
                        &cur.revision,
                    )
                    .unwrap();
                }
                2 => {
                    live.rename_note("dyn.md", "moved.md").unwrap();
                }
                3 => {
                    live.delete_note("moved.md").unwrap();
                }
                _ => unreachable!(),
            }
        }
    }

    // Also leave one live note at the end to verify non-empty final state parity.
    live.create_note(
        "final.md",
        "---\nstatus: final\n---\n# Final\n\n[[hub]] #omega",
    )
    .unwrap();

    let mut rebuilt = VaultService::new();
    rebuilt.open_vault(root).unwrap();

    assert_eq!(
        live.get_graph(GraphQuery {
            include_tags: true,
            center_path: None,
            depth: 1,
        })
        .unwrap(),
        rebuilt
            .get_graph(GraphQuery {
                include_tags: true,
                center_path: None,
                depth: 1,
            })
            .unwrap()
    );
    for path in ["hub.md", "final.md"] {
        assert_eq!(live.read_note(path).unwrap(), rebuilt.read_note(path).unwrap());
    }
    for query in ["#shared", "#omega", "status:final", "status:core", "hub", "missing"] {
        assert_eq!(
            live.search_notes(query).unwrap(),
            rebuilt.search_notes(query).unwrap(),
            "query mismatch for {query}"
        );
    }
}

#[test]
fn folder_operations_keep_graph_search_and_tree_consistent() {
    let vault = tempdir().unwrap();
    let root = vault.path();
    fs::create_dir_all(root.join("proyectos")).unwrap();
    fs::write(root.join("proyectos/idea.md"), "# Idea\n\nneedle único").unwrap();
    fs::write(root.join("hub.md"), "# Hub\n\n[[idea]]").unwrap();
    let mut service = VaultService::new();
    service.open_vault(root.to_str().unwrap()).unwrap();
    assert_eq!(
        service.read_note("proyectos/idea.md").unwrap().backlinks,
        ["hub.md"]
    );

    let tree = service.create_folder("vacia/interna").unwrap();
    assert!(
        tree.children
            .iter()
            .any(|node| node.path == "vacia" && node.is_dir)
    );
    assert!(matches!(
        service.create_folder("proyectos"),
        Err(VaultError::AlreadyExists(_))
    ));

    let tree = service.rename_folder("proyectos", "archivo/2026").unwrap();
    assert!(tree.children.iter().all(|node| node.path != "proyectos"));
    assert_eq!(
        service.search_notes("needle").unwrap()[0].path,
        "archivo/2026/idea.md"
    );
    assert_eq!(
        service.read_note("archivo/2026/idea.md").unwrap().backlinks,
        ["hub.md"]
    );
    assert!(service.read_note("proyectos/idea.md").is_err());

    service.delete_folder("archivo").unwrap();
    assert!(!root.join("archivo").exists());
    assert!(service.search_notes("needle").unwrap().is_empty());
    assert!(matches!(
        service.delete_folder("archivo"),
        Err(VaultError::NotFound(_))
    ));
    assert!(matches!(
        service.create_folder("../fuera"),
        Err(VaultError::InvalidName(_) | VaultError::PathTraversal(_))
    ));
}

#[test]
fn folder_delete_refuses_non_note_files_and_keeps_indexes() {
    let vault = tempdir().unwrap();
    let root = vault.path();
    fs::create_dir_all(root.join("mixta")).unwrap();
    fs::write(root.join("mixta/nota.md"), "# N\n\nneedle").unwrap();
    fs::write(root.join("mixta/foto.png"), [0u8]).unwrap();
    let mut service = VaultService::new();
    service.open_vault(root.to_str().unwrap()).unwrap();
    assert!(service.delete_folder("mixta").is_err());
    assert!(root.join("mixta/foto.png").is_file());
    assert_eq!(
        service.search_notes("needle").unwrap()[0].path,
        "mixta/nota.md"
    );
}
