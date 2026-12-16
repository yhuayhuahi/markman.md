# Investigación y Decisiones Técnicas — Fase 007

**Feature**: `007-integration-and-qa` · **Fecha**: 2026-12-15

## 1. Concurrencia optimista sin romper el contrato congelado (`FR-004`)

- **Decision**: Reutilizar la concurrencia optimista ya presente en el contrato congelado (`NoteDocument.revision`, `guardar_nota(path, content, expected_revision)` y `VaultError::Conflict`) respaldada por `LocalVaultStorage::save_note_if_current` en `crates/vault_core/src/storage/`.
- **Rationale**: Al auditar `crates/vault_core/src/domain.rs`, `crates/vault_core/src/service.rs` y `src-tauri/src/lib.rs`, las firmas y tipos para el token de revisión ya están implementados y espejados en `src/types/contracts.ts`. No se requiere ningún cambio disruptivo al contrato ni migración de consumidores.
- **Alternatives considered**:
  - Detección solo en UI vía `vault-changed`: descartada porque existe una ventana en la que un autosave puede ocurrir antes de que el evento del SO llegue a la UI, sobreescribiendo silenciosamente cambios externos.
  - Añadir un segundo campo de versión (`mtime` + hash): innecesario porque `note_revision(&content)` ya detecta cualquier cambio de contenido de forma determinista e independiente de la resolución del reloj del sistema de archivos.
- **Límite documentado**: Frente a un proceso externo no cooperativo que reemplace el archivo *exactamente* entre la lectura de comprobación y el `rename` atómico dentro de `save_note_if_current`, los sistemas de archivos POSIX/Windows sin *advisory locks* compartidos permiten una carrera de microsegundos. `VaultService` serializa todas las escrituras propias mediante el `Mutex<VaultService>` en `AppState` y documenta explícitamente este límite de SO en QA.

## 2. Brechas de integración v2 detectadas en `VaultService` (`FR-001`)

- **Decision**: Completar el cableado v2 en `crates/vault_core/src/service.rs` para que `hydrate_indexes`, `index_note` y `document` invoquen `parser.extract_properties` y `parser.extract_tags`, actualizando `graph.upsert_note_tags` y `search.upsert_note_metadata`, y que `note_title` ignore bloques YAML frontmatter (`--- ... ---`).
- **Rationale**: La inspección directa de `service.rs` mostró que `document()` devolvía `properties: BTreeMap::new()` y `tags: Vec::new()`, y que ni `hydrate_indexes()` ni `index_note()` alimentaban etiquetas al grafo unificado ni metadatos al índice de búsqueda. Corregirlo es imprescindible para cumplir `FR-001` y `SC-001` (búsqueda `#tag`, `prop:valor` y `VaultGraphSnapshot` unificado).
- **Alternatives considered**:
  - Mover la extracción a `graph/` o `search/`: prohibido por el Principio II (*Zero-Collision*), que exige que solo `service.rs` coordine `parser/`, `graph/` y `search/`.

## 3. Recuperación determinista del File Watcher (`FR-003`)

- **Decision**: Mantener la política de reintento acotado (`[50, 150, 300] ms` ante `VaultError::IoError`) en `retry_reconciliation` y, cuando un error persista o exista desbordamiento de eventos, ejecutar `VaultService::recover_from_disk(generation)` y emitir un evento coherente `vault-changed` hacia la UI solo si la sesión (`generation`) sigue activa.
- **Rationale**: Evita bucles infinitos ante archivos bloqueados temporalmente por editores externos, garantiza convergencia total de índices RAM con el disco tras ráfagas (como `git checkout`) y asegura que la UI recargue árbol/nota activa sin quedar desincronizada tras una recuperación.
- **Alternatives considered**:
  - Reconstrucción inmediata sin reintentos: penaliza innecesariamente escrituras transitorias de editores externos.
  - Exponer solo un error a la UI sin reconstrucción: degradaría la experiencia y violaría la garantía de consistencia automática de `FR-003`.

## 4. Puertas automatizadas de la Constitución v2.0.0 (`FR-002`)

- **Decision**: Implementar una suite de pruebas automatizadas (`crates/vault_core/tests/constitution_gates.rs` y pruebas de paridad en frontend) que verifiquen de forma determinista y sin falsos positivos:
  1. Ausencia de dependencia `tauri` en `crates/vault_core/Cargo.toml`.
  2. Cero importaciones cruzadas entre `storage/`, `parser/`, `renderer/`, `graph/` y `search/`.
  3. Límite de ≤ 15 líneas efectivas por `#[tauri::command]` y cero `panic!`/`unwrap()`/`expect()` en código no-test de `src-tauri/src/`.
  4. Cobertura de *path-traversal* (notas `.md` y `.markman/`) y payloads XSS en el renderizador.
  5. Ausencia de caché global de HTML en `VaultService`.
  6. Paridad de los 12 comandos y DTOs entre `domain.rs`, `src/types/contracts.ts` y `src/services/ipc.ts`.
- **Rationale**: Convierte las reglas vinculantes de la Constitución v2.0.0 en checks ejecutables con `cargo test --workspace` y `npm test`.
- **Alternatives considered**:
  - Validación únicamente manual en checklist: descartada por riesgo de regresiones silenciosas.

## 5. Estrategia multiplataforma y Benchmarks de Escritorio (`SC-003`, `SC-004`)

- **Decision**:
  - Ejecutar la validación completa en Linux (Fedora) y mantener `qa-windows.md` actualizado con los pasos v2 y marcado como pendiente de ejecución manual en Windows antes de publicar.
  - Reutilizar el fixture de 004 (1.000 notas, ≥ 5.000 enlaces, ~500 palabras/nota) para los benchmarks del núcleo (`index_performance.rs`, `index_memory.rs`) y proporcionar un script reproducible en Linux (`scripts/bench-desktop.sh`) que mida arranque hasta interacción y RSS del árbol completo de procesos (sin bóveda y con bóveda cargada, ≥ 5 ejecuciones, mediana y rango), ejecutando el comparador Electron si está instalado localmente o dejando la tabla lista para completarla manualmente.
- **Rationale**: Maximiza la evidencia medible y reproducible en el entorno actual sin bloquear el cierre ni fabricar métricas de un SO o comparador no presente.
- **Alternatives considered**:
  - Simular métricas de Windows o Electron: inaceptable para rigor de QA.
