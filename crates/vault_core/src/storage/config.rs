//! Local `.markman/` configuration and theme persistence.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::Path;

use crate::domain::{ThemeDefinition, ThemeMode, VaultConfig, VaultError};

use super::{paths, write_atomically};

const MARKMAN_DIR: &str = ".markman";
const CONFIG_REL: &str = ".markman/config.json";
const THEMES_REL: &str = ".markman/themes";

fn theme_tokens(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect()
}

/// Returns the built-in neutral presets inspired by Gemini and Obsidian.
pub(super) fn builtin_presets() -> Vec<ThemeDefinition> {
    vec![
        ThemeDefinition {
            id: "one-dark-pro".to_owned(),
            name: "Neutral Dark".to_owned(),
            mode: ThemeMode::Dark,
            tokens: theme_tokens(&[
                ("--bg-primary", "#131314"),
                ("--bg-secondary", "#1e1f20"),
                ("--bg-tertiary", "#282a2c"),
                ("--text-primary", "#e3e3e3"),
                ("--text-secondary", "#c4c7c5"),
                ("--text-muted", "#8e918f"),
                ("--accent", "#8ab4f8"),
                ("--border", "#3c4043"),
                ("--code-bg", "#1e1f20"),
                ("--broken-link", "#f28b82"),
                ("--md-strong-color", "inherit"),
                ("--md-em-color", "inherit"),
                ("--md-heading-color", "inherit"),
                ("--md-code-color", "#c4c7c5"),
                ("--md-blockquote-color", "#c4c7c5"),
                ("--md-link-color", "#8ab4f8"),
            ]),
        },
        ThemeDefinition {
            id: "paper-light".to_owned(),
            name: "Neutral Light".to_owned(),
            mode: ThemeMode::Light,
            tokens: theme_tokens(&[
                ("--bg-primary", "#ffffff"),
                ("--bg-secondary", "#f8f9fa"),
                ("--bg-tertiary", "#f0f4f9"),
                ("--text-primary", "#1f1f1f"),
                ("--text-secondary", "#444746"),
                ("--text-muted", "#747775"),
                ("--accent", "#1a73e8"),
                ("--border", "#dadce0"),
                ("--code-bg", "#f1f3f4"),
                ("--broken-link", "#d93025"),
                ("--md-strong-color", "inherit"),
                ("--md-em-color", "inherit"),
                ("--md-heading-color", "inherit"),
                ("--md-code-color", "#444746"),
                ("--md-blockquote-color", "#444746"),
                ("--md-link-color", "#1a73e8"),
            ]),
        },
    ]
}

/// Validates and normalizes `VaultConfig` fields before persisting.
pub(super) fn validate_config(config: &VaultConfig) -> Result<VaultConfig, VaultError> {
    let font_family = config.font_family.trim();
    if font_family.is_empty() {
        return Err(VaultError::InvalidName("font_family".into()));
    }
    if !(10..=36).contains(&config.font_size) {
        return Err(VaultError::InvalidName("font_size".into()));
    }
    let theme_id = config.theme_id.trim();
    if theme_id.is_empty() {
        return Err(VaultError::InvalidName("theme_id".into()));
    }
    let daily_notes_folder = paths::normalize_folder(&config.daily_notes_folder)?;
    let templates_folder = paths::normalize_folder(&config.templates_folder)?;

    Ok(VaultConfig {
        font_family: font_family.to_owned(),
        font_size: config.font_size,
        theme_id: theme_id.to_owned(),
        layout_widths: config.layout_widths.clone(),
        collapsed_panels: config.collapsed_panels.clone(),
        daily_notes_folder,
        templates_folder,
    })
}

/// Reads `.markman/config.json`, returning `VaultConfig::default()` if absent or corrupt.
pub(super) fn read_config(root: &Path) -> Result<VaultConfig, VaultError> {
    paths::resolve(root, MARKMAN_DIR)?;
    let config_path = paths::resolve(root, CONFIG_REL)?;

    match fs::read_to_string(&config_path) {
        Ok(raw) => Ok(serde_json::from_str::<VaultConfig>(&raw).unwrap_or_default()),
        Err(err) if matches!(err.kind(), io::ErrorKind::NotFound | io::ErrorKind::InvalidData) => {
            Ok(VaultConfig::default())
        }
        Err(err) => Err(paths::io_error(CONFIG_REL, &err)),
    }
}

/// Validates and atomically persists `.markman/config.json`, creating `.markman/` lazily.
pub(super) fn save_config(root: &Path, config: &VaultConfig) -> Result<VaultConfig, VaultError> {
    let normalized = validate_config(config)?;
    let markman_dir = paths::resolve(root, MARKMAN_DIR)?;
    fs::create_dir_all(&markman_dir).map_err(|e| paths::io_error(MARKMAN_DIR, &e))?;

    let config_path = paths::resolve(root, CONFIG_REL)?;
    let json = serde_json::to_string_pretty(&normalized)
        .map_err(|e| VaultError::IoError(format!("{CONFIG_REL}: {e}")))?;
    write_atomically(&config_path, &json, |tmp, dst| fs::rename(tmp, dst))
        .map_err(|e| paths::io_error(CONFIG_REL, &e))?;

    Ok(normalized)
}

/// Lists built-in presets merged with valid `.markman/themes/*.json` files, sorted by `id`.
pub(super) fn list_themes(root: &Path) -> Result<Vec<ThemeDefinition>, VaultError> {
    let mut by_id: BTreeMap<String, ThemeDefinition> = builtin_presets()
        .into_iter()
        .map(|theme| (theme.id.clone(), theme))
        .collect();

    let markman_dir = paths::resolve(root, MARKMAN_DIR)?;
    let themes_dir = paths::resolve(root, THEMES_REL)?;

    let entries = match fs::read_dir(&themes_dir) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            return Ok(by_id.into_values().collect());
        }
        Err(err) => return Err(paths::io_error(THEMES_REL, &err)),
    };
    let canonical_markman =
        fs::canonicalize(&markman_dir).map_err(|e| paths::io_error(MARKMAN_DIR, &e))?;

    for entry in entries.flatten() {
        let path = entry.path();
        let is_json = path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"));
        if !is_json {
            continue;
        }

        // Exclude individual theme symlinks that escape `.markman/` without failing the listing.
        if !fs::canonicalize(&path).is_ok_and(|real| real.starts_with(&canonical_markman)) {
            continue;
        }

        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(theme) = serde_json::from_str::<ThemeDefinition>(&raw) else {
            continue;
        };
        if theme.id.trim().is_empty() {
            continue;
        }
        by_id.insert(theme.id.clone(), theme);
    }

    Ok(by_id.into_values().collect())
}
