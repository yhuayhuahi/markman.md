# Guía Rápida de Validación y Benchmarks — Fase 007

**Feature**: `007-integration-and-qa` · **Fecha**: 2026-12-15

Esta guía documenta cómo reproducir todas las verificaciones automatizadas, el recorrido nativo de escritorio y los benchmarks del núcleo y de escritorio.

## Prerrequisitos

- Toolchain Rust estable y Cargo (`cargo --version`, `rustc --version`).
- Node.js y npm (`node --version`, `npm --version`) con dependencias instaladas (`npm ci` / `npm install`).
- En Linux (Fedora): dependencias del sistema para Tauri v2 (WebKitGTK, GTK3) para compilar y ejecutar el binario nativo.

## 1. Suite Automatizada Completa (US1, US2, US4)

Ejecutar desde la raíz del repositorio:

```bash
# Pruebas unitarias, integración sobre tempfile, concurrencia y puertas de Constitución v2.0.0
cargo test --workspace

# Verificación de tipos, compilación del frontend y suite Vitest (IPC, editor, backlinks, sidebar)
npm run typecheck
npm run build
npm test
```

**Resultados esperados**:
- Todos los tests de `vault_core` (incluyendo los 12 casos de uso, consistencia de 200 mutaciones mixtas, concurrencia/conflictos y puertas de la Constitución v2.0.0) pasan en verde.
- `markman_app` (`src-tauri`) pasa las pruebas de reintentos y frontera sin pánicos.
- `typecheck`, `build` y `vitest` pasan sin errores.

## 2. Benchmarks del Núcleo vs Objetivos de 004 (US5)

Ejecutar en modo release sobre el fixture reproducible de 1.000 notas (≥ 5.000 enlaces, ~500 palabras/nota):

```bash
cargo test -p vault_core --release --test index_performance -- --nocapture
cargo test -p vault_core --release --test index_memory -- --nocapture
```

**Objetivos de referencia (004)**:
- Hidratación de índices: ≤ 250 ms
- Consulta de búsqueda / grafo: ≤ 15 ms
- Mutación incremental: ≤ 5 ms
- RAM de índices en memoria: ≤ 25 MB

## 3. Benchmarks de Escritorio y Comparador Electron (US5)

Ejecutar el script reproducible sobre el binario de distribución (tras `npm run tauri build` o build release):

```bash
bash scripts/bench-desktop.sh
```

**Protocolo**:
- Misma máquina, SO, fixture de 1.000 notas y medición de RSS del árbol completo de procesos (proceso principal + WebView/subprocesos).
- Mínimo 5 repeticiones por producto y estado:
  1. Arranque hasta que la UI permite interactuar.
  2. RAM en reposo sin bóveda abierta.
  3. RAM con el fixture de 1.000 notas cargado tras ventana de estabilización.
- Reportar mediana y rango (mín–máx). Si existe un editor Electron local (p. ej. Obsidian o VS Code), se ejecuta con el mismo protocolo; si no está instalado, la tabla queda documentada y lista para completarla manualmente.

## 4. Recorrido Nativo de Escritorio (US3, SC-003)

- **Linux (Fedora)**: seguir y registrar cada paso en [qa-linux.md](./qa-linux.md) usando una carpeta temporal de bóveda y modificando notas desde la terminal para verificar `vault-changed` (< 1 s) y la resolución de conflictos.
- **Windows**: ejecutar posteriormente el checklist actualizado en [qa-windows.md](./qa-windows.md) en una máquina Windows antes de publicar el release.

## Referencias

- Especificación: [spec.md](./spec.md)
- Decisiones técnicas: [research.md](./research.md)
- Modelo de estados y registros QA: [data-model.md](./data-model.md)
- Contrato IPC consolidado: [contracts/ipc-integration.md](./contracts/ipc-integration.md)
