# Implementation Plan: Núcleo Funcional Puro de Markdown Seguro y Wikilinks

**Branch**: `003-markdown-and-links` | **Date**: 2026-12-12 | **Spec**: [spec.md](./spec.md)

## Summary

Implementar `WikiLinkParser` y `MarkdownRenderer` como funciones puras, sin modificar el
contrato congelado. `pulldown-cmark` analiza el Markdown y `ammonia` sanitiza la salida.

## Technical Context

- **Language/Version**: Rust 1.100.1 (edition 2024)
- **Primary Dependencies**: `pulldown-cmark` (solo feature `html`), `ammonia`
- **Storage**: N/A (sin I/O)
- **Testing**: `cargo test -p vault_core`
- **Target Platform**: escritorio Linux/Windows
- **Project Type**: librería (`crates/vault_core`)
- **Performance Goals**: 10.000 palabras y 100 enlaces en < 50 ms (release)
- **Constraints**: puras, deterministas, sin `panic!`, sin caché global
- **Scale/Scope**: una nota por llamada; catálogo de miles de rutas

## Constitution Check

| Principio | Estado |
|---|---|
| I. Core sin Tauri | Cumple |
| II. Zero-Collision | Cumple: `parser/` y `renderer/` solo importan `domain` y crates externos |
| III. Núcleo puro | Cumple |
| IV. Sanitización, sin `panic!` | Cumple |
| V. Sin caché de HTML | Cumple |
| VI. Contrato congelado y pruebas | Cumple: `domain.rs` y `contracts.ts` sin cambios |
| VII. Exclusiones | Cumple |

## Project Structure

```text
crates/vault_core/
├── Cargo.toml                 # +2 dependencias (archivo compartido)
├── src/parser/mod.rs          # WikiLinkParser + extract_references
├── src/parser/syntax.rs       # sintaxis y resolución
├── src/renderer/mod.rs        # MarkdownRenderer + sanitización
├── src/renderer/syntax.rs     # copia idéntica de parser/syntax.rs
└── tests/wikilink_parity.rs   # las copias no pueden divergir
```

## Complexity Tracking

| Desviación | Por qué | Alternativa descartada |
|---|---|---|
| `syntax.rs` duplicado | La firma de `render_html` solo da rutas y los módulos hermanos no se importan | Cambiar `domain.rs`: requiere PR aparte aprobado por el equipo. Queda propuesto |
