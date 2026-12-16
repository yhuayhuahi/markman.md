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

#[test]
fn config_and_themes_require_open_vault() {
    let storage = LocalVaultStorage::default();
    assert!(matches!(
        storage.read_config(),
        Err(VaultError::VaultNotOpen(_))
    ));
    assert!(matches!(
        storage.save_config(&VaultConfig::default()),
        Err(VaultError::VaultNotOpen(_))
    ));
    assert!(matches!(
        storage.list_themes(),
        Err(VaultError::VaultNotOpen(_))
    ));
}

#[test]
fn read_config_returns_default_and_preserves_corrupt_json() {
    let (dir, storage) = vault();
    assert_eq!(
        storage.read_config().expect("missing config"),
        VaultConfig::default()
    );
    assert!(!dir.path().join(".markman").exists());

    let markman_dir = dir.path().join(".markman");
    fs::create_dir_all(&markman_dir).expect("mkdir .markman");
    let config_path = markman_dir.join("config.json");
    let corrupt = "{ invalid json !!!";
    fs::write(&config_path, corrupt).expect("write corrupt");

    assert_eq!(
        storage.read_config().expect("corrupt fallback"),
        VaultConfig::default()
    );
    assert_eq!(
        fs::read_to_string(&config_path).expect("still intact"),
        corrupt
    );

    let non_utf8 = [0xff_u8, 0xfe, 0x00, 0x01];
    fs::write(&config_path, non_utf8).expect("write non-utf8");
    assert_eq!(
        storage.read_config().expect("non-utf8 fallback"),
        VaultConfig::default()
    );
    assert_eq!(
        fs::read(&config_path).expect("non-utf8 still intact"),
        non_utf8
    );
}

#[test]
fn save_config_persists_atomically_and_never_emits_watcher_events() {
    let (dir, mut storage) = vault();
    let events = storage.watch_events().expect("watch");

    let desired = VaultConfig {
        font_family: "  JetBrains Mono, monospace  ".into(),
        font_size: 18,
        theme_id: " paper-light ".into(),
        layout_widths: crate::domain::LayoutWidths {
            left: 20,
            center: 60,
            right: 20,
        },
        collapsed_panels: crate::domain::CollapsedPanels {
            left: true,
            right: false,
        },
        daily_notes_folder: " diario/2026 ".into(),
        templates_folder: "plantillas".into(),
    };

    let saved = storage.save_config(&desired).expect("save config");
    assert_eq!(saved.font_family, "JetBrains Mono, monospace");
    assert_eq!(saved.theme_id, "paper-light");
    assert_eq!(saved.daily_notes_folder, "diario/2026");
    assert_eq!(storage.read_config().expect("read saved"), saved);

    let leftovers: Vec<_> = fs::read_dir(dir.path().join(".markman"))
        .expect("read .markman")
        .filter_map(Result::ok)
        .filter(|e| {
            let name = e.file_name();
            let name = name.to_string_lossy();
            name != "config.json" || name.ends_with(".tmp")
        })
        .collect();
    assert!(leftovers.is_empty());
    assert_eq!(drain(&events), []);

    let tree = storage
        .open_vault(dir.path().to_str().expect("utf-8 path"))
        .expect("reopen");
    assert!(!names(&tree).contains(&".markman"));
}

#[test]
fn save_config_validates_fields_and_folder_traversal() {
    let (_dir, storage) = vault();
    let base = VaultConfig::default();

    let mut bad_font = base.clone();
    bad_font.font_family = "   ".into();
    assert!(matches!(
        storage.save_config(&bad_font),
        Err(VaultError::InvalidName(_))
    ));

    let mut too_small = base.clone();
    too_small.font_size = 9;
    assert!(matches!(
        storage.save_config(&too_small),
        Err(VaultError::InvalidName(_))
    ));

    let mut too_large = base.clone();
    too_large.font_size = 37;
    assert!(matches!(
        storage.save_config(&too_large),
        Err(VaultError::InvalidName(_))
    ));

    let mut min_ok = base.clone();
    min_ok.font_size = 10;
    assert!(storage.save_config(&min_ok).is_ok());

    let mut max_ok = base.clone();
    max_ok.font_size = 36;
    assert!(storage.save_config(&max_ok).is_ok());

    let mut bad_theme = base.clone();
    bad_theme.theme_id = " ".into();
    assert!(matches!(
        storage.save_config(&bad_theme),
        Err(VaultError::InvalidName(_))
    ));

    for invalid_folder in ["", "   ", ".oculta", "carpeta/CON"] {
        let mut cfg = base.clone();
        cfg.daily_notes_folder = invalid_folder.into();
        assert!(matches!(
            storage.save_config(&cfg),
            Err(VaultError::InvalidName(_))
        ));

        let mut cfg_tpl = base.clone();
        cfg_tpl.templates_folder = invalid_folder.into();
        assert!(matches!(
            storage.save_config(&cfg_tpl),
            Err(VaultError::InvalidName(_))
        ));
    }

    for traversal in ["../fuera", "/abs/dir", "C:\\temp"] {
        let mut cfg = base.clone();
        cfg.daily_notes_folder = traversal.into();
        assert!(matches!(
            storage.save_config(&cfg),
            Err(VaultError::PathTraversal(_))
        ));

        let mut cfg_tpl = base.clone();
        cfg_tpl.templates_folder = traversal.into();
        assert!(matches!(
            storage.save_config(&cfg_tpl),
            Err(VaultError::PathTraversal(_))
        ));
    }
}

#[test]
fn list_themes_merges_neutral_presets_and_local_overrides_deterministically() {
    let (dir, storage) = vault();
    let presets = storage.list_themes().expect("presets");
    assert_eq!(
        presets.iter().map(|t| t.id.as_str()).collect::<Vec<_>>(),
        ["one-dark-pro", "paper-light"]
    );
    assert_eq!(
        presets[0]
            .tokens
            .get("--md-strong-color")
            .map(String::as_str),
        Some("inherit")
    );
    assert_eq!(
        presets[1]
            .tokens
            .get("--md-heading-color")
            .map(String::as_str),
        Some("inherit")
    );

    let themes_dir = dir.path().join(".markman/themes");
    fs::create_dir_all(&themes_dir).expect("mkdir themes");
    fs::write(
        themes_dir.join("alpha.json"),
        r##"{"id":"alpha-custom","name":"Alpha","mode":"dark","tokens":{"--accent":"#ff9900","--md-strong-color":"#ff9900"}}"##,
    )
    .expect("write alpha");
    fs::write(
        themes_dir.join("override.json"),
        r##"{"id":"one-dark-pro","name":"Custom Dark Override","mode":"dark","tokens":{"--bg-primary":"#000000"}}"##,
    )
    .expect("write override");
    fs::write(
        themes_dir.join("empty-id.json"),
        r##"{"id":"  ","name":"Invalid","mode":"light","tokens":{}}"##,
    )
    .expect("write empty id");
    fs::write(themes_dir.join("corrupt.json"), "{not json").expect("write corrupt");

    let merged = storage.list_themes().expect("merged");
    assert_eq!(
        merged.iter().map(|t| t.id.as_str()).collect::<Vec<_>>(),
        ["alpha-custom", "one-dark-pro", "paper-light"]
    );
    assert_eq!(merged[1].name, "Custom Dark Override");
}

#[cfg(unix)]
#[test]
fn markman_symlinks_escaping_vault_are_rejected_or_excluded() {
    use std::os::unix::fs::symlink;

    let (dir, storage) = vault();
    let outside = tempfile::tempdir().expect("outside");
    let outside_json = outside.path().join("secret.json");
    fs::write(
        &outside_json,
        r#"{"id":"evil","name":"Evil","mode":"dark","tokens":{}}"#,
    )
    .expect("write outside");

    let themes_dir = dir.path().join(".markman/themes");
    fs::create_dir_all(&themes_dir).expect("mkdir themes");
    symlink(&outside_json, themes_dir.join("evil.json")).expect("symlink theme");

    let in_vault_outside_markman = dir.path().join("notes-theme.json");
    fs::write(
        &in_vault_outside_markman,
        r#"{"id":"vault-leak","name":"Vault Leak","mode":"dark","tokens":{}}"#,
    )
    .expect("write in vault outside markman");
    symlink(
        &in_vault_outside_markman,
        themes_dir.join("vault-leak.json"),
    )
    .expect("symlink outside markman");

    let themes = storage
        .list_themes()
        .expect("exclude escaping theme symlinks");
    assert!(
        themes
            .iter()
            .all(|t| t.id != "evil" && t.id != "vault-leak")
    );

    symlink(&outside_json, dir.path().join(".markman/config.json")).expect("symlink config");
    assert!(matches!(
        storage.read_config(),
        Err(VaultError::PathTraversal(_))
    ));
}

fn folder_vault() -> (TempDir, LocalVaultStorage) {
    let dir = tempfile::tempdir().expect("tempdir");
    fs::create_dir_all(dir.path().join("proyectos/sub")).expect("dirs");
    fs::write(dir.path().join("index.md"), "# Índice").expect("index");
    fs::write(dir.path().join("proyectos/a.md"), "a").expect("a");
    fs::write(dir.path().join("proyectos/sub/b.md"), "b").expect("b");
    let mut storage = LocalVaultStorage::default();
    storage
        .open_vault(dir.path().to_str().expect("utf-8 path"))
        .expect("open");
    (dir, storage)
}

#[test]
fn folder_operations_need_an_open_vault() {
    let storage = LocalVaultStorage::default();
    for result in [
        storage.create_folder("x"),
        storage.rename_folder("x", "y"),
        storage.delete_folder("x"),
    ] {
        assert!(
            matches!(result, Err(VaultError::VaultNotOpen(_))),
            "{result:?}"
        );
    }
}

#[test]
fn creates_nested_folders_and_refuses_duplicates_and_bad_names() {
    let (dir, storage) = vault();
    storage.create_folder("a/b/c").expect("create");
    assert!(dir.path().join("a/b/c").is_dir());
    let tree = storage.scan_tree().expect("tree");
    assert_eq!(names(&tree), ["a", "index.md"]);
    assert!(matches!(
        storage.create_folder("a/b"),
        Err(VaultError::AlreadyExists(_))
    ));
    for bad in [
        "", "..", "../fuera", "/abs", ".markman", ".oculta", "nota.md", "a/b.md", "a\\..\\b",
    ] {
        assert!(
            storage.create_folder(bad).is_err(),
            "{bad:?} should be rejected"
        );
    }
}

#[test]
fn renames_a_folder_with_all_its_notes() {
    let (dir, storage) = folder_vault();
    storage
        .rename_folder("proyectos", "archivo/2026")
        .expect("rename");
    assert!(!dir.path().join("proyectos").exists());
    assert_eq!(storage.read_note("archivo/2026/a.md").expect("a"), "a");
    assert_eq!(storage.read_note("archivo/2026/sub/b.md").expect("b"), "b");
    assert!(matches!(
        storage.rename_folder("proyectos", "otra"),
        Err(VaultError::NotFound(_))
    ));
}

#[test]
fn folder_rename_refuses_collisions_and_moving_into_itself() {
    let (dir, storage) = folder_vault();
    fs::create_dir(dir.path().join("otra")).expect("otra");
    assert!(matches!(
        storage.rename_folder("proyectos", "otra"),
        Err(VaultError::AlreadyExists(_))
    ));
    assert!(matches!(
        storage.rename_folder("proyectos", "proyectos/sub/dentro"),
        Err(VaultError::InvalidName(_))
    ));
    assert!(matches!(
        storage.rename_folder("proyectos", "proyectos"),
        Err(VaultError::AlreadyExists(_))
    ));
    assert!(matches!(
        storage.rename_folder("proyectos", "../fuera"),
        Err(VaultError::InvalidName(_) | VaultError::PathTraversal(_))
    ));
    assert!(dir.path().join("proyectos/a.md").is_file());
}

#[test]
fn folder_rename_allows_case_only_change() {
    let (_dir, storage) = folder_vault();
    storage
        .rename_folder("proyectos", "Proyectos")
        .expect("case");
    let tree = storage.scan_tree().expect("tree");
    assert!(names(&tree).contains(&"Proyectos"));
    assert_eq!(storage.read_note("Proyectos/a.md").expect("a"), "a");
}

#[test]
fn deletes_folders_of_notes_but_protects_foreign_files() {
    let (dir, storage) = folder_vault();
    fs::write(dir.path().join("proyectos/sub/foto.png"), [1u8]).expect("png");
    assert!(matches!(
        storage.delete_folder("proyectos"),
        Err(VaultError::IoError(_))
    ));
    assert!(dir.path().join("proyectos/sub/foto.png").is_file());
    assert!(dir.path().join("proyectos/a.md").is_file());
    fs::remove_file(dir.path().join("proyectos/sub/foto.png")).expect("rm");
    storage.delete_folder("proyectos").expect("delete");
    assert!(!dir.path().join("proyectos").exists());
    assert!(matches!(
        storage.delete_folder("proyectos"),
        Err(VaultError::NotFound(_))
    ));
    assert!(storage.delete_folder(".markman").is_err());
    assert!(storage.delete_folder("").is_err());
}

#[test]
fn folder_operations_never_echo_as_external_changes() {
    let (dir, mut storage) = folder_vault();
    let events = storage.watch_events().expect("watch");
    std::thread::sleep(Duration::from_millis(300));
    storage.create_folder("nueva").expect("create");
    storage
        .rename_folder("proyectos", "movida")
        .expect("rename");
    storage.delete_folder("movida").expect("delete");
    assert!(dir.path().join("nueva").is_dir());
    let seen = drain(&events);
    assert!(seen.is_empty(), "{seen:?}");
}


#[cfg(windows)]
#[test]
fn atomic_replacement_retries_a_handle_that_denies_delete() {
    use std::os::windows::fs::OpenOptionsExt;

    let (dir, _) = vault();
    let path = dir.path().join("index.md");
    let mut handle = Some(OpenOptions::new().read(true).share_mode(3).open(&path).unwrap());
    let mut attempts = 0;
    write_atomically(&path, "saved", |from, to| {
        replace_note(from, to, || {
            attempts += 1;
            if attempts == 2 {
                drop(handle.take());
            }
            Ok(())
        })
    }).unwrap();

    assert_eq!(attempts, 2);
    assert_eq!(fs::read_to_string(path).unwrap(), "saved");
}

#[cfg(windows)]
#[test]
fn atomic_replacement_revalidates_after_a_sharing_failure() {
    use std::os::windows::fs::OpenOptionsExt;

    let (dir, _) = vault();
    let path = dir.path().join("index.md");
    let original = fs::read_to_string(&path).unwrap();
    let mut handle = Some(OpenOptions::new().read(true).share_mode(3).open(&path).unwrap());
    let mut attempts = 0;
    let result = write_atomically(&path, "local draft", |from, to| {
        replace_note(from, to, || {
            attempts += 1;
            if attempts == 2 {
                drop(handle.take());
                fs::write(to, "external revision")?;
            }
            if fs::read_to_string(to)? != original {
                return Err(io::Error::other("note revision changed"));
            }
            Ok(())
        })
    });

    assert_eq!(result.unwrap_err().to_string(), "note revision changed");
    assert_eq!(attempts, 2);
    assert_eq!(fs::read_to_string(path).unwrap(), "external revision");
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
}
