---

description: "Task list for 003-markdown-and-links (v2.0)"
---

# Tasks: Núcleo Funcional Puro de Markdown Seguro, Wikilinks, Frontmatter y Renderizado Enriquecido (v2.0)

**Input**: Design documents from `/specs/003-markdown-and-links/`

**Prerequisites**: `plan.md` (required), `spec.md` (required), `research.md`, `data-model.md`, `contracts/html-output.md`, `quickstart.md`

**Tests**: Included as required by `FR-013` (pure in-memory unit test suite covering extended syntax, wikilinks, frontmatter, `#tags`, determinism, performance, and XSS).

**Organization**: Tasks are grouped by user story (`US1` P1, `US2` P2, `US4` P2, `US3` P3) to enable independent implementation and testing. Existing v1.0 tasks are marked `[X]`; v2.0 tasks are marked `[ ]`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US4]`, `[US3]`)
- Exact file paths and `data-model.md` `Entity.field` citations are included where applicable.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependencies and crate layout (`crates/vault_core`)

- [X] T001 Configure `pulldown-cmark`, `ammonia`, and `unicode-normalization` in `crates/vault_core/Cargo.toml`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared pure syntax structures (`WikiLinkRef`, `Catalog`, `FrontmatterSplit`) in `parser/syntax.rs`

- [X] T002 Implement wikilink scanner and resolution (`WikiLinkRef`, citing `data-model.md` `WikiLinkRef.target`, `WikiLinkRef.section`, `WikiLinkRef.alias`, and `Catalog`) in `crates/vault_core/src/parser/syntax.rs`
- [X] T003 Add `FrontmatterSplit` and `strip_frontmatter` (citing `data-model.md` `FrontmatterSplit.frontmatter`, `FrontmatterSplit.body`, `FrontmatterSplit.body_offset`) plus excluded code/HTML range helpers in `crates/vault_core/src/parser/syntax.rs`

**Checkpoint**: Foundation ready — user story work can proceed.

---

## Phase 3: User Story 1 - Extracción y Resolución Determinista de Wikilinks (Priority: P1) 🎯 MVP

**Goal**: Pure deterministic extraction and resolution of `[[wikilinks]]` outside code, raw HTML, and closed YAML frontmatter.

**Independent Test**: `cargo test -p vault_core parser --offline` verifies all 5 wikilink formats, deterministic tie-breaking, and exclusion inside code/HTML/frontmatter.

- [X] T004 [US1] Unit tests for wikilink extraction, code/HTML exclusion, and resolution in `crates/vault_core/src/parser/mod.rs`
- [X] T005 [US1] Implement `extract_wikilinks`, `extract_references`, and `resolve_wikilink` in `crates/vault_core/src/parser/mod.rs`
- [X] T006 [US1] Ensure `find_wikilinks` skips closed YAML frontmatter via `strip_frontmatter` (citing `data-model.md` `FrontmatterSplit.body`, `FrontmatterSplit.body_offset`) and add frontmatter-exclusion test in `crates/vault_core/src/parser/mod.rs` (depends on T003)

**Checkpoint**: User Story 1 is independently functional and testable.

---

## Phase 4: User Story 2 - Conversión Determinista de Markdown Extendido a HTML Seguro (Priority: P2)

**Goal**: Pure deterministic conversion of base GFM Markdown to sanitized HTML via `ammonia`.

**Independent Test**: `cargo test -p vault_core renderer --offline` verifies headings, tables, task lists, strikethrough, determinism, and baseline XSS neutralization.

- [X] T007 [US2] Unit tests for extended Markdown, XSS vectors, determinism, and extreme inputs in `crates/vault_core/src/renderer/mod.rs`
- [X] T008 [US2] Implement base Markdown rendering and `ammonia` sanitization in `crates/vault_core/src/renderer/mod.rs`

**Checkpoint**: User Story 2 baseline is independently functional and testable.

---

## Phase 5: User Story 4 - Frontmatter YAML, Etiquetas (`#tag`), Bloques de Código, HTML Seguro, Callouts y Matemáticas (Priority: P2)

**Goal**: Extract YAML `properties` and `#tags` in `parser/` (`FR-008a`), and render stripped closed frontmatter, highlighted code (` ``` ` & `~~~`), `mermaid` diagrams, inline/block math, callouts, and safe HTML tags under strict `ammonia` sanitization in `renderer/` (`FR-008`, `FR-011`).

**Independent Test**: `cargo test -p vault_core parser --offline` and `cargo test -p vault_core renderer --offline` verify YAML coercion, `#tag` normalization/sorting, `tok-*` highlighting, `data-diagram="mermaid"`, `mm-math-*`, `mm-callout-*`, and XSS blocking.

### Parser Implementation (`FR-008a`)

- [X] T009 [P] [US4] Implement pure YAML frontmatter parser (`parse_frontmatter` handling `null` omission, heterogeneous lists -> `List(Vec<String>)`, nested object compact serialization, and invalid YAML -> empty map) in `crates/vault_core/src/parser/frontmatter.rs`
- [X] T010 [P] [US4] Implement `#tag` extractor (`extract_tags` combining body tags outside code/HTML/URLs and frontmatter `tags`/`tag`, Unicode/hierarchical, lowercase, deduplicated, sorted) in `crates/vault_core/src/parser/tags.rs` (uses T003 excluded ranges)
- [X] T011 [US4] Implement `WikiLinkParser::extract_properties` and `WikiLinkParser::extract_tags` in `crates/vault_core/src/parser/mod.rs` with unit tests for valid/invalid/unclosed YAML and `#tag` edge cases (depends on T003, T009, T010)

### Renderer Implementation (`FR-008`, `FR-008a`, `FR-011`)

- [X] T012 [P] [US4] Implement lightweight lexical syntax highlighter (citing `data-model.md` `TokenClass`: `tok-keyword`, `tok-string`, `tok-comment`, `tok-number`, `tok-type`, `tok-fn`, `tok-operator`) for supported languages and `mermaid` (`data-diagram="mermaid"`) in `crates/vault_core/src/renderer/highlight.rs`
- [X] T013 [P] [US4] Implement math scanner (citing `data-model.md` `MathSpan.range`, `MathSpan.kind`, `MathSpan.content`) with `$10 y $20` guard and callout transformer (citing `data-model.md` `CalloutKind`: `note`, `tip`, `important`, `warning`, `caution`) in `crates/vault_core/src/renderer/extensions.rs`
- [X] T014 [US4] Sync `crates/vault_core/src/renderer/syntax.rs` with `crates/vault_core/src/parser/syntax.rs` (`FrontmatterSplit`) and integrate frontmatter stripping, code highlighting, math spans, callouts, and expanded `ammonia` whitelist (`<details>`, `<summary>`, `<kbd>`, `<mark>`, `<sub>`, `<sup>`, `<br>`, `tok-*`, `mm-callout*`, `mm-math*`, `data-*` per `contracts/html-output.md`) in `crates/vault_core/src/renderer/mod.rs` (depends on T003, T012, T013)
- [X] T015 [US4] Add unit tests in `crates/vault_core/src/renderer/mod.rs` for closed vs unclosed frontmatter, ` ``` ` and `~~~` highlighting, `mermaid`, inline/block math, all 5 callout types + custom title + unknown fallback, safe HTML tags, and v2.0 XSS vectors

**Checkpoint**: User Story 4 is independently functional and testable across `parser/` and `renderer/`.

---

## Phase 6: User Story 3 - Renderizado Clicable de Wikilinks Válidos y Enlaces Rotos (Priority: P3)

**Goal**: Render clickable valid/broken wikilinks with `data-target`, `data-section`, and `data-broken` while enforcing Zero-Collision parity.

**Independent Test**: `cargo test -p vault_core --test wikilink_parity --offline` and `cargo test -p vault_core renderer --offline`.

- [X] T016 [US3] Copy syntax rules to `crates/vault_core/src/renderer/syntax.rs` and verify parity in `crates/vault_core/tests/wikilink_parity.rs`
- [X] T017 [US3] Unit tests and clickable wikilink HTML rendering per `contracts/html-output.md` in `crates/vault_core/src/renderer/mod.rs`
- [X] T018 [US3] Re-verify strict byte-for-byte parity between `crates/vault_core/src/parser/syntax.rs` and `crates/vault_core/src/renderer/syntax.rs` via `crates/vault_core/tests/wikilink_parity.rs` (depends on T014)

**Checkpoint**: All user stories (US1, US2, US4, US3) are independently functional and Zero-Collision verified.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Performance validation (`SC-004`) and full `quickstart.md` verification

- [X] T019 Re-validate `SC-004` release benchmark (< 50 ms for 10,000 words, 100 wikilinks, code blocks, math, and callouts) in `crates/vault_core/src/renderer/mod.rs`
- [X] T020 Run full `quickstart.md` suite (`cargo test -p vault_core --offline`, `cargo test -p vault_core --release --lib --offline -- renderer`, `cargo test -p vault_core --test wikilink_parity --offline`, `cargo clippy -p vault_core --all-targets --offline -- -D warnings`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)** → **Phase 2 (Foundational: `T003`)** → **User Stories (`US1`, `US2`, `US4`, `US3`)** → **Phase 7 (Polish)**.
- **US1 (`T006`)** and **US4 (`T009`–`T015`)** depend on `T003` (`FrontmatterSplit` in `parser/syntax.rs`).
- **US3 (`T018`)** depends on `T014` (syncing `renderer/syntax.rs`).

### Parallel Opportunities

- Within **US4 Parser**: `T009` (`parser/frontmatter.rs`) and `T010` (`parser/tags.rs`) can run in parallel after `T003`.
- Within **US4 Renderer**: `T012` (`renderer/highlight.rs`) and `T013` (`renderer/extensions.rs`) can run in parallel with each other and in parallel with `T009`–`T011`.

```bash
# Parallel Example for User Story 4 (after T003):
Task: "T009 [P] [US4] Pure YAML frontmatter parser in crates/vault_core/src/parser/frontmatter.rs"
Task: "T010 [P] [US4] Pure #tag extractor in crates/vault_core/src/parser/tags.rs"
Task: "T012 [P] [US4] Lexical syntax highlighter + mermaid in crates/vault_core/src/renderer/highlight.rs"
Task: "T013 [P] [US4] Math scanner + callout transformer in crates/vault_core/src/renderer/extensions.rs"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Complete `T003` (Foundational `FrontmatterSplit` & excluded ranges).
2. Complete `T006` (`US1` ignores closed frontmatter).
3. Validate `cargo test -p vault_core parser --offline`.

### Incremental Delivery

1. `T003` + `T006` (`US1`) → `T009`–`T011` (`US4` Parser) → `T012`–`T015` (`US4` Renderer) → `T018` (`US3` Parity) → `T019`–`T020` (Benchmark & `clippy`).
