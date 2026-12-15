# Implementation Plan: Núcleo Funcional Puro de Markdown Seguro, Wikilinks, Frontmatter y Renderizado Enriquecido (v2.0)

**Branch**: `003-markdown-and-links` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

## Summary

Extender la implementación pura de `WikiLinkParser` y `MarkdownRenderer` en `crates/vault_core/src/parser/` y `crates/vault_core/src/renderer/` para cubrir todos los requisitos v2.0 sin modificar el contrato congelado (`domain.rs`) ni añadir dependencias externas:
1. **Parser (`parser/`)**: implementar `extract_properties` (frontmatter YAML ligero con coerción de tipos y tolerancia a errores) y `extract_tags` (`#tag` Unicode/jerárquicos en cuerpo + `tags`/`tag` en frontmatter, excluyendo código, HTML y URLs).
2. **Renderer (`renderer/`)**: omitir frontmatter cerrado del HTML, añadir resaltado léxico propio (`tok-*`) para bloques de código (` ``` ` y `~~~`), marcado `data-diagram="mermaid"` para diagramas Mermaid, bloques/inline matemáticos (`mm-math-*`) sin procesado Markdown interno, y callouts (`mm-callout-*`) para `NOTE|TIP|IMPORTANT|WARNING|CAUTION`, todo protegido bajo una lista blanca ampliada y estricta de `ammonia`.

## Technical Context

- **Language/Version**: Rust (edition 2024)
- **Primary Dependencies**: `pulldown-cmark` (`0.13.6`, solo feature `html`), `ammonia` (`4.2.6`), `unicode-normalization` (`0.1.26`). **Sin nuevas dependencias**.
- **Storage**: N/A (núcleo funcional puro, sin I/O)
- **Testing**: `cargo test -p vault_core --offline` y `cargo clippy -p vault_core --all-targets --offline -- -D warnings`
- **Target Platform**: escritorio Linux/Windows (biblioteca pura Rust)
- **Project Type**: librería (`crates/vault_core`)
- **Performance Goals**: 10.000 palabras y 100 enlaces renderizados en `< 50 ms` en perfil `release` (`SC-004`)
- **Constraints**: funciones puras, deterministas, sin `panic!` ante entradas malformadas, sin caché global de HTML, sin acoplamiento entre `parser/` y `renderer/`
- **Scale/Scope**: una nota por llamada; catálogo de miles de rutas; hasta decenas de bloques de código, fórmulas, callouts y propiedades YAML por documento

## Constitution Check

Evaluación pre-diseño y post-diseño frente a `.specify/memory/constitution.md` (`v2.0.0`):

| Principio | Estado Pre-Diseño | Estado Post-Diseño | Evidencia |
|---|---|---|---|
| I. Core sin Tauri | Cumple | Cumple | `parser/` y `renderer/` solo dependen de `crate::domain` y crates puros (`pulldown-cmark`, `ammonia`). |
| II. Zero-Collision | Cumple | Cumple | `parser/` y `renderer/` no se importan mutuamente. La lógica compartida (`WikiLinkRef`, `Catalog`, `strip_frontmatter`, rangos de código/HTML) vive en `syntax.rs` espejado y validado por `tests/wikilink_parity.rs`. |
| III. Núcleo puro | Cumple | Cumple | Sin I/O, sin estado global, determinismo total en extracción y renderizado. |
| IV. Sanitización, sin `panic!` | Cumple | Cumple | `ammonia` filtra toda salida HTML con lista blanca explícita de clases y atributos `data-*`; YAML inválido, código malformado, matemáticas sin cerrar y callouts incompletos degradan sin pánico. |
| V. Sin caché de HTML | Cumple | Cumple | `render_html` calcula el HTML bajo demanda sin estructuras estáticas ni persistencia de HTML. |
| VI. Contrato congelado y pruebas | Cumple | Cumple | `domain.rs` y `contracts.ts` no se modifican (los métodos `extract_properties` y `extract_tags` ya existen en `domain.rs` v2.0). |
| VII. Exclusiones | Cumple | Cumple | No se introduce motor de plugins, ni sincronización en la nube, ni dependencias de red. |

## Project Structure

### Documentación (esta feature)

```text
specs/003-markdown-and-links/
├── plan.md                  # Este plan (v2.0)
├── research.md              # Decisiones técnicas v2.0 (sin nuevas dependencias)
├── data-model.md            # Entidades congeladas y tipos internos
├── quickstart.md            # Comandos de verificación offline y rendimiento
├── contracts/
│   └── html-output.md       # Contrato HTML v2.0 consumido por 005-frontend-ui
└── tasks.md                 # Plan de tareas v2.0 (T001–T020)
```

### Código fuente (`crates/vault_core`)

```text
crates/vault_core/
├── src/
│   ├── parser/
│   │   ├── mod.rs           # PureWikiLinkParser: extract_wikilinks, resolve_wikilink, extract_properties, extract_tags
│   │   ├── syntax.rs        # WikiLinkRef, Catalog, strip_frontmatter, rangos excluidos (espejo de renderer/syntax.rs)
│   │   ├── frontmatter.rs   # Analizador YAML ligero puro -> BTreeMap<String, PropertyValue>
│   │   └── tags.rs          # Extractor de #tags (cuerpo + frontmatter, normalización, deduplicación, orden)
│   └── renderer/
│       ├── mod.rs           # PureMarkdownRenderer: pipeline completo + política ammonia v2.0
│       ├── syntax.rs        # Copia idéntica de parser/syntax.rs
│       ├── highlight.rs     # Resaltador léxico propio (tok-*) y soporte mermaid (data-diagram="mermaid")
│       └── extensions.rs    # Escáner matemático ($...$ / $$...$$) y transformador de callouts (> [!TIPO])
└── tests/
    └── wikilink_parity.rs   # Garantiza identidad exacta entre parser/syntax.rs y renderer/syntax.rs
```

## Complexity Tracking

| Desviación | Por qué | Alternativa descartada |
|---|---|---|
| `syntax.rs` duplicado entre `parser/` y `renderer/` (incluyendo `strip_frontmatter` y rangos excluidos) | Principio II (Zero-Collision) prohíbe que `parser/` y `renderer/` se importen mutuamente y `domain.rs` permanece congelado | Extraer módulo común fuera de `domain.rs` o modificar `domain.rs`: viola el contrato congelado y las fronteras de ownership |
| Analizador YAML y resaltador léxico propios en lugar de `serde_yaml` / `syntect` | Evita dependencias deprecadas/pesadas, mantiene compilación 100 % offline y garantiza rendimiento `< 50 ms` | Añadir crates externos: incrementa tamaño de binario, tiempo de compilación y riesgo de fallos offline |
