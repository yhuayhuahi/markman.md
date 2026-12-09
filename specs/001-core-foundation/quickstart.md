# Quickstart & Validation Guide: 001-core-foundation

**Spec**: [spec.md](./spec.md) | **Contracts**: [domain-contracts.md](./contracts/domain-contracts.md), [ipc-contracts.md](./contracts/ipc-contracts.md)

## Prerequisites

- **Rust / Cargo**: `1.100.1` (pinned in `rust-toolchain.toml`, Rust Edition `2024`)
- **Node.js**: `26.2.0` LTS (pinned in `.nvmrc` and `package.json`)
- **npm**: `11.x` (bundled with Node 26)
- **Tauri CLI / system libraries** (Linux WebKitGTK / Windows WebView2) for `cargo check` / `tauri` compilation

## Validation Scenarios

### 1. Rust Workspace & Contract Unit Tests (`crates/vault_core` + `src-tauri`)
Verify clean compilation of the workspace, Zero-Collision module isolation, and serialization round-trips of all DTOs and `VaultError` variants:
```bash
cargo test --workspace
```
Expected: All `vault_core` domain contract tests pass with `0` warnings/errors, `crates/vault_core/Cargo.toml` contains no `tauri` dependencies, and `src-tauri` compiles cleanly with ≤ 15-line stub commands.

### 2. Frontend Type Check & Build (`src/`)
Verify TypeScript `7.0.2` strict type parity (`src/types/contracts.ts` ↔ `src/services/ipc.ts`) and Vite `8.4.2` + React `19.3.1` bundle:
```bash
npm install
npm run typecheck
npm run build
```
Expected: `0` TypeScript errors and clean Vite production bundle.

### 3. Mock IPC End-to-End Walkthrough
Exercise the mock provider in `src/services/ipc.ts` (via automated unit/contract tests):
1. Call `leer_nota` before `abrir_boveda` → returns `VaultError { code: "VaultNotOpen", ... }`.
2. Call `previsualizar_md("")` without open vault → returns `""`.
3. Call `abrir_boveda` → returns realistic `VaultNode` tree.
4. Call `leer_nota`, `crear_nota`, `guardar_nota`, `renombrar_nota`, `buscar_notas`, `eliminar_nota`:
   - `guardar_nota` on a non-existent path → always returns `VaultError { code: "NotFound", ... }`.
   - Path traversal (`../secret.md`) → returns `VaultError { code: "PathTraversal", ... }`.
   - Invalid name (`""`, `"no_ext"`) → returns `VaultError { code: "InvalidName", ... }`.
5. Subscribe two listeners to `vault-changed`, emit a mock `ExternalChangeEvent` (`Created` / `Renamed`), unsubscribe one, emit again → only the remaining listener receives the second event.
