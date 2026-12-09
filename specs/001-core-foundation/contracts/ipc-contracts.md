# IPC & Frontend Client Contracts (`src-tauri` ↔ `src/services/ipc.ts`)

**Spec**: [../spec.md](../spec.md) | **Mirror Types**: `src/types/contracts.ts`

Every command below is exposed via `#[tauri::command(rename_all = "snake_case")]` in `src-tauri/src/` (≤ 15 effective lines, zero business logic, returning `Result<T, VaultError>`) and mirrored in `src/services/ipc.ts` (initially backed by an in-memory mock provider).

## 1. Commands (8 Frozen Operations)

| Command Name | Parameters (Rust & TS) | Success Return | Possible `VaultError` Codes |
|--------------|------------------------|----------------|-----------------------------|
| `abrir_boveda` | `root_path: string` | `VaultNode` | `NotFound`, `IoError` |
| `leer_nota` | `path: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `IoError` |
| `guardar_nota` | `path: string, content: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `IoError` |
| `crear_nota` | `path: string, content: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `AlreadyExists`, `IoError` |
| `eliminar_nota` | `path: string` | `void` (`()`) | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `IoError` |
| `renombrar_nota` | `old_path: string, new_path: string` | `NoteDocument` | `VaultNotOpen`, `PathTraversal`, `InvalidName`, `NotFound`, `AlreadyExists`, `IoError` |
| `previsualizar_md` | `content: string` | `string` | *(stateless; `""` returns `""`; errors serialized as `VaultError` if ever triggered)* |
| `buscar_notas` | `query: string` | `SearchHit[]` | `VaultNotOpen` |

## 2. Event Channel (`vault-changed`)

- **Event Name**: `"vault-changed"`
- **Payload**: `ExternalChangeEvent`
- **Client Subscription API** (`src/services/ipc.ts`):
  - `subscribeVaultChanged(handler: (event: ExternalChangeEvent) => void): Promise<() => void>`
  - Calling the returned unsubscribe function detaches only that listener without affecting other active subscribers.
  - Mock mode exposes a deterministic helper (e.g., `emitMockVaultChange(event)`) for UI integration and testing.
