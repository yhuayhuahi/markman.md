use std::fs;
use std::time::Duration;

use tempfile::TempDir;

use super::*;

fn vault() -> (TempDir, LocalVaultStorage) {
    let dir = tempfile::tempdir().expect("tempdir");
    fs::write(dir.path().join("index.md"), "# Índice 🚀").expect("seed");
    let mut storage = LocalVaultStorage::default();
    storage
        .open_vault(dir.path().to_str().expect("utf-8 path"))
        .expect("open");
    (dir, storage)
}

fn names(node: &VaultNode) -> Vec<&str> {
    node.children.iter().map(|c| c.name.as_str()).collect()
}

/// Collects events until the watcher stays quiet.
fn drain(events: &Receiver<ExternalChangeEvent>) -> Vec<ExternalChangeEvent> {
    let mut seen = Vec::new();
    while let Ok(event) = events.recv_timeout(Duration::from_millis(1500)) {
        seen.push(event);
    }
    seen
}

#[test]
fn every_operation_needs_an_open_vault() {
    let mut storage = LocalVaultStorage::default();
    let results = [
        storage.scan_tree().map(|_| ()),
        storage.read_note("a.md").map(|_| ()),
        storage.save_note("a.md", ""),
        storage.create_note("a.md", ""),
        storage.rename_note("a.md", "b.md"),
        storage.delete_note("a.md"),
        storage.watch_events().map(|_| ()),
    ];
    for result in results {
        assert!(
            matches!(result, Err(VaultError::VaultNotOpen(_))),
            "{result:?}"
        );
    }
    assert!(matches!(
        storage.open_vault("no/existe/aqui"),
        Err(VaultError::NotFound(_))
    ));
}

#[test]
fn tree_lists_only_visible_notes_and_folders() {
    let (dir, storage) = vault();
    fs::create_dir_all(dir.path().join(".git")).expect("hidden");
    fs::create_dir_all(dir.path().join("Zeta")).expect("folder");
    fs::write(dir.path().join(".git/x.md"), "").expect("hidden note");
    fs::write(dir.path().join(".oculta.md"), "").expect("hidden note");
    fs::write(dir.path().join("foto.png"), "").expect("other");
    fs::write(dir.path().join("Zeta/b.MD"), "").expect("note");
    fs::write(dir.path().join("Alfa.md"), "").expect("note");

    let tree = storage.scan_tree().expect("scan");
    assert_eq!(names(&tree), ["Zeta", "Alfa.md", "index.md"]);
    assert_eq!(tree.children[0].children[0].path, "Zeta/b.MD");
    assert_eq!(tree.path, "");
}

#[test]
fn full_note_lifecycle_leaves_no_temporary_files() {
    let (dir, storage) = vault();
    assert_eq!(storage.read_note("index.md").expect("read"), "# Índice 🚀");

    storage.create_note("a/b/nueva.md", "uno").expect("create");
    storage.save_note("a/b/nueva.md", "dos").expect("save");
    assert_eq!(storage.read_note("a\\b\\nueva.md").expect("read"), "dos");

    storage
        .rename_note("a/b/nueva.md", "c/Movida.md")
        .expect("rename");
    storage
        .rename_note("c/Movida.md", "c/movida.md")
        .expect("case only");
    assert_eq!(storage.read_note("c/movida.md").expect("read"), "dos");

    storage.delete_note("c/movida.md").expect("delete");
    assert!(matches!(
        storage.read_note("c/movida.md"),
        Err(VaultError::NotFound(_))
    ));
    for folder in ["a/b", "c", "."] {
        let leftovers = fs::read_dir(dir.path().join(folder))
            .expect("list")
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .count();
        assert_eq!(leftovers, 0, "{folder}");
    }
}

#[test]
fn refuses_to_overwrite_or_touch_missing_notes() {
    let (_dir, storage) = vault();
    storage.create_note("otra.md", "x").expect("create");
    assert!(matches!(
        storage.create_note("index.md", "pisar"),
        Err(VaultError::AlreadyExists(_))
    ));
    assert!(matches!(
        storage.rename_note("otra.md", "index.md"),
        Err(VaultError::AlreadyExists(_))
    ));
    assert!(matches!(
        storage.save_note("falta.md", ""),
        Err(VaultError::NotFound(_))
    ));
    assert!(matches!(
        storage.delete_note("falta.md"),
        Err(VaultError::NotFound(_))
    ));
    assert_eq!(
        storage.read_note("index.md").expect("intact"),
        "# Índice 🚀"
    );
}

#[test]
fn case_only_rename_refuses_to_overwrite_distinct_note() {
    let (_dir, storage) = vault();
    storage.create_note("nota.md", "uno").expect("create");
    match storage.create_note("Nota.md", "dos") {
        Err(VaultError::AlreadyExists(_)) => {
            storage
                .rename_note("nota.md", "Nota.md")
                .expect("case-only rename on case-insensitive filesystem");
            assert_eq!(storage.read_note("Nota.md").expect("read"), "uno");
        }
        Ok(()) => {
            assert!(matches!(
                storage.rename_note("nota.md", "Nota.md"),
                Err(VaultError::AlreadyExists(_))
            ));
            assert_eq!(storage.read_note("nota.md").expect("intact"), "uno");
            assert_eq!(storage.read_note("Nota.md").expect("intact"), "dos");
        }
        Err(other) => panic!("unexpected error creating Nota.md: {other:?}"),
    }
}

#[test]
fn rejects_traversal_and_invalid_names() {
    let (_dir, storage) = vault();
    for path in [
        "../x.md",
        "a/../../x.md",
        "a\\..\\x.md",
        "/etc/x.md",
        "C:\\x.md",
    ] {
        assert!(
            matches!(
                storage.create_note(path, ""),
                Err(VaultError::PathTraversal(_))
            ),
            "{path}"
        );
    }
    for path in [
        "",
        "sin-extension",
        ".md",
        ".oculta.md",
        ".git/x.md",
        "a?.md",
        "CON.md",
        "lpt1.md",
        "a /x.md",
        "a./x.md",
    ] {
        assert!(
            matches!(
                storage.create_note(path, ""),
                Err(VaultError::InvalidName(_))
            ),
            "{path}"
        );
    }
}

/// Creating symlinks needs privileges on Windows, so this is skipped there if denied.
#[test]
fn blocks_symlinks_that_escape_the_vault() {
    let (dir, storage) = vault();
    let outside = tempfile::tempdir().expect("outside");
    fs::write(outside.path().join("secreto.md"), "s").expect("secret");
    let link = dir.path().join("enlace");
    #[cfg(unix)]
    let made = std::os::unix::fs::symlink(outside.path(), &link);
    #[cfg(windows)]
    let made = std::os::windows::fs::symlink_dir(outside.path(), &link);
    if made.is_err() {
        return;
    }
    assert!(matches!(
        storage.read_note("enlace/secreto.md"),
        Err(VaultError::PathTraversal(_))
    ));
    assert!(matches!(
        storage.create_note("enlace/nueva.md", ""),
        Err(VaultError::PathTraversal(_))
    ));
    assert_eq!(names(&storage.scan_tree().expect("scan")), ["index.md"]);
}

#[test]
fn watcher_reports_external_changes_only() {
    let (dir, mut storage) = vault();
    let events = storage.watch_events().expect("watch");

    storage.create_note("propia/a.md", "1").expect("create");
    storage.save_note("propia/a.md", "22").expect("save");
    storage
        .rename_note("propia/a.md", "propia/b.md")
        .expect("rename");
    storage.delete_note("propia/b.md").expect("delete");
    fs::write(dir.path().join(".oculta.md"), "x").expect("hidden");
    fs::write(dir.path().join("foto.png"), "x").expect("other");
    assert_eq!(drain(&events), []);

    let external = dir.path().join("externa.md");
    fs::write(&external, "hola").expect("create");
    assert_eq!(
        drain(&events),
        [ExternalChangeEvent::Created {
            path: "externa.md".into()
        }]
    );
    fs::write(&external, "hola mundo").expect("modify");
    assert_eq!(
        drain(&events),
        [ExternalChangeEvent::Modified {
            path: "externa.md".into()
        }]
    );
    fs::rename(&external, dir.path().join("renombrada.md")).expect("rename");
    assert_eq!(
        drain(&events),
        [ExternalChangeEvent::Renamed {
            old_path: "externa.md".into(),
            new_path: "renombrada.md".into()
        }]
    );
    fs::remove_file(dir.path().join("renombrada.md")).expect("delete");
    assert_eq!(
        drain(&events),
        [ExternalChangeEvent::Deleted {
            path: "renombrada.md".into()
        }]
    );
}

#[test]
fn opening_another_vault_stops_the_old_watcher() {
    let (_dir, mut storage) = vault();
    let events = storage.watch_events().expect("watch");
    let other = tempfile::tempdir().expect("other");
    storage
        .open_vault(other.path().to_str().expect("utf-8 path"))
        .expect("reopen");
    assert!(matches!(
        events.recv_timeout(Duration::from_secs(3)),
        Err(std::sync::mpsc::RecvTimeoutError::Disconnected)
    ));
}
