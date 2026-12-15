# Tareas de la fase 007 — Integración y QA

[Especificación](./spec.md) · [Plan](./plan.md)

## Historias y puntos por rol

| Historia | Rol responsable | Prioridad | Puntos provisionales |
|---|---|---|---:|
| US1 · Bóveda y ocho casos de uso | Integración del núcleo | P1 | 8 |
| US2 · Watcher, concurrencia y conflictos | Integración del núcleo | P1 | 8 |
| US3 · Flujo nativo en escritorio | Frontend y Tauri | P1 | 8 |
| US4 · Suite de integración y aceptación | QA | P2 | 5 |
| US5 · Benchmark comparativo | QA y rendimiento | P2 | 5 |
| **Total** | | | **34** |

Por rol, la distribución es **16** para integración del núcleo, **8** para frontend y Tauri, **5** para QA y **5** para QA y rendimiento. Reestimar US2 si se aprueba un cambio de contrato de mayor alcance.

## Fase 1 · Preparación

- [x] T001 Confirmar que 002–006 están integradas en `main`, levantar la línea base de pruebas e inventariar contratos y puntos de montaje. [FR-001, FR-005]
- [x] T002 [US2] Diseñar y revisar la precondición del guardado, el flujo de conflicto y los casos de carrera. Si requiere cambio de contrato congelado, aprobarlo en un cambio dedicado antes de implementar sus consumidores. [FR-004]

## Fase 2 · Servicio de bóveda

- [x] T003 [US1] Componer los módulos reales en `service.rs` e implementar apertura transaccional de sesión, hidratación, lectura, previsualización y búsqueda. [FR-001, FR-002]
- [x] T004 [US1] Implementar creación, guardado, renombrado y borrado con actualización del catálogo y de los dos índices después de persistir. Definir recuperación si el estado derivado queda incompleto. [FR-001, FR-002]
- [x] T005 [US1] Añadir pruebas de los ocho casos de uso, fallos y reapertura con directorios `tempfile`. [SC-001]

## Fase 3 · Watcher y concurrencia

- [x] T006 [US2] Integrar el watcher con el servicio. Reconciliar creación, edición, renombrado y borrado antes de publicar eventos. Filtrar eventos propios, duplicados y sesiones anteriores. [FR-003]
- [x] T007 [US2] Implementar la precondición de escritura aprobada en T002 y los errores de conflicto. Cubrir el primer conflicto y la revalidación al guardar por decisión explícita. [FR-004]
- [x] T008 [US2] Probar con barreras guardados rápidos, cambios externos antes de la notificación, cambios durante la resolución y cambio de bóveda. Ejercitar también el watcher real con plazo acotado. [SC-002]

## Fase 4 · UI nativa

- [x] T009 [US3] Conectar el receptor del servicio al retransmisor Tauri y verificar su ciclo de vida por bóveda. [FR-003, FR-005]
- [x] T010 [US3] Seleccionar el transporte nativo por defecto y configurar el mock explícito en pruebas. Verificar DTO, errores y eventos en ambos transportes. [FR-005]
- [x] T011 [US3] Montar explorador, editor y backlinks desde `App.tsx`. Conectar selección, búsqueda y navegación; coordinar borrador, renombrado, borrado y conflicto externo. [FR-004, FR-005]
- [x] T012 [US3] Validar la apertura nativa, los tres modos, el autosave, los wikilinks, los backlinks y la búsqueda en el binario de escritorio. [SC-003]

## Fase 5 · Aceptación y métricas

- [x] T013 [US4] Automatizar la comparación de ambos índices con una reconstrucción tras 200 mutaciones mixtas y sumar las suites de componentes al comando de pruebas frontend. [SC-001, FR-006]
- [ ] T014 [US4] Ejecutar las suites y el recorrido de escritorio en Windows y Linux. Registrar comandos, plataformas, resultados y cualquier paso pendiente. [SC-002, SC-003]
- [x] T015 [P] [US5] Preparar el fixture determinista y el protocolo de medición. Registrar comparador, versión, configuración y cómo se miden arranque y memoria. Puede empezar tras T001. [FR-007]
- [ ] T016 [US5] Medir el núcleo y los builds de distribución, comparar contra los objetivos de 004 y publicar el comparativo de escritorio junto con los datos y pasos de reproducción. Depende de T014 y T015. [SC-004]

## Dependencias

T003–T005 establecen el servicio base. T006–T008 requieren ese servicio y T007 depende de la decisión de T002. T009–T012 conectan el servicio y la UI. T013–T014 verifican el conjunto. Un paso no ejecutado se registra como pendiente en la evidencia de QA.

## Validación en Windows

- Rust 1.100.1 · `cargo test -p vault_core --locked` pasó con 49 pruebas y 2 pruebas de rendimiento omitidas en modo debug. Las cuatro pruebas de servicio usan bóvedas temporales en disco.
- Rust 1.100.1 · `cargo check --workspace --locked` pasó, incluido el adaptador Tauri.
- Node 26.2.0 · `npm run typecheck`, `npm test` (36 pruebas) y `npm run build` pasaron.
- El recorrido de escritorio en Windows y la comparación tras 200 mutaciones pasaron. El informe incluye las mediciones de núcleo y escritorio y los límites del protocolo. La aceptación complementaria documenta el recorrido gráfico en Linux y las acciones de gestión verificadas. Siguen pendientes las series de escritorio hasta la primera interacción efectiva. [QA de Windows](./qa-windows.md)

## Aceptación complementaria

- Linux pasó el recorrido completo de escritorio en Ubuntu WSL2 con Xvfb y el binario WebKitGTK. Windows pasó el renombrado de la nota activa y las dos opciones de resolución de conflictos.
- El usuario confirmó el borrado en Windows de `borrar-qa.md` y se comprobó en disco. [Informe de aceptación](./qa-acceptance.md)

## Phase 6: Convergence

- [x] T017 CRITICAL: Fix `clippy::collapsible_if` errors in `crates/vault_core/src/service.rs` so `cargo clippy --workspace --all-targets -- -D warnings` passes cleanly per Constitution VII (contradicts)
- [x] T018 Update `specs/001-core-foundation/data-model.md` to document `NoteDocument.revision` and `VaultError::Conflict` for full contract parity with `domain.rs`, `src/types/contracts.ts`, and `ipc-contracts.md` per Plan §1 / Constitution IV (partial)
- [x] T019 Add barrier-coordinated concurrency tests in `crates/vault_core/tests/vault_service.rs` (rapid saves, vault switch during pending operations/events) and a second-change-during-resolution test in `src/components/editor/editorRevision.test.ts` per SC-002 / US2 / T008 (partial)
- [ ] T020 Execute and document the Linux test suites and desktop walkthrough (plus UI create/rename/delete and interactive conflict resolution) in `specs/007-integration-and-qa/` per SC-003 / FR-006 / T014 (partial) — *Suites, release y métricas en Fedora documentados en `qa-linux.md`. En Ubuntu WSL2 se verificaron el flujo gráfico, el renombrado, el borrado y ambas opciones de conflicto. El borrado desde Windows quedó confirmado y verificado en disco. Queda por verificar la creación desde la UI*
- [x] T021 Add a disk-rebuild recovery path in `crates/vault_core/src/service.rs` and invoke it from `src-tauri/src/lib.rs` when external-change reconciliation exhausts transient retries per Plan §1 / Edge Cases / T004 (partial)
- [x] T022 Extend `src/services/ipc.test.ts` to verify `MockVaultProvider` `Conflict` handling and `tauriProvider` command/argument/error/event parity per FR-005 / T010 (partial)
- [ ] T023 Complete desktop benchmark measurements for time-to-interactive and 5 independent loaded-vault runs and record reproducible results in `specs/007-integration-and-qa/` per SC-004 / US5 / FR-007 / T016 (partial)
