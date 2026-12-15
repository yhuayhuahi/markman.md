# Quickstart & Validation Guide: 001-core-foundation (v2.0 Evolution)

**Spec**: [spec.md](./spec.md) | **Contracts**: [domain-contracts.md](./contracts/domain-contracts.md), [ipc-contracts.md](./contracts/ipc-contracts.md)

## Prerequisites

- **Rust / Cargo**: `1.100.1` (pinned in `rust-toolchain.toml`, Rust Edition `2024`)
- **Node.js**: `26.2.0` LTS (pinned in `.nvmrc` and `package.json`)
- **npm**: `11.x` (bundled with Node 26)
- **Tauri CLI / system libraries** (Linux WebKitGTK / Windows WebView2) for `cargo check` / `tauri` compilation

## Validation Scenarios

### 1. Rust Workspace & Contract Unit Tests (`crates/vault_core` + `src-tauri`)
Verify clean compilation of the workspace (preserving all v1.0 module tests), Zero-Collision module isolation, and serialization round-trips of all 9 DTOs (including `PropertyValue`, `VaultConfig` partial-field defaults, `ThemeDefinition`, `VaultGraphSnapshot`) and all `VaultError` variants:
```bash
cargo test --workspace --offline
```
Expected: All `vault_core` and `src-tauri` tests pass with `0` errors, `crates/vault_core/Cargo.toml` contains no `tauri` dependencies, and all 12 commands in `src-tauri/src/lib.rs` remain ≤ 15 effective lines with zero `panic!`.

### 2. Frontend Type Check, Contract Parity Tests & Build (`src/`)
Verify TypeScript `7.0.2` strict type parity (`src/types/contracts.ts` ↔ `src/services/ipc.ts`), automated mock/parity tests, and Vite `8.4.2` + React `19.3.1` bundle:
```bash
npm run typecheck
npm test
npm run build
```
Expected: `0` TypeScript errors, all `ipc.test.ts` and existing frontend tests pass, and clean Vite production bundle.

### 3. Mock IPC End-to-End Walkthrough (12 Commands + `vault-changed`)
Exercise the mock provider in `src/services/ipc.ts` (verified automatically in `src/services/ipc.test.ts`):
1. Call `leer_nota`, `leer_config`, `guardar_config`, `listar_temas`, and `obtener_grafo` before `abrir_boveda` → all return `VaultError { code: "VaultNotOpen", ... }`.
2. Call `previsualizar_md("")` without open vault → returns `""`.
3. Call `abrir_boveda` → returns realistic `VaultNode` tree.
4. Call `leer_nota` → returns `NoteDocument` with `properties` (`PropertyValue` values), `tags`, `backlinks`, and `broken_links`.
5. Call `leer_config` and `guardar_config` → returns default `VaultConfig` (`layout_widths: { left: 25, center: 50, right: 25 }`, `collapsed_panels: { left: false, right: false }`), persists updates in session, and rejects invalid config values with `InvalidName`.
6. Call `listar_temas` → returns realistic preset `ThemeDefinition[]` with `--mm-*` tokens.
7. Call `obtener_grafo()` (global with tags), `obtener_grafo({ include_tags: false })` (notes only), and `obtener_grafo({ center_path: "index.md", depth: 1 })` (local subgraph) → returns consistent `VaultGraphSnapshot`.
8. Call `crear_nota`, `guardar_nota`, `renombrar_nota`, `buscar_notas`, `eliminar_nota` → enforces `NotFound`, `AlreadyExists`, `PathTraversal`, `InvalidName`, and `Conflict`.
9. Subscribe two listeners to `vault-changed`, emit a mock `ExternalChangeEvent` (`Created` / `Renamed`), unsubscribe one, emit again → only the remaining listener receives the second event.
