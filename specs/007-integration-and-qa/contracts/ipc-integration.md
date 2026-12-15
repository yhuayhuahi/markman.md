# Contrato Consolidado de Integración IPC — Fase 007

**Feature**: `007-integration-and-qa` · **Fuente canónica**: `crates/vault_core/src/domain.rs` ↔ `src/types/contracts.ts`

Este documento consolida la superficie exacta de los **12 comandos IPC**, el **evento asíncrono `vault-changed`** y el catálogo cerrado de **`VaultError`** validados extremo a extremo en la fase 007. No introduce cambios disruptivos sobre el contrato congelado.

## 1. Comandos IPC (`src-tauri/src/lib.rs`, ≤ 15 líneas efectivas por comando)

| # | Comando Tauri (`snake_case`) | Parámetros | Retorno (`Result<T, VaultError>`) | Garantía verificada en 007 |
|---|------------------------------|------------|-----------------------------------|----------------------------|
| 1 | `abrir_boveda` | `root_path: String` | `VaultNode` | Canonicaliza raíz, excluye `.markman/`, hidrata grafo unificado (enlaces + etiquetas) e índice de búsqueda (texto + etiquetas + propiedades), incrementa `generation` y arranca watcher. |
| 2 | `leer_nota` | `path: String` | `NoteDocument` | Lectura bajo demanda, HTML sanitizado, `revision`, `properties`, `tags`, `backlinks` y `broken_links`. |
| 3 | `guardar_nota` | `path: String`, `content: String`, `expected_revision: String` | `NoteDocument` | Concurrencia optimista (`VaultError::Conflict` ante desajuste), escritura atómica y actualización incremental de grafo + búsqueda. |
| 4 | `crear_nota` | `path: String`, `content: String` | `NoteDocument` | Escritura atómica, repara `broken_links` que resuelvan al nuevo destino, actualiza índices. |
| 5 | `eliminar_nota` | `path: String` | `()` | Elimina en disco y purga del catálogo, grafo y búsqueda; actualiza backlinks/broken_links afectados. |
| 6 | `renombrar_nota` | `old_path: String`, `new_path: String` | `NoteDocument` | Renombra en disco y reindexa bajo la nueva ruta sin perder propiedades ni etiquetas. |
| 7 | `previsualizar_md` | `content: String` | `String` | Renderizado puro a HTML sanitizado (código `` ``` ``/`~~~`, callouts, matemáticas, HTML seguro) sin mutar disco ni índices. |
| 8 | `buscar_notas` | `query: String` | `Vec<SearchHit>` | Búsqueda en RAM sobre texto plano, `#tag` y `prop:valor` de la bóveda activa. |
| 9 | `leer_config` | *(ninguno)* | `VaultConfig` | Lee `.markman/config.json` con fallback seguro a valores por defecto si falta o está corrupto. |
| 10 | `guardar_config` | `config: VaultConfig` | `VaultConfig` | Persiste `.markman/config.json` de forma atómica dentro de `<vault>/.markman/` sin disparar eventos de notas. |
| 11 | `listar_temas` | *(ninguno)* | `Vec<ThemeDefinition>` | Lista presets integrados más temas válidos en `.markman/themes/*.json`. |
| 12 | `obtener_grafo` | `include_tags?: bool`, `center_path?: String`, `depth?: u8` | `VaultGraphSnapshot` | Devuelve snapshot global o local del grafo unificado de notas y etiquetas. |

## 2. Evento Asíncrono (`vault-changed`)

Emitido desde `src-tauri/src/lib.rs` únicamente después de reconciliar el estado en `VaultService` y confirmar que `generation` sigue activa:

```json
{ "kind": "Created", "path": "notes/new.md" }
{ "kind": "Modified", "path": "notes/alpha.md" }
{ "kind": "Deleted", "path": "notes/old.md" }
{ "kind": "Renamed", "old_path": "a.md", "new_path": "b.md" }
```

- Ante error transitorio `VaultError::IoError`, el retransmisor reintenta hasta 3 veces (`50 ms`, `150 ms`, `300 ms`) liberando el lock entre intentos.
- Ante fallo persistente de reconciliación o desbordamiento del watcher, ejecuta `recover_from_disk(generation)` y, si `Ok(true)`, emite un evento coherente `vault-changed` para que la UI refresque su estado sin quedar obsoleta.

## 3. Catálogo Cerrado de Errores (`VaultError`)

Serializado como `{ "code": "<Variant>", "message": "<String>" }`:
- `NotFound`
- `AlreadyExists`
- `PathTraversal`
- `InvalidName`
- `VaultNotOpen`
- `IoError`
- `Conflict`

## 4. Selección de Transporte en Frontend (`src/services/ipc.ts`)

- **Escritorio (Tauri)**: `createTauriIpcClient()` por defecto cuando existe runtime Tauri.
- **Pruebas unitarias / desarrollo aislado**: selección explícita de `MockVaultProvider` manteniendo paridad exacta con los 12 comandos, `VaultError` y `ExternalChangeEvent`.
