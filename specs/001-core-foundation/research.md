# Research & Architectural Decisions: 001-core-foundation

**Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

## 1. Toolchain & Stack Scoping for `001-core-foundation`

- **Decision**: Adopt the pinned base toolchain in `001-core-foundation` (`Rust / Cargo 1.100.1` Edition 2024 via `rust-toolchain.toml`, `Node.js 26.2.0 LTS` via `.nvmrc` and `package.json`, `React 19.3.1` + `Vite 8.4.2` + `TypeScript 7.0.2`, `Tauri 2.13.0` without `tauri-plugin-fs`, `serde 1`, `thiserror 2`), while deferring feature-specific implementation crates to their owning specs.
- **Rationale**:
  - `001-core-foundation` creates the root Cargo workspace, `src-tauri` shell, and `src/` frontend entry point, so toolchain pins and shared contract crates (`serde 1`, `thiserror 2`) must be established here.
  - `FR-014` forbids implementing real business logic in `001`. Therefore, `notify 9.0.0`, `walkdir 2`, and `tempfile 3.27` belong to `002-vault-storage-watcher`; `pulldown-cmark 0.13.6` and `ammonia 4.2.5` belong to `003-markdown-and-links`; and `tauri-plugin-dialog 2.9.0` belongs to `006-tauri-ipc-shell` (native folder picker).
  - `tauri-plugin-fs` is explicitly excluded across the entire repository to enforce Constitution Principles I and IV (all disk I/O, atomic writes, and path-traversal guards live exclusively in `crates/vault_core/src/storage/`).
- **Alternatives considered**:
  - Adding all downstream crates (`notify`, `pulldown-cmark`, `ammonia`) to `crates/vault_core/Cargo.toml` in `001`: rejected because it adds unused compile dependencies during contract foundation and invites accidental implementation leakage violating `FR-014`.

## 2. Serialization Format for `VaultError` and `ExternalChangeEvent`

- **Decision**:
  - Serialize `VaultError` with `#[serde(tag = "code", content = "message")]` so every variant produces `{ "code": "<Variant>", "message": "<details>" }`.
  - Serialize `ExternalChangeEvent` with `#[serde(tag = "kind")]` (adjacently or internally tagged struct variants) producing `{ "kind": "Created" | "Modified" | "Deleted", "path": string }` and `{ "kind": "Renamed", "old_path": string, "new_path": string }`.
- **Rationale**:
  - Matches the `001-core-foundation` clarifications (`{ code, message }` for all `VaultError` variants and dual-path `Renamed { old_path, new_path }`).
  - Produces clean, ergonomic discriminated unions in TypeScript (`src/types/contracts.ts`) without nested wrapper keys, and works out-of-the-box with Tauri v2 command error serialization (`Result<T, VaultError>`).
- **Alternatives considered**:
  - Default externally-tagged serde enum (`{"NotFound": "..."}`): rejected because TypeScript consumers would need 6 optional keys instead of a uniform `{ code, message }` interface.

## 3. Tauri v2 IPC Parameter Naming & Thin Adapter Pattern

- **Decision**:
  - Keep `#[tauri::command]` functions in `src-tauri/src/` as pure 1-to-5 line delegation wrappers (well under the 15-line constitutional ceiling) returning `Result<T, VaultError>`.
  - Align command parameter names explicitly (using `snake_case` in TypeScript `invoke()` payloads or `#[tauri::command(rename_all = "snake_case")]` in Rust) so `old_path`, `new_path`, and `root_path` map identically across `001` mocks and `006` real IPC.
- **Rationale**:
  - By default, Tauri v2 expects `camelCase` keys from JS `invoke()` and converts them to `snake_case` Rust parameters. Using explicit `rename_all = "snake_case"` (or documented matching keys) prevents silent deserialization failures when switching `src/services/ipc.ts` from mock mode to Tauri mode in `006`.
- **Alternatives considered**:
  - Mixing `camelCase` in TS and `snake_case` in Rust without explicit mapping: rejected due to runtime IPC argument mismatch risk during `006` integration.

## 4. `VaultStorage` Event Stream Abstraction Without Tauri Coupling

- **Decision**: Define the `VaultStorage` trait in `crates/vault_core/src/domain.rs` using only `std` + `domain.rs` types (e.g., `std::sync::mpsc::Receiver<ExternalChangeEvent>` or an equivalent pure Rust callback/channel), with zero `tauri` or `tokio` types in `domain.rs`.
- **Rationale**:
  - Enforces Constitution Principles I and II (`crates/vault_core` has zero Tauri dependencies).
  - Keeps `src-tauri` free to bridge the `Receiver` onto Tauri's `AppHandle::emit("vault-changed", event)` in `006` without leaking runtime types into the domain contract.
- **Alternatives considered**:
  - Using `tokio::sync::broadcast` in `domain.rs`: rejected to avoid forcing an async runtime dependency into pure `vault_core` contracts during `001`.

## 5. Mock Provider Architecture in `src/services/ipc.ts`

- **Decision**: Implement `src/services/ipc.ts` with a clean provider interface and in-memory session state initialized from a realistic fixture vault (folders, interconnected `[[wikilinks]]`, backlinks, at least one broken link, and search snippets), enforcing all error rules (`VaultNotOpen`, `PathTraversal`, `InvalidName`, `AlreadyExists`, `NotFound` including `guardar_nota` on missing notes).
- **Rationale**:
  - Enables `005-ui-editor-views` and `006-tauri-ipc-shell` UI components to build and test full interactive flows immediately against `ipc.ts`, with a single toggle point to swap in Tauri `invoke()`/`listen()` later without touching UI components.
- **Alternatives considered**:
  - Stateless static mocks: rejected because `001` acceptance scenarios require in-session mutations (`crear_nota`, `guardar_nota`, `renombrar_nota`, `eliminar_nota`) to persist across subsequent reads and searches within the active session.
