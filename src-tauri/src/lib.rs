//! Thin Tauri IPC adapter (`<= 15` effective lines per command, zero business logic).

use std::sync::Mutex;
use std::sync::mpsc::Receiver;
use tauri::{AppHandle, Emitter, Runtime};
use vault_core::domain::{ExternalChangeEvent, VaultError};
use vault_core::service::VaultService;

pub const VAULT_CHANGED_EVENT: &str = "vault-changed";

pub struct AppState(pub Mutex<VaultService>);

fn lock_error() -> VaultError {
    VaultError::IoError("failed to acquire VaultService lock".into())
}

/// Relays watcher events to the UI. The thread ends when the receiver disconnects,
/// which happens when another vault is opened.
pub fn forward_vault_events<R: Runtime>(app: AppHandle<R>, events: Receiver<ExternalChangeEvent>) {
    std::thread::spawn(move || {
        for event in events {
            // Emitting only fails while the app is shutting down.
            let _ = app.emit(VAULT_CHANGED_EVENT, event);
        }
    });
}

mod commands {
    use tauri::State;
    use vault_core::domain::{NoteDocument, SearchHit, VaultError, VaultNode};

    use crate::{lock_error, AppState};

    #[tauri::command(rename_all = "snake_case")]
    pub fn abrir_boveda(
        state: State<'_, AppState>,
        root_path: String,
    ) -> Result<VaultNode, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.open_vault(&root_path)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn leer_nota(
        state: State<'_, AppState>,
        path: String,
    ) -> Result<NoteDocument, VaultError> {
        let svc = state.0.lock().map_err(|_| lock_error())?;
        svc.read_note(&path)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn guardar_nota(
        state: State<'_, AppState>,
        path: String,
        content: String,
        expected_revision: String,
    ) -> Result<NoteDocument, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.save_note(&path, &content, &expected_revision)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn crear_nota(
        state: State<'_, AppState>,
        path: String,
        content: String,
    ) -> Result<NoteDocument, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.create_note(&path, &content)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn eliminar_nota(state: State<'_, AppState>, path: String) -> Result<(), VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.delete_note(&path)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn renombrar_nota(
        state: State<'_, AppState>,
        old_path: String,
        new_path: String,
    ) -> Result<NoteDocument, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.rename_note(&old_path, &new_path)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn previsualizar_md(
        state: State<'_, AppState>,
        content: String,
    ) -> Result<String, VaultError> {
        let svc = state.0.lock().map_err(|_| lock_error())?;
        Ok(svc.preview_markdown(&content))
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn buscar_notas(
        state: State<'_, AppState>,
        query: String,
    ) -> Result<Vec<SearchHit>, VaultError> {
        let svc = state.0.lock().map_err(|_| lock_error())?;
        svc.search_notes(&query)
    }
}

pub use commands::{
    abrir_boveda, buscar_notas, crear_nota, eliminar_nota, guardar_nota, leer_nota,
    previsualizar_md, renombrar_nota,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState(Mutex::new(VaultService::new())))
        .invoke_handler(tauri::generate_handler![
            commands::abrir_boveda,
            commands::leer_nota,
            commands::guardar_nota,
            commands::crear_nota,
            commands::eliminar_nota,
            commands::renombrar_nota,
            commands::previsualizar_md,
            commands::buscar_notas,
        ])
        .run(tauri::generate_context!());
}
