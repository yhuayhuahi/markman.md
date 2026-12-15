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
