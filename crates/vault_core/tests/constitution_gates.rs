use std::fs;
use std::path::{Path, PathBuf};

use tempfile::tempdir;
use vault_core::domain::{VaultConfig, VaultError};
use vault_core::service::VaultService;

fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(Path::parent)
        .expect("repo root")
        .to_path_buf()
}

fn collect_rs_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(dir).expect("read_dir") {
        let entry = entry.expect("dir entry");
        let path = entry.path();
        if path.is_dir() {
            collect_rs_files(&path, out);
        } else if path.extension().and_then(|e| e.to_str()) == Some("rs") {
            out.push(path);
        }
    }
}

#[test]
fn gate_zero_collision_between_subsystems() {
    let core_src = repo_root().join("crates/vault_core/src");
    let subsystems = ["storage", "parser", "renderer", "graph", "search"];

    for own in subsystems {
        let dir = core_src.join(own);
        let mut files = Vec::new();
        collect_rs_files(&dir, &mut files);
        assert!(!files.is_empty(), "expected files in {own}");

        for file in files {
            let content = fs::read_to_string(&file).expect("read subsystem file");
            assert!(
                !content.contains("crate::service"),
                "Zero-Collision violation: {} imports crate::service",
                file.display()
            );
            for other in subsystems {
                if other == own {
                    continue;
                }
                let needle = format!("crate::{other}");
                assert!(
                    !content.contains(&needle),
                    "Zero-Collision violation: {} imports {needle}",
                    file.display()
                );
            }
        }
    }

    let domain_rs = fs::read_to_string(core_src.join("domain.rs")).expect("read domain.rs");
    for forbidden in ["crate::service", "crate::storage", "crate::parser", "crate::renderer", "crate::graph", "crate::search"] {
        assert!(
            !domain_rs.contains(forbidden),
            "Zero-Collision violation: domain.rs imports {forbidden}"
        );
    }
}

#[test]
fn gate_vault_core_has_no_tauri_dependency() {
    let cargo_toml =
        fs::read_to_string(repo_root().join("crates/vault_core/Cargo.toml")).expect("Cargo.toml");
    assert!(
        !cargo_toml.contains("tauri"),
        "crates/vault_core/Cargo.toml must remain free of tauri"
    );
}

#[test]
fn gate_tauri_commands_respect_line_limit_and_no_unwrapped_panics() {
    let lib_rs = fs::read_to_string(repo_root().join("src-tauri/src/lib.rs")).expect("lib.rs");
    let prod_code = lib_rs
        .split("#[cfg(test)]")
        .next()
        .expect("production section");

    for forbidden in ["panic!(", ".unwrap(", ".expect("] {
        assert!(
            !prod_code.contains(forbidden),
            "src-tauri/src/lib.rs production code must not use {forbidden}"
        );
    }

    let lines: Vec<&str> = prod_code.lines().collect();
    let mut i = 0;
    let mut command_count = 0;
    while i < lines.len() {
        if lines[i].trim().starts_with("#[tauri::command") {
            command_count += 1;
            i += 1;
            while i < lines.len() && !lines[i].contains('{') {
                i += 1;
            }
            let mut depth = 0i32;
            let mut effective = 0usize;
            while i < lines.len() {
                let line = lines[i].trim();
                depth += line.matches('{').count() as i32;
                depth -= line.matches('}').count() as i32;
                if !line.is_empty() && !line.starts_with("//") {
                    effective += 1;
                }
                i += 1;
                if depth <= 0 {
                    break;
                }
            }
            assert!(
                effective <= 15,
                "#[tauri::command] #{command_count} has {effective} effective lines (max 15)"
            );
        } else {
            i += 1;
        }
    }
    assert_eq!(command_count, 15, "expected exactly 15 #[tauri::command] handlers");
}

#[test]
fn gate_atomic_writes_path_traversal_xss_and_no_global_html_cache() {
    let service_rs =
        fs::read_to_string(repo_root().join("crates/vault_core/src/service.rs")).expect("service.rs");
    assert!(
        !service_rs.contains("html_cache"),
        "VaultService must not maintain a global HTML cache"
    );

    let vault = tempdir().expect("tempdir");
    let root = vault.path();
    let mut service = VaultService::new();
    service.open_vault(root.to_str().expect("utf8")).expect("open");

    let doc = service.create_note("safe.md", "# Safe\n\ninitial").expect("create");
    let saved = service
        .save_note("safe.md", "# Safe\n\nupdated", &doc.revision)
        .expect("save");
    assert_eq!(saved.content, "# Safe\n\nupdated");

    let cfg = VaultConfig {
        font_size: 18,
        ..Default::default()
    };
    service.save_config(&cfg).expect("save config");

    for dir in [root.to_path_buf(), root.join(".markman")] {
        for entry in fs::read_dir(&dir).expect("read_dir") {
            let name = entry.expect("entry").file_name().to_string_lossy().into_owned();
            if name == ".markman" {
                continue;
            }
            assert!(
                !name.contains(".tmp") && !name.starts_with('.'),
                "unexpected residual temporary file: {name}"
            );
        }
    }

    assert!(matches!(
        service.read_note("../outside.md"),
        Err(VaultError::PathTraversal(_))
    ));
    let bad_cfg = VaultConfig {
        daily_notes_folder: "../outside".into(),
        ..Default::default()
    };
    assert!(matches!(
        service.save_config(&bad_cfg),
        Err(VaultError::PathTraversal(_))
    ));

    let sanitized = service.preview_markdown(
        "<script>alert(1)</script><img src=x onerror=alert(2)><a href=\"javascript:alert(3)\">click</a><iframe src=\"https://example.com\"></iframe>",
    );
    assert!(!sanitized.contains("<script"));
    assert!(!sanitized.contains("onerror"));
    assert!(!sanitized.contains("javascript:"));
    assert!(!sanitized.contains("<iframe"));
}

#[test]
fn gate_15_commands_and_dtos_parity_across_rust_and_ts() {
    let root = repo_root();
    let domain_rs = fs::read_to_string(root.join("crates/vault_core/src/domain.rs")).expect("domain.rs");
    let contracts_ts = fs::read_to_string(root.join("src/types/contracts.ts")).expect("contracts.ts");
    let ipc_ts = fs::read_to_string(root.join("src/services/ipc.ts")).expect("ipc.ts");
    let lib_rs = fs::read_to_string(root.join("src-tauri/src/lib.rs")).expect("lib.rs");

    for dto in [
        "NoteDocument",
        "VaultConfig",
        "ThemeDefinition",
        "VaultGraphSnapshot",
        "GraphQuery",
        "VaultNode",
        "SearchHit",
        "ExternalChangeEvent",
        "VaultError",
    ] {
        assert!(domain_rs.contains(dto), "domain.rs missing {dto}");
        assert!(contracts_ts.contains(dto), "contracts.ts missing {dto}");
    }

    for cmd in [
        "abrir_boveda",
        "leer_nota",
        "guardar_nota",
        "crear_nota",
        "eliminar_nota",
        "renombrar_nota",
        "previsualizar_md",
        "buscar_notas",
        "leer_config",
        "guardar_config",
        "listar_temas",
        "obtener_grafo",
        "crear_carpeta",
        "renombrar_carpeta",
        "eliminar_carpeta",
    ] {
        assert!(lib_rs.contains(&format!("fn {cmd}(")), "lib.rs missing command {cmd}");
        assert!(ipc_ts.contains(&format!("{cmd}:")), "ipc.ts missing command {cmd}");
    }
}
