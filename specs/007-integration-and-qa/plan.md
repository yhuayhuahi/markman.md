# Plan de implementación — Fase 007: Integración y QA (v2)

**Rama** `v2-evolution` (feature `007-integration-and-qa`) · **Fecha** 2026-12-15 · [Especificación](./spec.md)

## Contexto Técnico

- **Lenguaje / Runtime**: Rust (edition 2024, workspace `crates/vault_core` + `src-tauri`) y TypeScript 5 / React 19 / Vite 6 (`src/`).
- **Framework de escritorio**: Tauri v2 (`src-tauri`, crate `markman_app`, plugin `tauri-plugin-dialog`).
- **Almacenamiento**: Sistema de archivos local exclusivamente (`.md` como fuente de verdad, `.markman/config.json` y `.markman/themes/*.json` para configuración local). Sin BD, sin caché HTML en disco ni en RAM.
- **Pruebas**: `cargo test --workspace` (unitarias, integración sobre `tempfile`, benchmarks de rendimiento y RAM en `crates/vault_core/tests/`), `vitest` (`npm test`), `npm run typecheck`, `npm run build` y script/tests de puertas de calidad de la Constitución v2.0.0.
- **Plataformas objetivo**: Linux (Fedora — validación activa en esta fase) y Windows (`qa-windows.md` actualizado y pendiente de ejecución manual previa al release).
- **Restricciones de rendimiento (objetivos de 004)**: Fixture de 1.000 notas, ≥ 5.000 enlaces, ~500 palabras/nota → hidratación ≤ 250 ms, consulta ≤ 15 ms, mutación ≤ 5 ms, RAM de índices ≤ 25 MB.
- **Sin incógnitas pendientes**: Todas las ambigüedades críticas fueron resueltas en [spec.md](./spec.md#clarifications) (`Session 2026-12-15`) y documentadas en [research.md](./research.md).

## Evaluación de Constitución (v2.0.0)

| Principio | Estado Pre-Diseño | Verificación en 007 | Estado Post-Diseño |
|-----------|-------------------|---------------------|--------------------|
| **I. Separación Estricta Core vs. UI** | PASS | `crates/vault_core/Cargo.toml` sin `tauri`; cada `#[tauri::command]` en `src-tauri/src/lib.rs` ≤ 15 líneas efectivas y 0 lógica de negocio. Validado automáticamente. | PASS |
| **II. Aislamiento Zero-Collision** | PASS | Solo `service.rs` importa `storage/`, `parser/`, `renderer/`, `graph/`, `search/`. Ninguno de los 5 submódulos importa a otro. Validado automáticamente. | PASS |
| **III. Arquitectura Híbrida de Tres Capas** | PASS | `parser/` y `renderer/` puros; `graph/` y `search/` reconstruibles en RAM; I/O confinado a `storage/` y `src-tauri/`. | PASS |
| **IV. Integridad y Seguridad por Diseño** | PASS | Escritura atómica, protección *path-traversal* en `.md` y `.markman/`, sanitización XSS, 0 `panic!`/`unwrap()`/`expect()` no verificados en `src-tauri`, concurrencia optimista con `VaultError::Conflict`. | PASS |
| **V. Rendimiento y Huella Mínima de RAM** | PASS | HTML renderizado bajo demanda sin caché global; índices acotados a ≤ 25 MB en 1.000 notas; `.markman/` restringido a config y temas. | PASS |
| **VI. Contratos Congelados y Pruebas** | PASS | `NoteDocument.revision`, `guardar_nota(..., expected_revision)` y `VaultError::Conflict` ya existen en `domain.rs` y `contracts.ts` (0 cambios disruptivos). Suite `tempfile` + paridad verificada. | PASS |
| **VII. Exclusiones de Alcance Global** | PASS | 100 % offline; sin plugins, sin nube, sin colaboración multiusuario, sin móvil. | PASS |

## Arquitectura de Cambios para 007

### 1. Orquestación v2 completa en `VaultService` (`crates/vault_core/src/service.rs`)

Durante la auditoría del código actual se identificó que `VaultService` aún mantenía restos de v1 al hidratar e indexar notas:
- `hydrate_indexes` y `index_note` deben extraer `tags` (`self.parser.extract_tags`) y `properties` (`self.parser.extract_properties`) e inyectarlos en `graph.upsert_note_tags(path, &tags)` y `search.upsert_note_metadata(path, &tags, &properties)`.
- `document` debe poblar `properties` y `tags` reales desde `self.parser` (actualmente devolvía colecciones vacías).
- `note_title` debe omitir el bloque YAML frontmatter (`--- ... ---`) antes de buscar el primer encabezado H1 (`# `), evitando falsos positivos con comentarios YAML.
- `recover_from_disk` reutiliza `hydrate_indexes` con `tolerate_unreadable = true`, garantizando reconstrucción completa e idéntica de grafo unificado (notas + etiquetas) e índice de búsqueda (texto + etiquetas + propiedades).

### 2. Concurrencia optimista y recuperación del Watcher (`crates/vault_core/src/service.rs`, `src-tauri/src/lib.rs`)

- **Concurrencia optimista (`FR-004`)**: Ya soportada en el contrato congelado (`NoteDocument.revision`, `guardar_nota(path, content, expected_revision)`, `VaultError::Conflict`). `VaultService::save_note` delega en `LocalVaultStorage::save_note_if_current`, que compara la revisión en disco antes de escribir atómicamente y preserva tanto el archivo externo como el borrador ante desajuste. Se documentará explícitamente la ventana de carrera frente a herramientas externas no cooperativas durante el reemplazo atómico.
- **Recuperación determinista del Watcher (`FR-003`)**: `retry_reconciliation` en `src-tauri/src/lib.rs` ya ejecuta 3 reintentos breves (`[50, 150, 300] ms`) ante `VaultError::IoError` y recurre a `service.recover_from_disk(generation)` si el error persiste. Se completará `forward_vault_events` para que, tras un `recover_from_disk(generation) == Ok(true)`, emita un evento coherente `vault-changed` hacia la UI de modo que el frontend refresque árbol e índices sin quedar desincronizado.
- **Aislamiento de sesiones**: El contador monótono `generation` garantiza que eventos tardíos o reintentos de una bóveda cerrada o reabierta nunca muten ni emitan sobre la nueva sesión.

### 3. Integración nativa de escritorio (`src/services/ipc.ts`, `src/App.tsx`, `src/components/`)

- Verificar que `IPC_MODE` selecciona el transporte Tauri por defecto cuando corre en escritorio y permite selección explícita del `MockVaultProvider` en pruebas (`vitest`).
- Verificar que el flujo de conflicto (`VaultError::Conflict`), renombrado/borrado de nota activa con borrador, eventos `vault-changed` y las vistas v2 (explorador dividido, Quick Switcher `Ctrl+O`, Command Palette `Ctrl+P`, calendario diario, rotación Live Preview / Lectura / Fuente estilizada, Configuraciones `.markman/`, propiedades, Outline, bloques `` ``` ``/`~~~`, grafo interactivo con filtro de etiquetas) funcionen sin regresiones bajo el transporte nativo.

### 4. Suite automatizada de QA y Puertas de Constitución v2.0.0 (`crates/vault_core/tests/`, `src/__tests__/`, `scripts/`)

- **Suite de servicio (`crates/vault_core/tests/vault_service.rs`)**:
  - Cobertura de los 12 casos de uso sobre `tempfile` (incluyendo `.markman/config.json`, `.markman/themes/*.json`, `#tag`, `prop:valor` y `VaultGraphSnapshot`).
  - Prueba de consistencia tras **200 mutaciones mixtas** (crear, editar, renombrar, borrar notas con enlaces, frontmatter y etiquetas) comparando los índices incrementales (búsqueda, `#tag`, `prop:valor`, `properties`, `tags`, `VaultGraphSnapshot`, `backlinks`, `broken_links`) contra una reconstrucción limpia desde disco.
  - Pruebas de concurrencia y conflicto (barreras deterministas, supresión de eco propio, aislamiento de sesión al reabrir la misma carpeta, reintento y recuperación del watcher).
- **Puertas de Constitución v2.0.0 (`crates/vault_core/tests/constitution_gates.rs` o script verificable)**:
  - *Zero-Collision*: escaneo estático de imports en `crates/vault_core/src/{storage,parser,renderer,graph,search}` y ausencia de `tauri` en `crates/vault_core/Cargo.toml`.
  - Frontera IPC `src-tauri/src/lib.rs`: cada `#[tauri::command]` ≤ 15 líneas efectivas y cero `panic!`/`unwrap()`/`expect()` fuera de `#[cfg(test)]`.
  - Seguridad: pruebas explícitas de *path-traversal* (notas `.md` y `.markman/`) y payloads XSS en el renderizador.
  - Memoria: verificación de ausencia de caché global de HTML en `VaultService`.
  - Paridad de contratos: prueba verificando que los tipos y 12 comandos de `domain.rs` coinciden con `src/types/contracts.ts` y `src/services/ipc.ts`.

### 5. QA de escritorio y Benchmarks (`specs/007-integration-and-qa/qa-linux.md`, `qa-windows.md`, `scripts/bench-desktop.sh`)

- **Núcleo**: Ejecutar `index_performance.rs` e `index_memory.rs` sobre fixture de 1.000 notas / ≥ 5.000 enlaces / ~500 palabras y registrar resultados frente a los objetivos de 004 (`250 ms`, `15 ms`, `5 ms`, `25 MB`).
- **Escritorio**: Script/protocolo reproducible (`scripts/bench-desktop.sh` + `quickstart.md`) para medir en Linux (Fedora) el arranque hasta interacción, RAM en reposo sin bóveda y RAM con el fixture de 1.000 notas (árbol completo de procesos, ≥ 5 ejecuciones, mediana y rango). Si existe un editor Electron instalado localmente (p. ej. Obsidian o VS Code), ejecutar el mismo protocolo; en caso contrario, dejar documentada la tabla lista para ejecución manual.
- **Checklists multiplataforma**:
  - `specs/007-integration-and-qa/qa-linux.md`: actualizado a v2 y ejecutado en Linux (Fedora).
  - `specs/007-integration-and-qa/qa-windows.md`: actualizado a v2 y marcado explícitamente como pendiente de ejecución manual en Windows antes de publicar (`SC-003`).

## Estructura de Artefactos de Fase 007

```text
specs/007-integration-and-qa/
├── spec.md                     # Especificación clarificada (Session 2026-12-15)
├── plan.md                     # Este plan técnico
├── research.md                 # Decisiones técnicas y auditoría del estado actual
├── data-model.md               # Entidades de sesión, concurrencia, QA y benchmarks
├── contracts/
│   └── ipc-integration.md      # Contrato consolidado de 12 comandos IPC + evento vault-changed
├── quickstart.md               # Guía ejecutable de validación, QA y benchmarks
├── qa-linux.md                 # Checklist y registro de ejecución en Linux (Fedora)
├── qa-windows.md               # Checklist v2 pendiente de ejecución manual en Windows
└── tasks.md                    # Tareas ordenadas por historia (generado por /speckit-tasks)
```

## Orden de Entrega

**US1** (orquestación v2 de 12 casos de uso en `VaultService` y pruebas `tempfile`) → **US2** (concurrencia optimista, aislamiento de sesión y recuperación del watcher) → **US3** (integración nativa y verificación de flujo UI v2) → **US4** (consistencia de 200 mutaciones, puertas automatizadas de Constitución v2.0.0 y QA Linux/Windows) → **US5** (benchmarks del núcleo vs 004 y protocolo/mediciones de escritorio + comparador Electron).
