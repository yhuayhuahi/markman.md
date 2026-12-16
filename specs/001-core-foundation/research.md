# Research & Architectural Decisions: 001-core-foundation (v2.0 Evolution)

**Date**: 2026-12-15 (original: 2026-12-09) | **Spec**: [spec.md](./spec.md)

## 1. Toolchain & Stack Scoping for `001-core-foundation`

- **Decision**: Maintain the pinned base toolchain (`Rust / Cargo 1.100.1` Edition 2024 via `rust-toolchain.toml`, `Node.js 26.2.0 LTS` via `.nvmrc` and `package.json`, `React 19.3.1` + `Vite 8.4.2` + `TypeScript 7.0.2`, `Tauri 2.13.0` without `tauri-plugin-fs`, `serde 1`, `serde_json 1`, `thiserror 2`), keeping `crates/vault_core` free of Tauri/UI/HTTP dependencies.
- **Rationale**:
  - `FR-014` forbids implementing new v2.0 business logic in `001-core-foundation`. Any new v2.0 dependencies (e.g., YAML parsing in `003`, CodeMirror 6 / Mermaid / KaTeX in `005`) belong exclusively to their owning downstream features.
  - `tauri-plugin-fs` remains strictly excluded across the entire repository to enforce Constitution Principles I and IV.
- **Alternatives considered**:
  - Adding `serde_yaml` or frontend editor libraries during `001`: rejected to prevent premature coupling and keep Phase 1 strictly focused on frozen contracts and mocks.

## 2. Serialization Format for `VaultError` and `ExternalChangeEvent`

- **Decision**:
  - Keep `VaultError` serialized with `#[serde(tag = "code", content = "message")]` so every variant produces `{ "code": "<Variant>", "message": "<details>" }`.
  - Keep `ExternalChangeEvent` serialized with `#[serde(tag = "kind")]` producing `{ "kind": "Created" | "Modified" | "Deleted", "path": string }` and `{ "kind": "Renamed", "old_path": string, "new_path": string }`.
  - Preserve the existing `VaultError::Conflict` variant (introduced in v1.0 feature `007`) and add **zero** new error variants for v2.0.
- **Rationale**:
  - Preserves 100 % backward compatibility with v1.0 callers and tests while satisfying the clarification that `.markman/config.json` corruption falls back safely to defaults and write/validation errors reuse `IoError`, `PathTraversal`, or `InvalidName`.
- **Alternatives considered**:
  - Adding a 7th/8th `InvalidConfig` variant: rejected in clarification (2026-12-15) to keep the error catalog stable across `001`–`007`.

## 3. Tauri v2 IPC Parameter Naming & Thin Adapter Pattern

- **Decision**:
  - Keep all 12 `#[tauri::command(rename_all = "snake_case")]` functions in `src-tauri/src/` as pure delegation wrappers (≤ 15 effective lines, zero business logic, zero `panic!`) returning `Result<T, VaultError>`.
  - Expose the 4 new v2.0 commands (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) with exact `snake_case` parameter names matching `src/services/ipc.ts`.
- **Rationale**:
  - Explicit `snake_case` prevents silent argument mismatch when toggling between `MockVaultProvider` and `createTauriIpcClient`.
- **Alternatives considered**:
  - Default `camelCase` JS ↔ `snake_case` Rust implicit mapping: rejected due to inconsistency with existing v1.0 commands (`root_path`, `old_path`, `new_path`, `expected_revision`).

## 4. `VaultStorage` Event Stream Abstraction Without Tauri Coupling

- **Decision**: Keep `VaultStorage` in `crates/vault_core/src/domain.rs` using only `std` + `domain.rs` types (`std::sync::mpsc::Receiver<ExternalChangeEvent>`), with zero `tauri` or `tokio` types.
- **Rationale**:
  - Enforces Constitution Principles I and II (`crates/vault_core` has zero Tauri dependencies).
- **Alternatives considered**:
  - Introducing `tokio` channels in `domain.rs`: rejected to keep `vault_core` runtime-agnostic.

## 5. Mock Provider Architecture in `src/services/ipc.ts`

- **Decision**: Extend `MockVaultProvider` and `createTauriIpcClient` in `src/services/ipc.ts` to cover all 12 commands (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo` in addition to the 8 v1.0 commands) with realistic in-session fixtures (notes with YAML frontmatter `properties`, `#tags`, `[[wikilinks]]`, backlinks, broken links, default `VaultConfig`, preset `ThemeDefinition[]`, and unified `VaultGraphSnapshot` supporting global and local queries).
- **Rationale**:
  - Unblocks `005` and `006` UI development and automated testing in parallel before `002`–`004` implement real v2.0 backend logic.
- **Alternatives considered**:
  - Leaving the 4 new commands unmocked until `007`: rejected because `SC-002` requires 100 % of the 12 commands to execute cleanly in mock mode.

## 6. `PropertyValue` Closed Untagged Enum for Frontmatter Properties

- **Decision**: Model `NoteDocument.properties` as `BTreeMap<String, PropertyValue>` in Rust (`Record<string, PropertyValue>` in TypeScript), where `PropertyValue` is a closed untagged enum (`#[serde(untagged)]`) with 4 variants: `Bool(bool)`, `Number(f64)`, `String(String)`, and `List(Vec<String>)`.
- **Rationale**:
  - `#[serde(untagged)]` serializes directly as native JSON primitives/arrays (`true`, `42`, `"draft"`, `["rust", "sdd"]`), producing a 1:1 wire match with TypeScript `string | number | boolean | string[]` without wrapper objects.
  - `BTreeMap` guarantees deterministic key ordering for JSON serialization tests and golden parity fixtures.
  - `Bool` and `Number` variants are ordered before `String` in the enum so untagged deserialization matches JSON booleans and numbers accurately before strings.
- **Alternatives considered**:
  - `serde_json::Value` (`unknown` in TS): rejected in clarification (2026-12-15) because arbitrary nested objects complicate `prop:valor` search indexing (`004`) and UI property rendering (`005`).
  - `BTreeMap<String, String>`: rejected because it loses YAML lists and booleans.

## 7. `VaultConfig` Tolerant Deserialization & `ThemeDefinition` Schema

- **Decision**:
  - Define `VaultConfig` with `#[serde(default)]` and explicit default constructors (`font_family: "Inter, system-ui, sans-serif"`, `font_size: 16`, `theme_id: "one-dark-pro"`, `layout_widths: { left: 25, center: 50, right: 25 }`, `collapsed_panels: { left: false, right: false }`, `daily_notes_folder: "diario"`, `templates_folder: "templates"`).
  - Define `ThemeDefinition` with `id: String`, `name: String`, `mode: ThemeMode` (`"dark" | "light"`), and `tokens: BTreeMap<String, String>` (CSS custom properties `--mm-*`).
- **Rationale**:
  - `#[serde(default)]` satisfies the clarification that partial `.markman/config.json` files seamlessly fill missing fields with safe defaults without failing deserialization.
- **Alternatives considered**:
  - Tuple `[u8; 3]` for `layout_widths` with strict full-object deserialization: rejected in clarification (2026-12-15) for lower human readability and fragility on future config additions.

## 8. Unified `VaultGraphSnapshot` & `GraphQuery` for Global and Local Graph

- **Decision**:
  - Define `GraphNode { id, label, kind: "note" | "tag", degree }`, `GraphEdge { source, target, kind: "wikilink" | "tag" }`, `VaultGraphSnapshot { nodes, edges }`, and `GraphQuery { include_tags: bool, center_path: Option<String>, depth: u8 }` (with defaults `include_tags = true`, `center_path = None`, `depth = 1`).
  - Expose a single IPC command `obtener_grafo(include_tags?: boolean, center_path?: string, depth?: number)` returning `VaultGraphSnapshot`.
- **Rationale**:
  - Serves both the Global Graph tab (`center_path: undefined`) and the right-panel Local Graph (`center_path: activeNotePath, depth: 1`) through one frozen IPC command (keeping the contract at exactly 12 commands).
- **Alternatives considered**:
  - Two separate commands (`obtener_grafo_global`, `obtener_grafo_local`): rejected in clarification (2026-12-15) to avoid inflating the IPC surface.

## 9. Non-Breaking v2.0 Trait Evolution Over Existing v1.0 Modules

- **Decision**:
  - Provide default stub implementations directly on the new v2.0 trait methods in `domain.rs` (`VaultStorage::read_config`, `save_config`, `list_themes`; `WikiLinkParser::extract_properties`, `extract_tags`; `LinkGraph::upsert_note_tags`, `snapshot`), and initialize `properties: BTreeMap::new()` / `tags: Vec::new()` in existing v1.0 `NoteDocument` constructors (`service.rs` and tests) without altering any v1.0 behavior.
  - Add thin `VaultService` stub methods (`read_config`, `save_config`, `list_themes`, `get_graph`) and thin `src-tauri` command wrappers (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) delegating to them, returning controlled `VaultError::VaultNotOpen` when no vault is open and safe stub values when open until Phases 2–4 & 7 wire real logic.
- **Rationale**:
  - Directly satisfies `FR-014` and `SC-004` (clarified 2026-12-15): preserves 100 % of v1.0 functionality while keeping `cargo test --workspace`, `npm run typecheck`, `npm test`, and `npm run build` green at the end of Phase 1.
- **Alternatives considered**:
  - Making new trait methods required with no defaults: rejected because it would force touching all v1.0 module files prematurely or leaving the workspace uncompilable between phases.
