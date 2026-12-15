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
