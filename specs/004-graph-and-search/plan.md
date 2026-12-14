# Implementation Plan: Grafo de enlaces y búsqueda en RAM

**Branch**: `004-graph-and-search` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

## Technical Context
- Rust 1.100.1; `unicode-normalization` para ignorar tildes.
- `domain.rs` sin cambios. Todo en `graph/` y `search/`.

## Diseño
- `graph/`: rutas indexadas por clave normalizada y un índice inverso destino → notas que lo mencionan. Backlinks y rotos se resuelven al consultar, así la sanación es automática y no quedan aristas fantasma.
- `graph/` repite las reglas de resolución de `parser/` (no puede importarlo); `tests/link_resolution_parity.rs` lo vigila.
- `search/`: por nota guarda título y texto, más sus versiones sin tildes. La `ñ` se conserva como letra propia. Todos los términos deben aparecer (AND); el título pesa más.

## Constitution Check
Cumple I, II, III, V (sin HTML) y VI. Sin desviaciones de aislamiento.

## Limitaciones conocidas
- La búsqueda recorre todas las notas (suficiente para miles).
- El texto indexado es el que entregue `VaultService` (007).
