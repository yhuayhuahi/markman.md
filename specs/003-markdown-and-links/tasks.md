# Tasks: Núcleo Funcional Puro de Markdown Seguro y Wikilinks

## Phase 1: Setup
- [X] T001 Añadir `pulldown-cmark` y `ammonia` en crates/vault_core/Cargo.toml

## Phase 2: Foundational
- [X] T002 Escáner de wikilinks y resolución (`WikiLinkRef`, `Catalog`, ver data-model.md) en crates/vault_core/src/parser/syntax.rs

## Phase 3: User Story 1 (P1) 🎯 MVP
- [X] T003 [US1] Pruebas de extracción, exclusión en código y resolución en crates/vault_core/src/parser/mod.rs
- [X] T004 [US1] Implementar `extract_wikilinks`, `extract_references` y `resolve_wikilink` en crates/vault_core/src/parser/mod.rs

## Phase 4: User Story 2 (P2)
- [X] T005 [US2] Pruebas de Markdown extendido, XSS, determinismo y entradas extremas en crates/vault_core/src/renderer/mod.rs
- [X] T006 [US2] Renderizado y sanitización en crates/vault_core/src/renderer/mod.rs

## Phase 5: User Story 3 (P3)
- [X] T007 [US3] Copiar la sintaxis a crates/vault_core/src/renderer/syntax.rs y probar la paridad en crates/vault_core/tests/wikilink_parity.rs
- [X] T008 [US3] Pruebas y enlaces clicables según contracts/html-output.md en crates/vault_core/src/renderer/mod.rs

## Phase 6: Polish
- [X] T009 Límite de rendimiento SC-004 en crates/vault_core/src/renderer/mod.rs
- [X] T010 Ejecutar quickstart.md (pruebas y clippy)

## Dependencies
T001 → T002 → US1 → US2 → US3 → Polish. Secuencial: un solo desarrollador.
