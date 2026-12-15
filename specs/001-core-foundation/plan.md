# Implementation Plan: Fundación del Núcleo y Contratos Congelados (`001-core-foundation` — v2.0 Evolution)

**Branch**: `v2-evolution` (feature directory: `001-core-foundation`) | **Date**: 2026-12-15 (original: 2026-12-09) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-core-foundation/spec.md` (aligned with Constitution `v2.0.0` and `plan-evolucion-sdd.md`)

## Summary

Evolve the frozen domain and IPC contracts (`crates/vault_core/src/domain.rs`, `src/types/contracts.ts`, `src/services/ipc.ts`, and thin `src-tauri` command stubs) to support `markman.md` v2.0: local `.markman/` configuration and JSON themes (`VaultConfig`, `ThemeDefinition`), YAML frontmatter properties (`PropertyValue`) and `#tags` on `NoteDocument`, and the unified note+tag graph (`VaultGraphSnapshot`, `GraphNode`, `GraphEdge`, `GraphQuery`), expanding the frozen IPC contract from 8 to 12 commands (`+ leer_config, guardar_config, listar_temas, obtener_grafo`). Per `FR-014` (clarified 2026-12-15), all existing v1.0 module logic is preserved intact while new v2.0 trait methods and command wrappers use minimal default stubs so the entire workspace compiles and passes all tests before Phases 2–7 (`002`–`007`) implement real v2.0 business logic.

## Technical Context

**Language/Version**: Rust / Cargo `1.100.1` (pinned in `rust-toolchain.toml`, Edition `2024`); Node.js `26.2.0` LTS (pinned in `.nvmrc` and `package.json`); TypeScript `7.0.2`
**Primary Dependencies**:
- **Contract foundation (`001-core-foundation`)**: `serde 1` (derive), `serde_json 1`, `thiserror 2` (in `crates/vault_core`, zero Tauri/UI/HTTP deps); `tauri 2.13.0` + `tauri-build 2` (in `src-tauri`, explicitly **no** `tauri-plugin-fs`); `react 19.3.1`, `react-dom 19.3.1`, `vite 8.4.2` (in `src/`)
- **Existing v1.0 crates preserved untouched in `001`**: `notify`, `walkdir`, `tempfile` (`002`); `pulldown-cmark`, `ammonia` (`003`); `tauri-plugin-dialog` (`006`)
- **Deferred to downstream v2.0 specs (NOT added in `001` per `FR-014`)**: YAML frontmatter/highlighting helpers (`003`), CodeMirror 6 / Mermaid / KaTeX (`005`)
**Storage**: No new disk I/O in `001-core-foundation` (`.markman/` atomic persistence deferred to `002`; stateful in-memory session mock in `src/services/ipc.ts` extended for all 12 commands)
**Testing**: `cargo test --workspace --offline` (Rust contract, round-trip, default-deserialization, and existing v1.0 tests); `npm run typecheck` (`tsc --noEmit`) & `npm test` (`src/services/ipc.test.ts` + JSON parity tests for all 12 commands and new DTOs)
**Target Platform**: Desktop Linux & Windows (x86_64)
**Project Type**: Tauri desktop application (Cargo workspace + Vite/React frontend)
**Performance Goals**: Mock IPC responses `< 1s` (`SC-002`); zero global HTML caching architecture
**Constraints**: Offline-only core (`crates/vault_core` has zero Tauri/UI/HTTP dependencies); Tauri IPC commands `<= 15` effective lines, zero `panic!`, typed `VaultError`; Zero-Collision sibling module isolation; `FR-014` prohibits implementing new v2.0 business logic in `001` while preserving existing v1.0 behavior intact
**Scale/Scope**: 9 DTOs (`NoteDocument`, `PropertyValue`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`, `VaultConfig` + `LayoutWidths`/`CollapsedPanels`, `ThemeDefinition`, `VaultGraphSnapshot` + `GraphNode`/`GraphEdge`/`GraphQuery`), closed `VaultError` catalog (6 foundational variants + `Conflict`, zero new variants), 5 domain traits (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`), 12 IPC commands + `vault-changed` event

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design (validated against `.specify/memory/constitution.md` v2.0.0).*

| Principle | Check Status | How `001-core-foundation` (v2.0) Complies |
|-----------|--------------|-------------------------------------------|
| **I. Separación Estricta Core vs. UI** | PASS | `crates/vault_core/Cargo.toml` keeps zero `tauri` or UI deps; `src-tauri` adds only ≤ 15-line stub wrappers for the 4 new commands delegating to `VaultService` and returning `Result<T, VaultError>`. `tauri-plugin-fs` remains excluded. |
| **II. Aislamiento *Zero-Collision*** | PASS | All new DTOs and trait methods live exclusively in `crates/vault_core/src/domain.rs`. No sibling imports are added between `storage/`, `renderer/`, `parser/`, `graph/`, and `search/`; only `service.rs` coordinates them. |
| **III. Arquitectura Híbrida de 3 Capas** | PASS | New trait methods respect layer boundaries: `.markman/` I/O in `VaultStorage`, pure frontmatter/`#tag` extraction in `WikiLinkParser`, in-RAM unified graph snapshot in `LinkGraph`. |
| **IV. Integridad y Seguridad** | PASS | `VaultError` remains panic-free `{ code, message }`; mocks enforce `VaultNotOpen`, `PathTraversal`, and `InvalidName` across all 12 commands; corrupt `.markman/config.json` falls back safely to defaults. |
| **V. Rendimiento y Huella Mínima de RAM** | PASS | `.markman/` is strictly scoped to `VaultConfig` and `ThemeDefinition`; `VaultGraphSnapshot` contains only lightweight node/edge metadata (no note bodies or HTML cache). |
| **VI. Contratos y Pruebas Paralelas** | PASS | `domain.rs` and `src/types/contracts.ts` maintain exact 1:1 parity verified by automated round-trip and golden JSON tests; `src/services/ipc.ts` mocks all 12 commands deterministically. |
| **VII. Exclusiones de Alcance Global** | PASS | Zero types, hooks, or commands for third-party plugins, cloud sync, real-time multi-user collaboration, or mobile platforms. |

*Post-Design Re-check*: All Phase 1 artifacts (`data-model.md`, `contracts/domain-contracts.md`, `contracts/ipc-contracts.md`, `quickstart.md`) preserve 100 % compliance with Constitution v2.0.0 Principles I–VII and `FR-014`.

## Project Structure

### Documentation (this feature)

```text
specs/001-core-foundation/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
│   ├── domain-contracts.md
│   └── ipc-contracts.md
└── tasks.md             # Phase 2 output (/speckit-tasks command)
```

### Source Code Touched by Phase 1 (`001-core-foundation` v2.0)

```text
crates/
└── vault_core/
    └── src/
        ├── domain.rs            # Add PropertyValue, VaultConfig (+ LayoutWidths/CollapsedPanels),
        │                        # ThemeDefinition (+ ThemeMode), VaultGraphSnapshot (+ GraphNode/
        │                        # GraphEdge/GraphQuery), extend NoteDocument & trait default methods
        └── service.rs           # Initialize properties/tags defaults on NoteDocument; add thin
                                 # stub methods read_config, save_config, list_themes, get_graph

src-tauri/
└── src/
    └── lib.rs                   # Register <=15-line thin commands: leer_config, guardar_config,
                                 # listar_temas, obtener_grafo (delegating to VaultService)

src/
├── types/
│   └── contracts.ts             # Exact 1:1 mirror of all v2.0 domain.rs DTOs & VaultError
└── services/
    ├── ipc.ts                   # Extend VaultIpcClient, MockVaultProvider & createTauriIpcClient
    │                            # to all 12 commands + realistic v2.0 mock fixtures
    └── ipc.test.ts              # Extend automated contract & JSON parity tests to all 12 commands
```

**Structure Decision**: Strictly confines Phase 1 changes to the contract boundary (`domain.rs`, `service.rs` thin stubs, `src-tauri/src/lib.rs` command registration, `src/types/contracts.ts`, `src/services/ipc.ts`, `src/services/ipc.test.ts`) without modifying v1.0 business logic inside `storage/`, `parser/`, `renderer/`, `graph/`, or `search/`.

## Complexity Tracking

> No Constitution Check violations; no exemptions required.
