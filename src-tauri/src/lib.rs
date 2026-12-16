//! Thin Tauri IPC adapter (`<= 15` effective lines per command, zero business logic).

use std::sync::Mutex;
use std::sync::mpsc::Receiver;
use std::time::Duration;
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
            let result = retry_reconciliation(
                || {
                    let state = app.state::<AppState>();
                    let Ok(mut service) = state.0.lock() else {
                        return Ok(false);
                    };
                    let active = service.reconcile_external_change(generation, &event)?;
                    if active {
                        // Queue the event before another command can replace this vault.
                        let _ = app.emit(VAULT_CHANGED_EVENT, &event);
                    }
                    Ok(active)
                },
                std::thread::sleep,
            );
            match result {
                Ok(true) => {}
                Ok(false) => return,
                Err(error) => {
                    eprintln!("Could not reconcile vault change {event:?}: {error}");
                    let state = app.state::<AppState>();
                    if let Ok(mut service) = state.0.lock() {
                        let _ = recover_after_persistent_error(
                            &mut service,
                            generation,
                            &event,
                            |refresh| {
                                let _ = app.emit(VAULT_CHANGED_EVENT, refresh);
                            },
                        );
                    }
                }
            }
        }
    });
}

fn recover_after_persistent_error(
    service: &mut VaultService,
    generation: u64,
    event: &ExternalChangeEvent,
    emit: impl FnOnce(&ExternalChangeEvent),
) -> Result<bool, VaultError> {
    let active = service.recover_from_disk(generation)?;
    if active {
        emit(event);
    }
    Ok(active)
}

// Keep the event at the head of the queue. The attempt owns the service lock,
// so commands and vault switches can proceed during the wait.
fn retry_reconciliation(
    mut attempt: impl FnMut() -> Result<bool, VaultError>,
    mut wait: impl FnMut(Duration),
) -> Result<bool, VaultError> {
    for delay in [50, 150, 300].map(Duration::from_millis) {
        match attempt() {
            Err(VaultError::IoError(_)) => wait(delay),
            result => return result,
        }
    }
    attempt()
}

mod commands {
    use tauri::{AppHandle, State};
    use vault_core::domain::{
        GraphQuery, NoteDocument, SearchHit, ThemeDefinition, VaultConfig, VaultError,
        VaultGraphSnapshot, VaultNode,
    };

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
    pub fn leer_nota(state: State<'_, AppState>, path: String) -> Result<NoteDocument, VaultError> {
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
    pub fn crear_carpeta(
        state: State<'_, AppState>,
        path: String,
    ) -> Result<VaultNode, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.create_folder(&path)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn renombrar_carpeta(
        state: State<'_, AppState>,
        old_path: String,
        new_path: String,
    ) -> Result<VaultNode, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.rename_folder(&old_path, &new_path)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn eliminar_carpeta(
        state: State<'_, AppState>,
        path: String,
    ) -> Result<VaultNode, VaultError> {
        let mut svc = state.0.lock().map_err(|_| lock_error())?;
        svc.delete_folder(&path)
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

    #[tauri::command(rename_all = "snake_case")]
    pub fn leer_config(state: State<'_, AppState>) -> Result<VaultConfig, VaultError> {
        let svc = state.0.lock().map_err(|_| lock_error())?;
        svc.read_config()
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn guardar_config(
        state: State<'_, AppState>,
        config: VaultConfig,
    ) -> Result<VaultConfig, VaultError> {
        let svc = state.0.lock().map_err(|_| lock_error())?;
        svc.save_config(&config)
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn listar_temas(state: State<'_, AppState>) -> Result<Vec<ThemeDefinition>, VaultError> {
        let svc = state.0.lock().map_err(|_| lock_error())?;
        svc.list_themes()
    }

    #[tauri::command(rename_all = "snake_case")]
    pub fn obtener_grafo(
        state: State<'_, AppState>,
        include_tags: Option<bool>,
        center_path: Option<String>,
        depth: Option<u8>,
    ) -> Result<VaultGraphSnapshot, VaultError> {
        let svc = state.0.lock().map_err(|_| lock_error())?;
        let query = GraphQuery {
            include_tags: include_tags.unwrap_or(true),
            center_path,
            depth: depth.unwrap_or(1),
        };
        svc.get_graph(query)
    }
}

pub use commands::{
    abrir_boveda, buscar_notas, crear_carpeta, crear_nota, eliminar_carpeta, eliminar_nota,
    guardar_config, guardar_nota, leer_config, leer_nota, listar_temas, obtener_grafo,
    previsualizar_md, renombrar_carpeta, renombrar_nota,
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
            commands::crear_carpeta,
            commands::renombrar_carpeta,
            commands::eliminar_carpeta,
            commands::previsualizar_md,
            commands::buscar_notas,
            commands::leer_config,
            commands::guardar_config,
            commands::listar_temas,
            commands::obtener_grafo,
        ])
        .run(tauri::generate_context!());
}

#[cfg(test)]
mod tests {
    use super::{Duration, VaultError, retry_reconciliation};

    #[test]
    fn retries_transient_io_and_stops_after_success() {
        let mut attempts = 0;
        let mut waits = Vec::new();
        let result = retry_reconciliation(
            || {
                attempts += 1;
                if attempts < 3 {
                    return Err(VaultError::IoError("temporarily unreadable".into()));
                }
                Ok(true)
            },
            |delay| waits.push(delay),
        );
        assert_eq!(result, Ok(true));
        assert_eq!(attempts, 3);
        assert_eq!(
            waits,
            [Duration::from_millis(50), Duration::from_millis(150)]
        );
    }

    #[test]
    fn stops_retrying_if_the_vault_session_changes() {
        let mut attempts = 0;
        let result = retry_reconciliation(
            || {
                attempts += 1;
                if attempts == 1 {
                    Err(VaultError::IoError("temporarily unreadable".into()))
                } else {
                    Ok(false)
                }
            },
            |_| {},
        );
        assert_eq!(result, Ok(false));
        assert_eq!(attempts, 2);
    }

    #[test]
    fn bounds_retries_and_does_not_retry_other_errors() {
        let mut waits = Vec::new();
        let error = VaultError::IoError("unreadable".into());
        let result = retry_reconciliation(|| Err(error.clone()), |delay| waits.push(delay));
        assert_eq!(result, Err(error));
        assert_eq!(waits.len(), 3);

        let error = VaultError::PathTraversal("outside.md".into());
        let result = retry_reconciliation(
            || Err(error.clone()),
            |_| panic!("non-transient error was retried"),
        );
        assert_eq!(result, Err(error));
    }

    #[test]
    fn app_state_delegates_without_panic_when_vault_closed() {
        let state = super::AppState(std::sync::Mutex::new(
            vault_core::service::VaultService::new(),
        ));
        let guard = state.0.lock().expect("mutex should not be poisoned");
        let err = guard
            .read_note("index.md")
            .expect_err("closed vault must return VaultNotOpen");
        assert!(matches!(err, VaultError::VaultNotOpen(_)));
    }

    #[test]
    fn recover_after_persistent_error_emits_only_for_active_session() {
        let base = std::env::temp_dir().join(format!(
            "markman_tauri_recover_{}_{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("clock")
                .as_nanos()
        ));
        let vault_a = base.join("vault_a");
        let vault_b = base.join("vault_b");
        std::fs::create_dir_all(&vault_a).expect("create vault_a");
        std::fs::create_dir_all(&vault_b).expect("create vault_b");

        let mut service = vault_core::service::VaultService::new();
        service
            .open_vault(vault_a.to_str().expect("utf8 path A"))
            .expect("open vault A");
        let (gen_a, _events) = service.take_watch_events().expect("watch events A");

        std::fs::write(vault_a.join("ext.md"), "# Ext\n\nrecovered").expect("write ext");
        let event = super::ExternalChangeEvent::Modified {
            path: "ext.md".into(),
        };
        let mut emitted = Vec::new();
        let active = super::recover_after_persistent_error(&mut service, gen_a, &event, |ev| {
            emitted.push(ev.clone());
        })
        .expect("recover active session");
        assert!(active);
        assert_eq!(emitted, vec![event.clone()]);

        // Switch to vault B so gen_a becomes stale; recovery must return false and emit nothing.
        service
            .open_vault(vault_b.to_str().expect("utf8 path B"))
            .expect("open vault B");
        let mut emitted_stale = Vec::new();
        let stale = super::recover_after_persistent_error(&mut service, gen_a, &event, |ev| {
            emitted_stale.push(ev.clone());
        })
        .expect("recover stale session");
        assert!(!stale);
        assert!(emitted_stale.is_empty());

        let _ = std::fs::remove_dir_all(&base);
    }
}
