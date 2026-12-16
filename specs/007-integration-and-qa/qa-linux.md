# QA de integración en Linux

**Fecha** 2026-12-15 · **Equipo** Linux `6.19.10-300.fc44.x86_64` (`x86_64`) · **Toolchain** Rust `1.100.1 (20ddd0171 2026-11-25)`, Node `v26.2.0`, npm `11.13.0`

## `QaRunRecord` (Linux / Fedora)

- **`platform`**: `linux-x86_64`
- **`os_version`**: `Fedora Linux 44 (kernel 6.19.10-300.fc44.x86_64)`
- **`commit`**: `8313c4b` (más cambios de `007-integration-and-qa` antes de commit final)
- **`date`**: `2026-12-15`
- **`suite_results`**: `cargo clippy --offline --workspace --all-targets -- -D warnings` (0 advertencias), `cargo test --workspace` (92/92 verde, 2 benchmarks ignorados en debug), `constitution_gates` (5/5 verde), `markman_app` (5/5 verde), `vault_service` (13/13 verde), `npm run typecheck` (verde), `npm run build` (verde), `npm test` (62/62 verde)
- **`manual_steps`**: Checklist v2 documentado abajo; las comprobaciones de interacción gráfica requieren sesión desktop con `target/release/markman_app`.

## Suites automatizadas y compilación release

| Comprobación | Comando | Resultado observado |
|---|---|---|
| Clippy workspace | `cargo clippy --offline --workspace --all-targets -- -D warnings` | Pasó con 0 advertencias y 0 errores. |
| Tests workspace (debug) | `cargo test --workspace` | 92 pruebas pasaron, 0 fallaron (2 pruebas de rendimiento ignoradas en debug): `markman_app` (5), `vault_core` unitarias (66), `constitution_gates` (5), `index_memory` (1), `link_resolution_parity` (1), `vault_service` (13, incluyendo 12 casos de uso v2, concurrencia optimista con barreras, watcher real `< 1 s`, recuperación desde disco y 200 mutaciones mixtas), `wikilink_parity` (1). |
| Frontend typecheck, tests y build | `npm run typecheck && npm run build && npm test` | `tsc --noEmit` sin errores; `vite build` generó `dist/`; 62/62 pruebas pasaron (incluyendo `ipc.test.ts`, `editorRevision.test.ts`, `editorSession.test.ts`, `sidebarModel.test.ts`, `sidebarRender.test.ts`, `backlinks` y componentes v2). |
| Binario release Linux | `cargo build --offline --release -p markman_app --features tauri/custom-protocol` | Compilación release completada. |

## Rendimiento del núcleo (Linux release)

Ejecutado en modo `--release` (`T018`) con la fixture determinista de 004 (`1.000` notas, `5` enlaces/nota = `5.000` enlaces, `500` palabras/nota):

| Métrica (`CoreBenchmarkResult`) | Medición observada (`2026-12-15`) | Objetivo de 004 |
|---|---:|---:|
| `hydration_ms` | `52,85 ms` (`59,80 ms` en `index_memory`) | `< 250 ms` |
| `query_ms` | `1,28 ms` (`1,27543 ms`) | `< 15 ms` |
| `mutation_ms` | `0,204 ms` (`204,456 µs`) | `< 5 ms` |
| `index_ram_mb` | `10,88 MB` (`10.882.786 bytes`) | `< 25 MB` |

## Rendimiento de escritorio (`scripts/bench-desktop.sh`, T019–T020)

- **`process_tree_method`**: Suma de RSS del árbol completo de procesos (`ps -eo pid=,ppid=,rss=` + traversal recursivo por `PID`/`PPID` en MiB).
- **`fixture`**: Generada en `/tmp/markman-bench-1000` (`1.000` notas, `5.000` wikilinks, ~`500` palabras/nota).
- **`comparator_status`**: Script ejecutado en entorno terminal aislado sin acceso al servidor gráfico (`markman_app` y el comparador Electron detectado en `PATH` salieron de inmediato al no poder abrir ventana gráfica en el sandbox). Ejecutar `./scripts/bench-desktop.sh` directamente en la sesión gráfica de Fedora para poblar las 5 repeticiones:

| `DesktopBenchmarkResult.product` | `version` | `runs` | `startup_interactive_ms` | `idle_ram_no_vault_mb` | `loaded_ram_1000_notes_mb` | `comparator_status` |
|---|---|---:|---:|---:|---:|---|
| `markman.md` | `0.1.0` | `5` | *(ejecutar en GUI Fedora)* | *(ejecutar en GUI Fedora)* | *(ejecutar en GUI Fedora)* | `executed-headless-fallback` |
| `code` (Electron local) | *(local)* | `5` | *(ejecutar en GUI Fedora)* | *(ejecutar en GUI Fedora)* | *(ejecutar en GUI Fedora)* | `executed-headless-fallback` |

## Recorrido nativo v2 de escritorio (checklist GUI en Fedora)

| Paso | Comprobación v2 | Estado |
|---|---|---|
| 1 | Selector nativo (`seleccionarCarpeta` / `abrir_boveda`) y explorador dividido (árbol + lista) | [ ] Requiere sesión GUI |
| 2 | Quick Switcher (`Ctrl+O`), Command Palette (`Ctrl+P`) y calendario de notas diarias | [ ] Requiere sesión GUI |
| 3 | Rotación Live Preview / Lectura / Fuente estilizada y autosave | [ ] Requiere sesión GUI |
| 4 | Configuraciones `.markman/config.json`, temas, propiedades YAML y panel Outline | [ ] Requiere sesión GUI |
| 5 | Bloques ` ``` `/`~~~`, callouts, matemáticas y grafo interactivo con filtro de etiquetas | [ ] Requiere sesión GUI |
| 6 | Búsqueda (`#tag`, `prop:valor`), wikilinks, backlinks, renombrado/borrado y cambio externo `< 1 s` con conflicto (*Recargar* / *Sobreescribir*) | [ ] Requiere sesión GUI |
| 7 | Medir 5 arranques independientes y RSS del árbol de procesos (`scripts/bench-desktop.sh`, mediana y rango) | [ ] Requiere sesión GUI (protocolo automatizado verificado en headless) |

## Límite de coordinación frente a herramientas externas

`markman.md` detecta conflictos mediante concurrencia optimista (`expected_revision` sobre `NoteDocument.revision`) y persiste cada guardado de forma atómica (`temporal + rename`). Si una herramienta externa no cooperativa escribe sobre el mismo archivo exactamente durante la microventana entre la comprobación de revisión y el reemplazo atómico en el sistema de archivos, el sistema operativo serializará una de las dos escrituras sin bloqueo cooperativo entre procesos (`flock`); la detección posterior por watcher y el recálculo de `revision` alertarán al usuario en el siguiente ciclo.
