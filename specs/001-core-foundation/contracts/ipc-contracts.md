# IPC & Frontend Client Contracts (`src-tauri` ↔ `src/services/ipc.ts` — v2.0 Evolution)

**Spec**: [../spec.md](../spec.md) | **Mirror Types**: `src/types/contracts.ts`

Every command below is exposed via `#[tauri::command(rename_all = "snake_case")]` in `src-tauri/src/` (≤ 15 effective lines, zero business logic, returning `Result<T, VaultError>`) and mirrored in `src/services/ipc.ts` (backed by both `MockVaultProvider` and `createTauriIpcClient`).

## 1. Commands (12 Frozen Operations)

| Command Name | Parameters (Rust & TS) | Success Return | Possible `VaultError` Codes |
|--------------|------------------------|----------------|-----------------------------|
| `abrir_boveda` | `root_path: string` | `VaultNode` | `NotFound`, `IoError` |
| `leer_nota` | `path: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `IoError` |
| `guardar_nota` | `path: string, content: string, expected_revision: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `IoError`, `Conflict` |
| `crear_nota` | `path: string, content: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `AlreadyExists`, `IoError` |
| `eliminar_nota` | `path: string` | `void` (`()`) | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `IoError` |
| `renombrar_nota` | `old_path: string, new_path: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `AlreadyExists`, `IoError` |
| `previsualizar_md` | `content: string` | `string` | *(stateless; `""` returns `""`; errors serialized as `VaultError` if ever triggered)* |
| `buscar_notas` | `query: string` | `SearchHit[]` | `VaultNotOpen` |
| `leer_config` | *(none)* | `VaultConfig` | `VaultNotOpen`, `IoError` *(missing or corrupt `.markman/config.json` falls back to default `VaultConfig`)* |
| `guardar_config` | `config: VaultConfig` | `VaultConfig` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `IoError` |
| `listar_temas` | *(none)* | `ThemeDefinition[]` | `VaultNotOpen`, `IoError` *(malformed `.markman/themes/*.json` files are skipped; built-in presets always returned)* |
| `obtener_grafo` | `include_tags?: boolean, center_path?: string, depth?: number` | `VaultGraphSnapshot` | `VaultNotOpen`, `PathTraversal`, `InvalidName` |

### Notes on Semantics
- **Optimistic Concurrency (`guardar_nota`)**: `NoteDocument.revision` is an opaque content revision. Send the last observed revision as `expected_revision`; a mismatch produces `Conflict` without publishing the replacement.
- **Global vs. Local Graph (`obtener_grafo`)**:
  - `include_tags` defaults to `true` when omitted.
  - When `center_path` is omitted (`None` / `undefined`), returns the global vault graph snapshot.
  - When `center_path` is provided, returns the local neighborhood subgraph centered on `center_path` up to `depth` hops (default `1`).

## 2. Event Channel (`vault-changed`)

- **Event Name**: `"vault-changed"`
- **Payload**: `ExternalChangeEvent`
- **Client Subscription API** (`src/services/ipc.ts`):
  - `subscribeVaultChanged(handler: (event: ExternalChangeEvent) => void): Promise<() => void>`
  - Calling the returned unsubscribe function detaches only that listener without affecting other active subscribers.
  - Mock mode exposes a deterministic helper (`emitMockVaultChange(event)`) for UI integration and testing.
