# Implementation Plan: Fundación del Núcleo y Contratos Congelados (`001-core-foundation`)

**Branch**: `001-core-foundation` | **Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-core-foundation/spec.md`

## Summary

Establish the compilable multi-layer repository skeleton (`crates/vault_core` pure Rust workspace crate, `src-tauri` thin Tauri v2 IPC shell, and `src/` React + TypeScript + Vite frontend) and freeze the shared domain/IPC contracts (`domain.rs`, `src/types/contracts.ts`, and `src/services/ipc.ts` with stateful in-memory mocks) with zero real business logic (`FR-014`). This unblocks parallel development across all downstream features (`002`–`006`) under strict Zero-Collision module boundaries.

## Technical Context

**Language/Version**: Rust / Cargo `1.100.1` (pinned in `rust-toolchain.toml`, Edition `2024`); Node.js `26.2.0` LTS (pinned in `.nvmrc` and `package.json`); TypeScript `7.0.2`
**Primary Dependencies**:
- **Applied in `001-core-foundation`**: `serde 1` (derive), `serde_json 1`, `thiserror 2` (in `crates/vault_core`); `tauri 2.13.0` + `tauri-build 2` (in `src-tauri`, explicitly **no** `tauri-plugin-fs`); `react 19.3.1`, `react-dom 19.3.1`, `vite 8.4.2` (in `src/`)
- **Reserved for downstream specs (NOT added as active dependencies in `001` per `FR-014`)**: `notify 9.0.0`, `walkdir 2`, `tempfile 3.27` (`002-vault-storage-watcher`); `pulldown-cmark 0.13.6`, `ammonia 4.2.5` (`003-markdown-and-links`); `tauri-plugin-dialog 2.9.0` (`006-tauri-ipc-shell`)
**Storage**: N/A in `001-core-foundation` (local `.md` filesystem deferred to `002`; stateful in-memory session mock in `src/services/ipc.ts` only)
**Testing**: `cargo test --workspace` (Rust contract & serialization unit tests); `npm run typecheck` (`tsc --noEmit`) & `npm test` (`node --test` built into Node.js `26.2.0` LTS for `src/services/ipc.test.ts` and JSON parity assertions)
**Target Platform**: Desktop Linux & Windows (x86_64)
**Project Type**: Tauri desktop application (Cargo workspace + Vite/React frontend)
**Performance Goals**: Mock IPC responses `< 1s` (`SC-002`); zero global HTML caching architecture
**Constraints**: Offline-only core (`crates/vault_core` has zero Tauri/UI/HTTP dependencies); Tauri IPC commands `<= 15` effective lines, zero `panic!`, typed `VaultError`; Zero-Collision sibling module isolation; `FR-014` prohibits real business logic in `001`
**Scale/Scope**: 4 DTOs (`NoteDocument`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`), 6 `VaultError` variants (`{ code, message }`), 5 domain traits (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`), 8 IPC commands + `vault-changed` event

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check Status | How `001-core-foundation` Complies |
|-----------|--------------|------------------------------------|
| **I. Separación Estricta Core vs. UI** | PASS | `crates/vault_core/Cargo.toml` has zero `tauri` or UI deps; `src-tauri` only registers ≤ 15-line stub commands delegating to `VaultService` / returning `VaultError`. `tauri-plugin-fs` is explicitly forbidden. |
| **II. Aislamiento *Zero-Collision*** | PASS | `storage/`, `renderer/`, `parser/`, `graph/`, and `search/` only import `crate::domain`; only `service.rs` (`VaultService`) imports and coordinates them. |
| **III. Arquitectura Híbrida de 3 Capas** | PASS | Empty module skeletons reflect the 3 layers (Pure: `parser/`, `renderer/`; Stateful RAM: `graph/`, `search/`; Storage+IPC: `storage/`, `src-tauri/`). |
| **IV. Integridad y Seguridad** | PASS | `VaultError` enforces typed, panic-free IPC error serialization (`{ code, message }`) including `PathTraversal` and `InvalidName`; mocks enforce all error guards. |
| **V. Rendimiento y Huella Mínima de RAM** | PASS | Contracts use flat `string[]` for `backlinks`/`broken_links` and per-note on-demand `NoteDocument`, with no global HTML cache structure. |
| **VI. Contratos y Pruebas Paralelas** | PASS | `domain.rs` and `src/types/contracts.ts` are 1:1 mirrors; `src/services/ipc.ts` provides realistic stateful session mocks; `cargo test` validates serialization/traits. |
| **VII. Exclusiones de Alcance Global** | PASS | Zero hooks or types for plugins, WYSIWYG/Live Preview, cloud sync, real-time collab, or mobile. |

*Post-Design Re-check*: All Phase 1 artifacts (`data-model.md`, `contracts/domain-contracts.md`, `contracts/ipc-contracts.md`, `quickstart.md`) preserve 100% compliance with Principles I–VII and `FR-014`.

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

### Source Code (repository root)

```text
rust-toolchain.toml
.nvmrc
Cargo.toml                       # Cargo workspace: crates/vault_core, src-tauri
package.json                     # Node 26.2.0, React 19.3.1, Vite 8.4.2, TypeScript 7.0.2
tsconfig.json
vite.config.ts

crates/
└── vault_core/
    ├── Cargo.toml               # serde 1, serde_json 1, thiserror 2 (NO tauri)
    └── src/
        ├── lib.rs
        ├── domain.rs            # Frozen DTOs, VaultError, 5 module traits
        ├── service.rs           # VaultService coordinator stub
        ├── storage/mod.rs       # Empty VaultStorage stub
        ├── renderer/mod.rs      # Empty MarkdownRenderer stub
        ├── parser/mod.rs        # Empty WikiLinkParser stub
        ├── graph/mod.rs         # Empty LinkGraph stub
        └── search/mod.rs        # Empty SearchIndex stub

src-tauri/
├── Cargo.toml                   # tauri 2.13.0 + tauri-build 2 + vault_core path dep (NO tauri-plugin-fs)
├── build.rs                     # tauri_build::build() for generate_context!()
├── tauri.conf.json
├── capabilities/default.json
└── src/
    ├── main.rs
    └── lib.rs                   # Thin <=15-line stub commands + vault-changed event setup

src/
├── main.tsx                     # Minimal React 19 entry point validating build
├── App.tsx
├── types/
│   └── contracts.ts             # Exact 1:1 mirror of domain.rs DTOs & VaultError
└── services/
    └── ipc.ts                   # Typed 8-command + vault-changed client with realistic mocks
```

**Structure Decision**: Multi-package Tauri desktop workspace matching Constitution § *Stack Tecnológico y Topología del Repositorio*, keeping `crates/vault_core` strictly pure Rust, `src-tauri` as a thin IPC boundary, and `src/` typed against `contracts.ts` and `ipc.ts`.

## Complexity Tracking

> No Constitution Check violations; no exemptions required.
