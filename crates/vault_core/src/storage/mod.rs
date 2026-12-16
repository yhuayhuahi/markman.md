//! Local vault storage and external file watching (`002-vault-storage-watcher`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

mod config;
mod paths;
mod scan;
#[cfg(test)]
mod tests;
mod watcher;

use std::fs::{self, File, OpenOptions};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::Receiver;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use notify::RecommendedWatcher;

use crate::domain::{
    ExternalChangeEvent, ThemeDefinition, VaultConfig, VaultError, VaultNode, VaultStorage,
};
use paths::{io_error, is_note_name, normalize, normalize_vault_folder, resolve};
use scan::{Snapshot, Stamp};

#[derive(Debug)]
struct Vault {
    root: PathBuf,
    name: String,
    /// Last state seen or written by the app; shared with the watcher thread.
    known: Arc<Mutex<Snapshot>>,
}

impl Vault {
    fn lock(&self) -> MutexGuard<'_, Snapshot> {
        self.known.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn resolve(&self, raw: &str) -> Result<(String, PathBuf), VaultError> {
        let relative = normalize(raw)?;
        let full = resolve(&self.root, &relative)?;
        Ok((relative, full))
    }

    /// Like `resolve`, but the note must already exist.
    fn existing(&self, raw: &str) -> Result<(String, PathBuf), VaultError> {
        let (relative, full) = self.resolve(raw)?;
        if !full.is_file() {
            return Err(VaultError::NotFound(relative));
        }
        Ok((relative, full))
    }

    /// Like `resolve`, for a folder that must already exist (symlinks do not count).
    fn existing_folder(&self, raw: &str) -> Result<(String, PathBuf), VaultError> {
        let relative = normalize_vault_folder(raw)?;
        let full = resolve(&self.root, &relative)?;
        match fs::symlink_metadata(&full) {
            Ok(metadata) if metadata.is_dir() => Ok((relative, full)),
            _ => Err(VaultError::NotFound(relative)),
        }
    }

    /// Records a note the app just wrote, including any folders created for it.
    fn remember(&self, known: &mut Snapshot, relative: &str, full: &Path) {
        for (end, _) in relative.match_indices('/') {
            known.insert(relative[..end].to_string(), None);
        }
        if let Ok(metadata) = fs::metadata(full) {
            known.insert(relative.to_string(), Some(Stamp::of(&metadata)));
        }
    }
}

#[derive(Debug, Default)]
pub struct LocalVaultStorage {
    vault: Option<Vault>,
    watcher: Option<RecommendedWatcher>,
}

impl LocalVaultStorage {
    pub(crate) fn normalized_note_path(&self, raw: &str) -> Result<String, VaultError> {
        self.vault()?.resolve(raw).map(|(relative, _)| relative)
    }

    pub(crate) fn normalized_folder_path(&self, raw: &str) -> Result<String, VaultError> {
        let vault = self.vault()?;
        let relative = normalize_vault_folder(raw)?;
        resolve(&vault.root, &relative)?;
        Ok(relative)
    }

    pub(crate) fn save_note_if_current(
        &self,
        relative_path: &str,
        content: &str,
        expected_revision: &str,
    ) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let (relative, full) = vault.existing(relative_path)?;
        let mut known = vault.lock();
        let mut conflict = false;
        let result = write_atomically(&full, content, |from, to| {
            replace_note(from, to, || {
                // Recheck the revision before every attempt to publish.
                if note_revision(&fs::read_to_string(to)?) != expected_revision {
                    conflict = true;
                    return Err(io::Error::other("note revision changed"));
                }
                Ok(())
            })
        });
        if conflict {
            return Err(VaultError::Conflict(relative));
        }
        result.map_err(|error| io_error(&relative, &error))?;
        vault.remember(&mut known, &relative, &full);
        Ok(())
    }

    fn vault(&self) -> Result<&Vault, VaultError> {
        self.vault
            .as_ref()
            .ok_or_else(|| VaultError::VaultNotOpen("No vault is currently open".into()))
    }
}

pub(crate) fn note_revision(content: &str) -> String {
    let mut hasher = DefaultHasher::new();
    content.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

/// An open Windows handle can temporarily deny an atomic replacement.
fn replace_note(from: &Path, to: &Path, mut validate: impl FnMut() -> io::Result<()>) -> io::Result<()> {
    for delay in [10, 25, 50] {
        validate()?;
        match fs::rename(from, to) {
            Err(error) if cfg!(windows) && matches!(error.raw_os_error(), Some(5 | 32 | 33)) => {
                std::thread::sleep(std::time::Duration::from_millis(delay));
            }
            result => return result,
        }
    }
    validate()?;
    fs::rename(from, to)
}

/// Writes and syncs a hidden sibling of `target`, then lets `publish` move it.
fn write_atomically(
    target: &Path,
    content: &str,
    publish: impl FnOnce(&Path, &Path) -> io::Result<()>,
) -> io::Result<()> {
    static SEQUENCE: AtomicU64 = AtomicU64::new(0);
    let parent = target.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let number = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temporary = parent.join(format!(".markman-{}-{number}.tmp", std::process::id()));

    let result = (|| {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(content.as_bytes())?;
        #[cfg(unix)]
        if let Ok(metadata) = fs::metadata(target) {
            file.set_permissions(metadata.permissions())?;
        }
        file.sync_all()?;
        drop(file);
        publish(&temporary, target)
    })();
    // A no-op after a successful rename.
    let _ = fs::remove_file(&temporary);
    // Persists the directory entry; not every platform allows opening a folder.
    if let Ok(directory) = File::open(parent) {
        let _ = directory.sync_all();
    }
    result
}

/// Fails unless `folder` holds only visible notes and folders, so that deleting it
/// can never destroy images, attachments, hidden files or symlinks.
fn ensure_only_notes(folder: &Path, relative: &str) -> Result<(), VaultError> {
    let refuse = |entry: &str| {
        VaultError::IoError(format!(
            "{relative}: folder contains something that is not a note: {entry}"
        ))
    };
    let mut pending = vec![folder.to_path_buf()];
    while let Some(directory) = pending.pop() {
        for entry in fs::read_dir(&directory).map_err(|e| io_error(relative, &e))? {
            let entry = entry.map_err(|e| io_error(relative, &e))?;
            let name = entry.file_name().to_string_lossy().into_owned();
            let kind = entry.file_type().map_err(|e| io_error(relative, &e))?;
            let visible = !name.starts_with('.') && !kind.is_symlink();
            if visible && kind.is_dir() {
                pending.push(entry.path());
            } else if !(visible && kind.is_file() && is_note_name(&name)) {
                return Err(refuse(&name));
            }
        }
    }
    Ok(())
}

/// Forgets `folder` and everything under it.
fn forget_folder(known: &mut Snapshot, folder: &str) {
    let inside = format!("{folder}/");
    known.retain(|path, _| path != folder && !path.starts_with(&inside));
}

/// Returns `true` when `from` and `to` resolve to the same physical file on disk.
fn is_same_file(from: &Path, to: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        matches!(
            (fs::symlink_metadata(from), fs::symlink_metadata(to)),
            (Ok(a), Ok(b)) if a.dev() == b.dev() && a.ino() == b.ino()
        )
    }
    #[cfg(not(unix))]
    {
        matches!(
            (fs::canonicalize(from), fs::canonicalize(to)),
            (Ok(a), Ok(b)) if a == b
        )
    }
}

/// Moves `from` to `to` failing if `to` exists, where the filesystem allows it.
fn publish_new(from: &Path, to: &Path) -> io::Result<()> {
    match fs::hard_link(from, to) {
        Err(error) if error.kind() != io::ErrorKind::AlreadyExists && !to.exists() => {
            fs::rename(from, to)
        }
        result => result,
    }
}

impl VaultStorage for LocalVaultStorage {
    fn open_vault(&mut self, root_path: &str) -> Result<VaultNode, VaultError> {
        if root_path.trim().is_empty() {
            return Err(VaultError::NotFound("Vault path is empty".into()));
        }
        let root = fs::canonicalize(root_path).map_err(|e| io_error(root_path, &e))?;
        if !root.is_dir() {
            return Err(VaultError::IoError(format!("{root_path}: not a folder")));
        }
        let name = root
            .file_name()
            .map_or_else(|| "vault".into(), |n| n.to_string_lossy().into_owned());
        let entries = scan::snapshot(&root).map_err(|e| io_error(root_path, &e))?;
        let tree = scan::tree(name.clone(), &entries);
        // Stops watching the previous vault before switching.
        self.watcher = None;
        self.vault = Some(Vault {
            root,
            name,
            known: Arc::new(Mutex::new(entries)),
        });
        Ok(tree)
    }

    /// Does not touch the watcher baseline, so pending external events survive.
    fn scan_tree(&self) -> Result<VaultNode, VaultError> {
        let vault = self.vault()?;
        let entries = scan::snapshot(&vault.root).map_err(|e| io_error(&vault.name, &e))?;
        Ok(scan::tree(vault.name.clone(), &entries))
    }

    fn read_note(&self, relative_path: &str) -> Result<String, VaultError> {
        let (relative, full) = self.vault()?.existing(relative_path)?;
        fs::read_to_string(full).map_err(|e| io_error(&relative, &e))
    }

    fn save_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let (relative, full) = vault.existing(relative_path)?;
        let mut known = vault.lock();
        write_atomically(&full, content, |from, to| replace_note(from, to, || Ok(())))
            .map_err(|e| io_error(&relative, &e))?;
        vault.remember(&mut known, &relative, &full);
        Ok(())
    }

    fn create_note(&self, relative_path: &str, content: &str) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let (relative, full) = vault.resolve(relative_path)?;
        let mut known = vault.lock();
        if fs::symlink_metadata(&full).is_ok() {
            return Err(VaultError::AlreadyExists(relative));
        }
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).map_err(|e| io_error(&relative, &e))?;
        }
        write_atomically(&full, content, publish_new).map_err(|e| io_error(&relative, &e))?;
        vault.remember(&mut known, &relative, &full);
        Ok(())
    }

    fn rename_note(&self, old_path: &str, new_path: &str) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let (old, from) = vault.existing(old_path)?;
        let (new, to) = vault.resolve(new_path)?;
        let mut known = vault.lock();
        // On case-insensitive filesystems a case-only rename targets the same physical file.
        let case_only = old.to_lowercase() == new.to_lowercase() && old != new;
        if fs::symlink_metadata(&to).is_ok() && !(case_only && is_same_file(&from, &to)) {
            return Err(VaultError::AlreadyExists(new));
        }
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent).map_err(|e| io_error(&new, &e))?;
        }
        fs::rename(&from, &to).map_err(|e| io_error(&old, &e))?;
        known.remove(&old);
        vault.remember(&mut known, &new, &to);
        Ok(())
    }

    fn delete_note(&self, relative_path: &str) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let (relative, full) = vault.existing(relative_path)?;
        let mut known = vault.lock();
        fs::remove_file(full).map_err(|e| io_error(&relative, &e))?;
        known.remove(&relative);
        Ok(())
    }

    /// Replaces any previous watcher; the old receiver disconnects.
    fn watch_events(&mut self) -> Result<Receiver<ExternalChangeEvent>, VaultError> {
        let vault = self.vault()?;
        let (watcher, receiver) = watcher::start(vault.root.clone(), Arc::clone(&vault.known))?;
        self.watcher = Some(watcher);
        Ok(receiver)
    }

    fn create_folder(&self, relative_path: &str) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let relative = normalize_vault_folder(relative_path)?;
        let full = resolve(&vault.root, &relative)?;
        let mut known = vault.lock();
        if fs::symlink_metadata(&full).is_ok() {
            return Err(VaultError::AlreadyExists(relative));
        }
        fs::create_dir_all(&full).map_err(|e| io_error(&relative, &e))?;
        for (end, _) in relative.match_indices('/') {
            known.insert(relative[..end].to_string(), None);
        }
        known.insert(relative, None);
        Ok(())
    }

    fn rename_folder(&self, old_path: &str, new_path: &str) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let (old, from) = vault.existing_folder(old_path)?;
        let new = normalize_vault_folder(new_path)?;
        let to = resolve(&vault.root, &new)?;
        if new == old {
            return Err(VaultError::AlreadyExists(new));
        }
        if new.starts_with(&format!("{old}/")) {
            return Err(VaultError::InvalidName(format!(
                "{new}: a folder cannot be moved into itself"
            )));
        }
        let mut known = vault.lock();
        // On case-insensitive filesystems a case-only rename targets the same folder.
        let case_only = old.to_lowercase() == new.to_lowercase();
        if fs::symlink_metadata(&to).is_ok() && !(case_only && is_same_file(&from, &to)) {
            return Err(VaultError::AlreadyExists(new));
        }
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent).map_err(|e| io_error(&new, &e))?;
        }
        fs::rename(&from, &to).map_err(|e| io_error(&old, &e))?;
        // Only this subtree changes; the rest of the baseline keeps its pending diffs.
        forget_folder(&mut known, &old);
        for (end, _) in new.match_indices('/') {
            known.insert(new[..end].to_string(), None);
        }
        known.insert(new.clone(), None);
        known.extend(scan::snapshot_dir(&to, &new).unwrap_or_default());
        Ok(())
    }

    fn delete_folder(&self, relative_path: &str) -> Result<(), VaultError> {
        let vault = self.vault()?;
        let (relative, full) = vault.existing_folder(relative_path)?;
        let mut known = vault.lock();
        ensure_only_notes(&full, &relative)?;
        fs::remove_dir_all(&full).map_err(|e| io_error(&relative, &e))?;
        forget_folder(&mut known, &relative);
        Ok(())
    }

    fn read_config(&self) -> Result<VaultConfig, VaultError> {
        let vault = self.vault()?;
        config::read_config(&vault.root)
    }

    fn save_config(&self, config: &VaultConfig) -> Result<VaultConfig, VaultError> {
        let vault = self.vault()?;
        config::save_config(&vault.root, config)
    }

    fn list_themes(&self) -> Result<Vec<ThemeDefinition>, VaultError> {
        let vault = self.vault()?;
        config::list_themes(&vault.root)
    }
}
