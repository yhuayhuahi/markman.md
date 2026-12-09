//! Storage and external file-watcher stub (`002-vault-storage-watcher`).
//!
//! Zero-Collision rule: imports ONLY `crate::domain`.

use std::sync::mpsc::Receiver;

use crate::domain::{ExternalChangeEvent, VaultError, VaultNode, VaultStorage};

#[derive(Debug, Default)]
pub struct LocalVaultStorage;

impl VaultStorage for LocalVaultStorage {
    fn open_vault(&mut self, _root_path: &str) -> Result<VaultNode, VaultError> {
        Err(VaultError::VaultNotOpen(
            "storage stub not implemented in 001-core-foundation".into(),
        ))
    }

    fn scan_tree(&self) -> Result<VaultNode, VaultError> {
        Err(VaultError::VaultNotOpen(
            "storage stub not implemented in 001-core-foundation".into(),
        ))
    }

    fn read_note(&self, _relative_path: &str) -> Result<String, VaultError> {
        Err(VaultError::VaultNotOpen(
            "storage stub not implemented in 001-core-foundation".into(),
        ))
    }

    fn save_note(&self, _relative_path: &str, _content: &str) -> Result<(), VaultError> {
        Err(VaultError::VaultNotOpen(
            "storage stub not implemented in 001-core-foundation".into(),
        ))
    }

    fn create_note(&self, _relative_path: &str, _content: &str) -> Result<(), VaultError> {
        Err(VaultError::VaultNotOpen(
            "storage stub not implemented in 001-core-foundation".into(),
        ))
    }

    fn rename_note(&self, _old_path: &str, _new_path: &str) -> Result<(), VaultError> {
        Err(VaultError::VaultNotOpen(
            "storage stub not implemented in 001-core-foundation".into(),
        ))
    }

    fn delete_note(&self, _relative_path: &str) -> Result<(), VaultError> {
        Err(VaultError::VaultNotOpen(
            "storage stub not implemented in 001-core-foundation".into(),
        ))
    }

    fn watch_events(&mut self) -> Result<Receiver<ExternalChangeEvent>, VaultError> {
        Err(VaultError::VaultNotOpen(
            "watcher stub not implemented in 001-core-foundation".into(),
        ))
    }
}
