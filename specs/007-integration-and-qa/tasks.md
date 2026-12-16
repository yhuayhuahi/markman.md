---

description: "Lista de tareas para la fase 007 — Integración y QA (v2)"
---

# Tasks: 007-integration-and-qa

**Input**: Documentos de diseño en `/specs/007-integration-and-qa/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/ipc-integration.md`, `quickstart.md`)

**Tests**: Requeridos explícitamente por la especificación (US1–US5, FR-001–FR-007, SC-001–SC-004 y puertas de la Constitución v2.0.0).

**Organization**: Tareas agrupadas por historia de usuario en orden de prioridad (`US1` → `US2` → `US3` → `US4` → `US5`), dejando la ejecución manual en Windows al final como pendiente tras validar todo en Linux (Fedora).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Puede ejecutarse en paralelo (archivos distintos, sin dependencia de tareas incompletas)
- **[Story]**: Historia de usuario asociada (`[US1]`..`[US5]`; omitido en Setup, Foundational y Polish)
- Todas las tareas especifican rutas exactas de archivo.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirmar línea base del workspace y paridad del contrato congelado antes de introducir cambios de integración y QA.

- [X] T001 Ejecutar la línea base del workspace (`cargo test --workspace`, `npm run typecheck`, `npm run build`, `npm test`) y registrar versiones de herramientas en `specs/007-integration-and-qa/qa-linux.md`
- [X] T002 [P] Auditar `crates/vault_core/src/domain.rs`, `src/types/contracts.ts`, `src/services/ipc.ts` y `src-tauri/src/lib.rs` contra `specs/007-integration-and-qa/contracts/ipc-integration.md` para confirmar paridad de los 12 comandos IPC, `VaultError` y `ExternalChangeEvent`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Cerrar las dos brechas de integración v2 detectadas en `VaultService` y el retransmisor del watcher antes de ejecutar las suites de US1–US5.

**⚠️ CRITICAL**: Completar esta fase antes de iniciar las pruebas y validaciones de historias de usuario.

- [X] T003 Cablear la extracción v2 (`extract_properties`, `extract_tags`) en `crates/vault_core/src/service.rs` dentro de `hydrate_indexes`, `index_note`, `recover_from_disk` y `document` (alimentando `graph.upsert_note_tags` y `search.upsert_note_metadata` sobre `VaultSession.paths`, `VaultSession.graph` y `VaultSession.search` según `specs/007-integration-and-qa/data-model.md`) y omitir bloques YAML frontmatter (`--- ... ---`) en `note_title`
- [X] T004 Actualizar `forward_vault_events` en `src-tauri/src/lib.rs` para emitir un evento coherente `vault-changed` hacia la UI cuando `recover_from_disk(generation)` retorne `Ok(true)` tras agotar reintentos en `retry_reconciliation`, respetando `VaultSession.generation` y `VaultSession.events` según `specs/007-integration-and-qa/data-model.md`

**Checkpoint**: `VaultService` hidrata/reindexa propiedades y etiquetas v2 y el watcher notifica recuperaciones completas sin eventos obsoletos.

---

## Phase 3: User Story 1 — Trabajar con una bóveda real (Priority: P1) 🎯 MVP

**Goal**: Verificar extremo a extremo los 12 casos de uso sobre una bóveda real `tempfile`, asegurando que disco, árbol, propiedades, etiquetas, grafo unificado y búsqueda permanecen sincronizados.

**Independent Test**: Ejecutar `cargo test -p vault_core --test vault_service` contra bóvedas `tempfile` sin montar la UI.

- [X] T005 [US1] Ampliar `crates/vault_core/tests/vault_service.rs` con pruebas `tempfile` para los 12 casos de uso (`abrir_boveda` excluyendo `.markman/`, `leer_nota` con `properties`, `tags` y HTML sanitizado con código ` ``` `/`~~~`, callouts y matemáticas, `guardar_nota`, `crear_nota` reparando enlaces rotos, `eliminar_nota`, `renombrar_nota`, `previsualizar_md` sin efectos laterales, `buscar_notas` con `#tag` y `prop:valor`, `leer_config`, `guardar_config`, `listar_temas` y `obtener_grafo` retornando `VaultGraphSnapshot`)
- [X] T006 [US1] Añadir pruebas de preservación de estado ante errores tipados (`VaultNotOpen`, `NotFound`, `AlreadyExists`, `InvalidName`, `PathTraversal`) en `crates/vault_core/tests/vault_service.rs` comprobando que `VaultSession.paths`, `VaultSession.graph` y `VaultSession.search` (según `specs/007-integration-and-qa/data-model.md`) permanecen intactos cuando el disco no cambia
- [X] T007 [US1] Corregir cualquier discrepancia funcional detectada por T005–T006 en `crates/vault_core/src/service.rs` hasta aprobar `cargo test -p vault_core --test vault_service`

**Checkpoint**: US1 completamente funcional y verificable de forma independiente (MVP de integración del núcleo).

---

## Phase 4: User Story 2 — Editar desde la aplicación y desde fuera (Priority: P1)

**Goal**: Garantizar concurrencia optimista, preservación de borrador y disco ante edición externa, aislamiento de sesiones al cambiar o reabrir bóveda y recuperación determinista del watcher.

**Independent Test**: Ejecutar pruebas de barreras deterministas y watcher real con plazo acotado en `crates/vault_core/tests/vault_service.rs` y pruebas de retransmisión en `src-tauri/src/lib.rs`.

- [X] T008 [US2] Añadir pruebas de concurrencia optimista con barreras en `crates/vault_core/tests/vault_service.rs` validando `NoteDocument.revision` y `expected_revision` (según `specs/007-integration-and-qa/data-model.md`): `VaultError::Conflict` sin sobreescribir el disco, supresión de eco propio y detección de un segundo cambio externo antes de confirmar sobrescritura
- [X] T009 [US2] Añadir pruebas de aislamiento de sesiones y recuperación del watcher real en `crates/vault_core/tests/vault_service.rs` validando `VaultSession.generation` y `VaultSession.events` (según `specs/007-integration-and-qa/data-model.md`) al reabrir la misma carpeta, recibir eventos agrupados/duplicados, reconciliar un cambio externo real dentro de un plazo acotado (`< 1 s`) y ejecutar `recover_from_disk`
- [X] T010 [P] [US2] Añadir prueba unitaria en `src-tauri/src/lib.rs` verificando que la recuperación tras error persistente de reconciliación emite `vault-changed` solo cuando `recover_from_disk(generation)` retorna `Ok(true)` para la sesión vigente
- [X] T011 [US2] Documentar el límite de coordinación frente a herramientas externas no cooperativas durante la ventana comprobación-reemplazo en `specs/007-integration-and-qa/qa-linux.md` y `specs/007-integration-and-qa/qa-windows.md`

**Checkpoint**: US1 y US2 pasan sus suites de concurrencia, conflictos y aislamiento de sesiones de forma independiente.

---

## Phase 5: User Story 3 — Usar el flujo nativo desde la interfaz (Priority: P1)

**Goal**: Confirmar que la aplicación de escritorio usa el transporte Tauri por defecto, mantiene la selección explícita de mocks en pruebas y opera sin regresiones todo el flujo v2 en Linux (Fedora).

**Independent Test**: Ejecutar `npm test` (IPC, editor, backlinks, sidebar) y recorrer el binario de escritorio en Linux (Fedora) con una carpeta temporal y edición externa desde terminal.

- [X] T012 [P] [US3] Verificar y ampliar pruebas de frontend en `src/services/ipc.test.ts`, `src/components/editor/editorRevision.test.ts`, `src/components/editor/editorSession.test.ts` y `src/components/sidebar/sidebarModel.test.ts` cubriendo selección de transporte Tauri vs `MockVaultProvider`, resolución de `VaultError::Conflict` (*Recargar* / *Sobreescribir*), coordinación de renombrado/borrado de nota activa con borrador y refresco por `vault-changed`
- [X] T013 [US3] Resolver cualquier ajuste de coordinación UI/IPC detectado por T012 en `src/App.tsx` y `src/services/ipc.ts` manteniendo `npm run typecheck`, `npm run build` y `npm test` en verde
- [X] T014 [US3] Actualizar `specs/007-integration-and-qa/qa-linux.md` con el recorrido nativo v2 completo (selector nativo, explorador dividido, Quick Switcher `Ctrl+O`, Command Palette `Ctrl+P`, calendario diario, rotación Live Preview / Lectura / Fuente estilizada, autosave, Configuraciones `.markman/`, propiedades, Outline, bloques ` ``` `/`~~~`, grafo interactivo con filtro de etiquetas, búsqueda/wikilinks/backlinks, renombrado/borrado y cambio externo `< 1 s` con conflicto) y registrar `QaRunRecord.platform`, `QaRunRecord.os_version`, `QaRunRecord.commit`, `QaRunRecord.date`, `QaRunRecord.suite_results` y `QaRunRecord.manual_steps` (según `specs/007-integration-and-qa/data-model.md`) en Linux (Fedora)

**Checkpoint**: Flujo nativo v2 verificado en pruebas de frontend y recorrido en Linux (Fedora).

---

## Phase 6: User Story 4 — Verificar la consistencia antes de publicar (Priority: P2)

**Goal**: Demostrar consistencia incremental tras 200 mutaciones mixtas, automatizar todas las puertas de calidad de la Constitución v2.0.0 y preparar el checklist de Windows.

**Independent Test**: Ejecutar `cargo test --workspace` y `npm test` sobre una bóveda recién generada comprobando consistencia de 200 mutaciones y todas las puertas de la Constitución v2.0.0.

- [X] T015 [P] [US4] Añadir prueba de consistencia tras 200 mutaciones mixtas en `crates/vault_core/tests/vault_service.rs` comparando `VaultSession.paths`, `VaultSession.graph` (`VaultGraphSnapshot`, `backlinks`, `broken_links`) y `VaultSession.search` (texto plano, `#tag`, `prop:valor`, `properties`, `tags`) (según `specs/007-integration-and-qa/data-model.md`) frente a una reconstrucción limpia desde disco
- [X] T016 [P] [US4] Crear suite automatizada de puertas de calidad de la Constitución v2.0.0 en `crates/vault_core/tests/constitution_gates.rs` validando aislamiento *Zero-Collision* entre `storage/`, `parser/`, `renderer/`, `graph/` y `search/`, ausencia de `tauri` en `crates/vault_core/Cargo.toml`, comandos `#[tauri::command]` en `src-tauri/src/lib.rs` ≤ 15 líneas efectivas y sin `panic!`/`unwrap()`/`expect()` fuera de `#[cfg(test)]`, escritura atómica (sin temporales residuales ni corrupción ante fallo), rechazo de *path-traversal* (`.md` y `.markman/`), sanitización XSS, ausencia de caché global de HTML en `VaultService` y paridad de los 12 comandos/DTOs entre `crates/vault_core/src/domain.rs`, `src/types/contracts.ts` y `src/services/ipc.ts`
- [X] T017 [US4] Actualizar `specs/007-integration-and-qa/qa-windows.md` con el checklist nativo v2, las puertas de Constitución y la plantilla `QaRunRecord` (`QaRunRecord.platform`, `QaRunRecord.os_version`, `QaRunRecord.commit`, `QaRunRecord.date`, `QaRunRecord.suite_results`, `QaRunRecord.manual_steps` según `specs/007-integration-and-qa/data-model.md`) dejando la ejecución manual en Windows marcada como pendiente

**Checkpoint**: Suite de consistencia de 200 mutaciones y puertas automatizadas de la Constitución v2.0.0 en verde.

---

## Phase 7: User Story 5 — Medir arranque y memoria (Priority: P2)

**Goal**: Reproducir y registrar los benchmarks del núcleo frente a los objetivos de 004 y ejecutar el protocolo reproducible de arranque y memoria de escritorio (con comparador Electron si está disponible localmente o tabla lista para completarla).

**Independent Test**: Regenerar el fixture de 1.000 notas y repetir los comandos de `specs/007-integration-and-qa/quickstart.md` para núcleo y escritorio.

- [X] T018 [P] [US5] Ejecutar los benchmarks del núcleo en release (`cargo test -p vault_core --release --test index_performance -- --nocapture` e `index_memory`) y registrar `CoreBenchmarkResult.fixture_notes`, `CoreBenchmarkResult.fixture_links`, `CoreBenchmarkResult.avg_words`, `CoreBenchmarkResult.hydration_ms`, `CoreBenchmarkResult.query_ms`, `CoreBenchmarkResult.mutation_ms` y `CoreBenchmarkResult.index_ram_mb` (según `specs/007-integration-and-qa/data-model.md`) frente a los objetivos de 004 en `specs/007-integration-and-qa/qa-linux.md`
- [X] T019 [P] [US5] Crear el script reproducible `scripts/bench-desktop.sh` para generar el fixture de 1.000 notas (≥ 5.000 enlaces, ~500 palabras/nota) y medir ≥ 5 repeticiones de arranque hasta interacción y RSS del árbol completo de procesos (sin bóveda y con bóveda cargada, reportando mediana y rango) para `markman.md` y para un editor Electron local si está instalado
- [X] T020 [US5] Ejecutar `scripts/bench-desktop.sh` en Linux (Fedora) y registrar `DesktopBenchmarkResult.product`, `DesktopBenchmarkResult.version`, `DesktopBenchmarkResult.runs`, `DesktopBenchmarkResult.startup_interactive_ms`, `DesktopBenchmarkResult.idle_ram_no_vault_mb`, `DesktopBenchmarkResult.loaded_ram_1000_notes_mb`, `DesktopBenchmarkResult.process_tree_method` y `DesktopBenchmarkResult.comparator_status` (según `specs/007-integration-and-qa/data-model.md`) en `specs/007-integration-and-qa/qa-linux.md`

**Checkpoint**: Métricas del núcleo (vs 004) y de escritorio (protocolo reproducible + comparador) registradas en `qa-linux.md`.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Verificación final integral en Linux (Fedora) y cierre documental, dejando explícitamente pendiente la ejecución manual en Windows al final.

- [X] T021 Ejecutar la validación completa de `specs/007-integration-and-qa/quickstart.md` (`cargo test --workspace`, `npm run typecheck`, `npm run build`, `npm test`) y registrar el resumen final en verde en `specs/007-integration-and-qa/qa-linux.md`
- [X] T022 Revisar consistencia y enlaces entre `specs/007-integration-and-qa/quickstart.md`, `specs/007-integration-and-qa/qa-linux.md` y `specs/007-integration-and-qa/qa-windows.md`
- [ ] T023 [PENDIENTE — Ejecución manual en Windows] Ejecutar el recorrido nativo completo en Windows siguiendo `specs/007-integration-and-qa/qa-windows.md` y registrar los resultados finales de `QaRunRecord` antes de publicar el release (`SC-003`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: Sin dependencias; inicia de inmediato.
- **Phase 2 (Foundational)**: Depende de Phase 1; bloquea `US1`–`US5` porque habilita el cableado v2 de propiedades/etiquetas en `VaultService` y el evento de recuperación en `src-tauri`.
- **Phase 3 (US1)** → **Phase 4 (US2)** → **Phase 5 (US3)** → **Phase 6 (US4)** → **Phase 7 (US5)**: Pueden ejecutarse secuencialmente en orden de prioridad o en paralelo entre archivos disjuntos una vez completada Phase 2.
- **Phase 8 (Polish)**: Depende de US1–US5 completadas en Linux (Fedora); `T023` queda al final como tarea pendiente para ejecución manual en Windows.

### Parallel Opportunities

- **Setup**: `T002` en paralelo con la verificación de línea base `T001`.
- **US1**: `T005` y `T006` se ejecutan secuencialmente sobre `crates/vault_core/tests/vault_service.rs` antes de `T007`.
- **US2**: `T010` (`src-tauri/src/lib.rs`) puede avanzar en paralelo con `T008` → `T009` (`crates/vault_core/tests/vault_service.rs`).
- **US4**: `T015` (`vault_service.rs`) y `T016` (`constitution_gates.rs`) son archivos distintos y totalmente paralelizables.
- **US5**: `T018` (benchmarks núcleo) y `T019` (`scripts/bench-desktop.sh`) son independientes y paralelizables.

### Parallel Example: User Story 4

```bash
# Ejecutar en paralelo pruebas de consistencia y puertas de Constitución v2.0.0:
Task: "T015 [P] [US4] Consistencia de 200 mutaciones en crates/vault_core/tests/vault_service.rs"
Task: "T016 [P] [US4] Puertas de Constitución v2.0.0 en crates/vault_core/tests/constitution_gates.rs"
```

---

## Implementation Strategy

### MVP First (US1 Only)

1. Completar **Phase 1 (Setup)** y **Phase 2 (Foundational)** (`T001`–`T004`).
2. Completar **Phase 3 (US1)** (`T005`–`T007`).
3. **Validar**: `cargo test -p vault_core --test vault_service` verifica los 12 casos de uso v2 sobre `tempfile`.

### Incremental Delivery

1. `Setup + Foundational` → `VaultService` y `src-tauri` listos para v2.
2. `US1` → 12 casos de uso verificados en disco real.
3. `US2` → Concurrencia optimista, aislamiento de sesión y recuperación del watcher probados.
4. `US3` → Flujo nativo de escritorio validado en Linux (Fedora).
5. `US4` → 200 mutaciones + puertas automatizadas de Constitución v2.0.0 + `qa-windows.md` actualizado.
6. `US5` → Benchmarks del núcleo (vs 004) y protocolo/mediciones de escritorio + Electron.
7. `Polish` → Suite final verde en Linux (Fedora) + `T023` pendiente para validación manual en Windows.


---

## Phase 9: Convergence

- [X] T024 Actualizar `scripts/bench-desktop.sh` para calcular y reportar mediana y rango de `startup_interactive_ms`, `idle_ram_no_vault_mb` y `loaded_ram_1000_notes_mb` en ≥ 5 ejecuciones, reemplazar el cálculo fijo basado en `sleep 3` por sondeo de ventana/disponibilidad con respaldo explícito y documentar/ajustar la apertura del fixture en `markman.md` frente al comparador Electron per FR-007, SC-004 (partial)
- [X] T025 Sincronizar la tabla de suites automatizadas y el paso 7 en `specs/007-integration-and-qa/qa-linux.md` con los resultados reales v2 (`cargo test --workspace`, `constitution_gates`, `markman_app`, `vault_service`, `npm test` 62/62) eliminando los conteos obsoletos de v1 per FR-006, US4/AC2 (partial)
- [X] T026 Ampliar `gate_zero_collision_between_subsystems` en `crates/vault_core/tests/constitution_gates.rs` para verificar también que ninguno de los cinco submódulos importa `crate::service` y que `crates/vault_core/src/domain.rs` no importa `crate::service` ni ningún submódulo interno per FR-002, Constitution II (partial)

## Aceptación complementaria

- Linux pasó el recorrido completo de escritorio en Ubuntu WSL2 con Xvfb y el binario WebKitGTK. Windows pasó el renombrado de la nota activa y las dos opciones de resolución de conflictos.
- El usuario confirmó el borrado en Windows de `borrar-qa.md` y se comprobó en disco. [Informe de aceptación](./qa-acceptance.md)
