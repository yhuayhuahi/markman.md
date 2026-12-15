# QA de integración en Linux

**Fecha** 2026-12-15 · **Equipo** Linux `6.19.10-300.fc44.x86_64` (`x86_64`) · **Toolchain** Rust 1.100.1, Node 26.2.0

## Suites automatizadas y compilación release

| Comprobación | Comando | Resultado observado |
|---|---|---|
| Clippy workspace | `cargo clippy --offline --workspace --all-targets -- -D warnings` | Pasó con 0 advertencias y 0 errores. |
| Tests workspace (debug) | `cargo test --offline --workspace` | 57 pruebas pasaron, 0 fallaron (2 pruebas de rendimiento ignoradas en debug): `markman_app` (3), `vault_core` unitarias (43), `index_memory` (1), `link_resolution_parity` (1), `vault_service` (8, incluyendo barreras, recuperación desde disco y 200 mutaciones mixtas), `wikilink_parity` (1). |
| Frontend typecheck, tests y build | `npm run typecheck && npm test && npm run build` | `tsc --noEmit` sin errores; 40/40 pruebas pasaron (incluyendo `ipc.test.ts`, `editorRevision.test.ts`, `editorSession.test.ts`, `sidebarModel.test.ts`, `sidebarRender.test.ts`, `backlinks`); `vite build` generó `dist/`. |
| Binario release Linux | `cargo build --offline --release -p markman_app --features tauri/custom-protocol` | Compilación release completada. |

## Rendimiento del núcleo (Linux release)

Ejecutado en modo `--release` con la fixture determinista de 004 (1.000 notas, 5 enlaces por nota, 500 palabras de cuerpo por nota):

| Métrica | Medición observada | Objetivo de 004 |
|---|---:|---:|
| Hidratación del grafo y búsqueda | 61,16 ms | < 250 ms |
| Consultas de backlinks, enlaces rotos y búsqueda | 1,86 ms | < 15 ms |
| Actualización incremental de nota | 275,95 µs | < 5 ms |
| Heap vivo retenido por ambos índices | 9.250.508 bytes (8,82 MiB / 9,25 MB) | < 25 MB |
| Renderizado de nota grande (`renders_a_large_note_under_50ms`) | Pasó (0,01 s total binario) | < 50 ms |

## Recorrido interactivo de escritorio pendiente (GUI)

Las siguientes comprobaciones requieren sesión gráfica interactiva en el binario `target/release/markman_app` (o comparar en equipo local con el editor Electron de referencia):

1. Abrir una carpeta temporal desde el selector nativo en Linux y verificar navegación, edición, lectura, vista dividida, autosave, wikilinks, backlinks y búsqueda.
2. Ejercitar creación, renombrado y borrado de notas desde el sidebar, más resolución interactiva del banner de conflicto externo (`Conservar mi versión` / `Recargar externa`).
3. Medir en 5 arranques independientes de Linux el tiempo hasta la primera interacción efectiva y la memoria del árbol de procesos (en reposo y con bóveda de 1.000 notas) frente al comparador Electron.
