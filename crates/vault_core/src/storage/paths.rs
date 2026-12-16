//! Relative-path validation and containment inside the vault root.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::domain::VaultError;

pub(super) fn io_error(path: &str, error: &io::Error) -> VaultError {
    match error.kind() {
        io::ErrorKind::NotFound => VaultError::NotFound(path.into()),
        io::ErrorKind::AlreadyExists => VaultError::AlreadyExists(path.into()),
        _ => VaultError::IoError(format!("{path}: {error}")),
    }
}

fn is_reserved_device(segment: &str) -> bool {
    let stem = segment
        .split('.')
        .next()
        .unwrap_or(segment)
        .to_ascii_uppercase();
    match stem.as_str() {
        "CON" | "PRN" | "AUX" | "NUL" => true,
        _ => {
            let digit = stem
                .strip_prefix("COM")
                .or_else(|| stem.strip_prefix("LPT"));
            digit.is_some_and(|d| d.len() == 1 && matches!(d.as_bytes()[0], b'1'..=b'9'))
        }
    }
}

fn is_invalid_segment(segment: &str) -> bool {
    segment.starts_with('.')
        || segment.ends_with('.')
        || segment.ends_with(' ')
        || segment.contains(|c: char| c.is_control() || "<>:\"|?*".contains(c))
        || is_reserved_device(segment)
}

pub(super) fn is_note_name(name: &str) -> bool {
    name.len() > 3 && name.as_bytes()[name.len() - 3..].eq_ignore_ascii_case(b".md")
}

fn parse_segments(raw: &str) -> Result<Vec<String>, VaultError> {
    let unified = raw.trim().replace('\\', "/");
    let has_drive = unified.as_bytes().get(1) == Some(&b':');
    if unified.starts_with('/') || has_drive || unified.split('/').any(|s| s == "..") {
        return Err(VaultError::PathTraversal(raw.into()));
    }
    Ok(unified
        .split('/')
        .filter(|s| !s.is_empty() && *s != ".")
        .map(str::to_owned)
        .collect())
}

/// Turns a caller path into a normalized `a/b/note.md` relative path.
pub(super) fn normalize(raw: &str) -> Result<String, VaultError> {
    let segments = parse_segments(raw)?;
    let name = segments.last().map(String::as_str).unwrap_or_default();
    if !is_note_name(name) || segments.iter().any(|s| is_invalid_segment(s)) {
        return Err(VaultError::InvalidName(raw.into()));
    }
    Ok(segments.join("/"))
}

/// Turns a caller folder path into a normalized `a/b` relative path.
pub(super) fn normalize_folder(raw: &str) -> Result<String, VaultError> {
    let segments = parse_segments(raw)?;
    if segments.is_empty() || segments.iter().any(|s| is_invalid_segment(s)) {
        return Err(VaultError::InvalidName(raw.into()));
    }
    Ok(segments.join("/"))
}

/// Like `normalize_folder`, for folders of notes: a segment ending in `.md` would
/// look like a note in the tree, so it is refused.
pub(super) fn normalize_vault_folder(raw: &str) -> Result<String, VaultError> {
    let folder = normalize_folder(raw)?;
    if folder.split('/').any(is_note_name) {
        return Err(VaultError::InvalidName(raw.into()));
    }
    Ok(folder)
}

/// Joins `relative` to the canonical `root`, rejecting symlinks that escape it.
pub(super) fn resolve(root: &Path, relative: &str) -> Result<PathBuf, VaultError> {
    let full = root.join(relative);
    // The deepest component that exists decides where the path really points.
    let existing = full
        .ancestors()
        .find(|p| fs::symlink_metadata(p).is_ok())
        .unwrap_or(root);
    match fs::canonicalize(existing) {
        Ok(real) if real.starts_with(root) => Ok(full),
        _ => Err(VaultError::PathTraversal(relative.into())),
    }
}
