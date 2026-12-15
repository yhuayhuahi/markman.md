//! Thin Tauri IPC adapter (`<= 15` effective lines per command, zero business logic).

use std::sync::Mutex;
use std::sync::mpsc::Receiver;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use vault_core::domain::{ExternalChangeEvent, VaultError};
use vault_core::service::VaultService;

pub const VAULT_CHANGED_EVENT: &str = "vault-changed";

pub struct AppState(pub Mutex<VaultService>);

fn lock_error() -> VaultError {
    VaultError::IoError("failed to acquire VaultService lock".into())
}

/// Relays watcher events to the UI. The thread ends when the receiver disconnects,
/// which happens when another vault is opened.
fn forward_vault_events<R: Runtime>(
    app: AppHandle<R>,
    generation: u64,
    events: Receiver<ExternalChangeEvent>,
) {
    std::thread::spawn(move || {
        for event in events {
            let state = app.state::<AppState>();
            let Ok(mut service) = state.0.lock() else { return };
            match service.reconcile_external_change(generation, &event) {
                Ok(true) => {
                    // Queue the event before another command can replace this vault.
                    let _ = app.emit(VAULT_CHANGED_EVENT, event);
                }
                Ok(false) => return,
                Err(error) => eprintln!("Could not process vault change: {error}"),
            }
        }
    });
}

mod commands {
    use tauri::{AppHandle, State};
    use vault_core::domain::{NoteDocument, SearchHit, VaultError, VaultNode};

    use crate::{AppState, forward_vault_events, lock_error};

    #[tauri::command(rename_all = "snake_case")]
    pub fn abrir_boveda(
        app: AppHandle,
        state: State<'_, AppState>,
        root_path: String,
    ) -> Result<VaultNode, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        let tree = svc.open_vault(&root_path)?;
        if let Some((generation, events)) = svc.take_watch_events() {
            forward_vault_events(app, generation, events);
        }
        Ok(tree)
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
