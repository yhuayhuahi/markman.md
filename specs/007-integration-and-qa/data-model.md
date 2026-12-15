# Modelo de Datos y Estados — Fase 007 (Integración y QA)

**Feature**: `007-integration-and-qa` · **Fecha**: 2026-12-15

Esta fase no introduce nuevas entidades persistentes en disco ni modifica el esquema de archivos `.md` o `.markman/`. Modela los estados de coordinación en tiempo de ejecución y los registros de verificación de QA y rendimiento.

## 1. Sesión de Bóveda (`VaultSession` en `VaultService`)

| Campo | Tipo | Descripción / Regla |
|-------|------|---------------------|
| `generation` | `u64` | Contador monótono incrementado en cada `open_vault` exitoso. Aísla eventos y reintentos incluso al reabrir la misma carpeta. |
| `paths` | `Option<Vec<String>>` | Catálogo ordenado de rutas `.md` relativas normalizadas (`/`), excluyendo `.markman/` y rutas ocultas. `None` implica bóveda cerrada (`VaultError::VaultNotOpen`). |
| `graph` | `MemoryLinkGraph` | Grafo dirigido unificado en RAM (nodos `Note` y `Tag`, aristas `Wikilink` y `Tag`, `backlinks`, `broken_links`). 100 % reconstruible desde disco. |
| `search` | `MemorySearchIndex` | Índice liviano en RAM de texto plano, `#etiquetas` y propiedades YAML (`prop:valor`). 100 % reconstruible desde disco. |
| `events` | `Option<Receiver<ExternalChangeEvent>>` | Receptor del *File Watcher* transferido exactamente una vez al adaptador `src-tauri` por sesión. |

**Transiciones de estado**:
- `Closed` → `Open(gen = g + 1)`: solo tras escanear el árbol e hidratar `graph` (enlaces + etiquetas) y `search` (texto + metadatos) con éxito; ante error conserva la sesión previa intacta.
- `Open(g)` → `Open(g)` (mutación interna o reconciliación externa): serializada bajo el lock de `VaultService`; actualiza `paths`, `graph` y `search` antes de retornar o emitir `vault-changed`.
- `Open(g)` → `Recovered(g)`: ante error persistente de reconciliación o desbordamiento del watcher, `recover_from_disk(g)` reconstruye `paths`, `graph` y `search` desde disco y emite un evento coherente de refresco si `g` sigue vigente.

## 2. Token de Revisión y Conflicto (`NoteDocument.revision`)

| Campo | Tipo | Regla |
|-------|------|-------|
| `revision` | `String` | Huella determinista del contenido UTF-8 leída en `leer_nota` / retornada tras `crear_nota`, `guardar_nota` y `renombrar_nota`. |
| `expected_revision` | `String` (parámetro de `guardar_nota`) | Revisión base sobre la que se editó el borrador. |

**Regla de validación (`FR-004`)**:
- Si la revisión actual del archivo en disco coincide con `expected_revision` → escritura atómica (`temp -> sync -> rename`) y actualización incremental de índices.
- Si difiere → `VaultError::Conflict(path)` sin modificar disco ni índices. La UI conserva el borrador y ofrece:
  - **Recargar**: invoca `leer_nota(path)` y reemplaza el borrador con la versión en disco.
  - **Sobreescribir**: obtiene la revisión vigente en disco (o reenvía con la revisión actual confirmada por el usuario) y ejecuta `guardar_nota`; si vuelve a cambiar antes de confirmar, se reitera la resolución.

## 3. Registro de QA y Benchmarks (`qa-linux.md`, `qa-windows.md`)

| Entidad | Campos principales | Regla de validación |
|---------|--------------------|---------------------|
| `QaRunRecord` | `platform`, `os_version`, `commit`, `date`, `suite_results` (`cargo test`, `typecheck`, `build`, `npm test`, `constitution_gates`), `manual_steps[]` (`pass`/`fail`/`pending`) | Linux (Fedora) debe registrar todos los pasos aprobados; Windows queda actualizado con pasos `pending` hasta su ejecución manual previa al release (`SC-003`). |
| `CoreBenchmarkResult` | `fixture_notes` (1.000), `fixture_links` (≥ 5.000), `avg_words` (~500), `hydration_ms` (≤ 250), `query_ms` (≤ 15), `mutation_ms` (≤ 5), `index_ram_mb` (≤ 25) | Contrastado directamente con los umbrales de 004 (`SC-004`). |
| `DesktopBenchmarkResult` | `product`, `version`, `runs` (≥ 5), `startup_interactive_ms` (mediana y rango), `idle_ram_no_vault_mb` (mediana y rango), `loaded_ram_1000_notes_mb` (mediana y rango), `process_tree_method`, `comparator_status` (`executed` \| `pending_manual`) | Misma máquina, fixture y método de árbol de procesos (`RSS` acumulado). |
