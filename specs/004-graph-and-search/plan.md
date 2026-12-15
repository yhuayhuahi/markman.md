# Implementation Plan: Grafo de Enlaces e Índice de Búsqueda en Memoria (004-graph-and-search)

**Branch**: `004-graph-and-search` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)  
**Input**: Feature specification from `specs/004-graph-and-search/spec.md`

## Summary

Evolucionar los dos índices en memoria RAM del núcleo `vault_core` (`crates/vault_core/src/graph/` y `crates/vault_core/src/search/`) hacia la versión v2.0 sin modificar los contratos congelados de `crates/vault_core/src/domain.rs`:

1. **`graph/` (`MemoryLinkGraph`)**: Mantener el grafo bidireccional existente (backlinks, enlaces rotos y sanación automática incremental) e incorporar nodos virtuales de etiqueta (`tag:<nombre>`), sincronización incremental mediante `upsert_note_tags`, migración/purga de tags en `rename_note`/`remove_note`/`hydrate`, y construcción determinista de `VaultGraphSnapshot` global y local (BFS no dirigido hasta `depth` saltos) mediante `snapshot(&self, query: &GraphQuery)`.
2. **`search/` (`MemorySearchIndex`)**: Mantener la búsqueda léxica insensible a mayúsculas y tildes (conservando `ñ`), e incorporar indexación incremental de metadatos (`upsert_note_metadata`) y filtrado conjuntivo (`AND`) por `#tag`, `prop:valor` (incluyendo valores entrecomillados `prop:"valor con espacios"` y soporte para `Bool`, `Number`, `String` y `List`) y texto libre, sin almacenar HTML en RAM.

## Technical Context

**Language/Version**: Rust (workspace edition 2021, toolchain local `1.100.1`)  
**Primary Dependencies**: `unicode-normalization` (ya en `crates/vault_core/Cargo.toml`), `std::collections` (`BTreeMap`, `BTreeSet`, `HashMap`, `HashSet`, `VecDeque`). Ninguna dependencia nueva requerida.  
**Storage**: N/A — índices 100 % efímeros en memoria RAM, reconstruibles desde los `.md` en disco por `VaultService`.  
**Testing**: `cargo test -p vault_core --offline`, `cargo clippy -p vault_core --all-targets --offline -- -D warnings`, pruebas de paridad (`tests/link_resolution_parity.rs`) y pruebas de memoria/rendimiento (`tests/index_memory.rs`).  
**Target Platform**: Biblioteca Rust multiplataforma (`vault_core`, ejecutada en Linux/macOS/Windows).  
**Project Type**: Módulo interno de biblioteca dentro del workspace Rust (`crates/vault_core`).  
**Performance Goals**:
- Hidratación inicial combinada (1.000 notas, ≥5.000 enlaces, ~500 palabras/nota): `< 250 ms` (SC-001).
- Consultas (backlinks, broken links, `snapshot`, `search`): `< 15 ms` (SC-002).
- Actualizaciones incrementales por nota (`upsert_note`, `upsert_note_tags`, `upsert_note_metadata`, `rename_note`, `remove_note`): `< 5 ms` (SC-002).
**Constraints**:
- Huella de memoria residente `< 25 MB` para 1.000 notas y `0 bytes` de HTML en RAM (SC-005).
- Cero `panic!` ante entradas borde o recortes Unicode multibyte (FR-012, SC-006).
- Cero referencias cruzadas entre `graph/` y `search/`, ni importaciones de `storage/`, `parser/`, `renderer/`, `service.rs` o UI (FR-002, SC-006).
**Scale/Scope**: Bóvedas de 1.000–5.000 notas; cambios estrictamente contenidos en `crates/vault_core/src/graph/` y `crates/vault_core/src/search/` (plus tests de integración/memoria existentes si requieren cobertura v2).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **Principio I (Separación Estricta Core vs. UI)**: **PASS**. Toda la lógica reside en el crate Rust puro `crates/vault_core`, sin dependencias de Tauri ni de frameworks de UI, y sin modificar `src-tauri/`.
- **Principio II (Aislamiento de Módulos — *Zero-Collision*)**: **PASS**. `graph/` y `search/` importan únicamente `crate::domain` + `std` (`unicode-normalization` en `search/`). Prohibido importarse entre sí o importar `storage/`, `parser/`, `renderer/` o `service.rs`. La paridad de resolución de wikilinks se valida externamente mediante `tests/link_resolution_parity.rs`.
- **Principio III (Arquitectura Híbrida de Tres Capas)**: **PASS**. Ambos módulos pertenecen exclusivamente al Núcleo Stateful Derivado en Memoria (RAM), sin I/O de disco ni red, y son 100 % reconstruibles desde los `.md` (limpiando estado previo en `hydrate`).
- **Principio IV (Integridad de Datos y Seguridad por Diseño)**: **PASS**. Sin escrituras en disco ni generación de HTML; todas las operaciones de consulta, mutación y recorte UTF-8 usan APIs seguras sin `panic!`, `unwrap()` ni `expect()` sobre entrada externa.
- **Principio V (Rendimiento y Huella Mínima de RAM)**: **PASS**. Solo se almacenan rutas, claves normalizadas, conjuntos de etiquetas, propiedades normalizadas y texto plano liviano (`< 25 MB` para 1.000 notas); `0 bytes` de HTML renderizado en RAM.
- **Principio VI (Desarrollo Paralelo Guiado por Contratos y Pruebas)**: **PASS**. `LinkGraph`, `SearchIndex`, `GraphQuery`, `VaultGraphSnapshot`, `GraphNode`, `GraphEdge`, `GraphNodeKind`, `GraphEdgeKind`, `SearchHit` y `PropertyValue` están congelados en `crates/vault_core/src/domain.rs` (sin modificar `domain.rs` ni `contracts.ts`), respaldados por pruebas unitarias exhaustivas, paridad tras ≥200 mutaciones mixtas y verificación de escala en 1.000 notas.
- **Principio VII (Exclusiones de Alcance Global)**: **PASS**. Cero ganchos ni código para plugins, sincronización en la nube, colaboración multiusuario o plataformas móviles; operación 100 % offline sin nuevas dependencias externas.

*Re-evaluación post-diseño (Phase 1)*: Todos los principios continúan en **PASS** sin desviaciones ni complejidad injustificada.

## Project Structure

### Documentation (this feature)

```text
specs/004-graph-and-search/
├── plan.md              # Este archivo
├── research.md          # Decisiones de diseño Phase 0
├── data-model.md        # Estructuras en RAM, invariantes y transiciones
├── quickstart.md        # Guía de validación ejecutable
├── contracts/
│   └── graph-and-search-api.md  # Contratos públicos de LinkGraph y SearchIndex
├── checklists/
│   └── requirements.md  # Checklist de calidad de especificación (16/16)
└── tasks.md             # Lista de tareas ejecutable (generada por /speckit-tasks)
```

### Source Code (repository root)

```text
crates/vault_core/
├── src/
│   ├── domain.rs        # SOLO LECTURA (contratos congelados)
│   ├── graph/
│   │   ├── mod.rs       # MemoryLinkGraph + tags + snapshot global/local
│   │   └── tests.rs     # Pruebas unitarias y de escala/consistencia de graph/
│   └── search/
│       ├── mod.rs       # MemorySearchIndex + metadatos + parser de filtros #tag y prop:valor
│       └── tests.rs     # Pruebas unitarias y de escala/consistencia de search/
└── tests/
    ├── link_resolution_parity.rs  # Paridad parser/ vs graph/ (existente)
    └── index_memory.rs            # Huella RAM y rendimiento 1.000 notas (existente)
```

**Structure Decision**: Todo el código de producción de la feature reside exclusivamente en `crates/vault_core/src/graph/mod.rs` y `crates/vault_core/src/search/mod.rs`, con sus suites de pruebas unitarias en `graph/tests.rs` y `search/tests.rs`. No se añaden archivos fuera de las carpetas exclusivas salvo verificación contra las pruebas de integración existentes en `crates/vault_core/tests/`.

## Complexity Tracking

No hay violaciones constitucionales ni excepciones que justificar.
