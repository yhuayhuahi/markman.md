# Plan de implementación de la fase 007

**Rama** `007-integration-and-qa` · **Base** `main` en `11618f7` · **Fecha** 2026-12-14 · [Especificación](./spec.md)

## 1. Servicio y contratos

- Inventariar firmas, tipos y constructores de 001–004. Concentrar la composición en `crates/vault_core/src/service.rs`. Reutilizar las reglas existentes de resolución, sanitización, almacenamiento y consulta.
- Al abrir, preparar la nueva bóveda y sus índices antes de publicarla como activa. Hidratar el grafo y el índice de texto plano con el catálogo de rutas y descartar el contenido completo después de indexar. Leer y renderizar bajo demanda.
- Serializar mutaciones y reconciliaciones de la misma sesión. Tras confirmar una escritura, actualizar el catálogo y ambos índices antes de entregar la respuesta. Si el disco cambió y falla la reconciliación, definir un camino de recuperación desde disco antes de exponer resultados obsoletos.
- Evaluar una revisión de contenido como precondición del guardado y un error tipado de conflicto. Mantener los ocho comandos. Si la solución exige modificar el contrato congelado, aprobar primero un cambio atómico y dedicado con contrato, tipos espejo, mock y pruebas de paridad. Abarca `domain.rs`, `src/types/contracts.ts` y los documentos contractuales de 001. La decisión precede a la implementación de consumidores.

## 2. Watcher y concurrencia

- Asociar el watcher y las operaciones pendientes a la sesión de bóveda que los generó. Reconciliar eventos con el estado actual en disco, tolerar duplicados y volver a comprobar la sesión antes de emitir. Conectar el retransmisor de `src-tauri/src/lib.rs` después de una apertura exitosa y cerrar el anterior.
- Comprobar la versión base en la ruta de escritura y evaluar la ventana entre comprobación y reemplazo. Serializar las operaciones propias y documentar las garantías posibles frente a escritores que no comparten el mecanismo de coordinación. Probar esa ventana con intercalados deterministas. Si queda una carrera sin cobertura, registrar el límite y elevar la decisión antes de declarar cerrada la historia.
- Mantener la espera del watcher y la emisión IPC fuera de bloqueos que detengan comandos. Tauri delega el dominio en el servicio.

## 3. Interfaz nativa

- En `src/App.tsx`, coordinar bóveda, nota activa y navegación entre sidebar y editor. Reutilizar la composición existente del editor para backlinks. Ajustar los componentes de 005 y 006 solo donde haga falta conectar el conflicto o coordinar renombrado y borrado con la sesión de edición.
- Hacer de Tauri el transporte de escritorio por defecto en `src/services/ipc.ts`. Seleccionar explícitamente el mock en las pruebas. Actualizar `package.json` para ejecutar las suites adicionales.
- Mantener los comandos de Tauri en ≤ 15 líneas efectivas con errores tipados. Verificar permisos del diálogo nativo y paridad de eventos, tipos y errores.

## 4. QA y mediciones

- Colocar la suite de servicio en `crates/vault_core/tests/` con `tempfile`, fixtures reproducibles y espera acotada para el watcher. Complementar con pruebas de estado del editor y un recorrido del binario en Windows y Linux.
- Registrar `cargo test --workspace`, `npm run typecheck`, `npm run build`, `npm test` y resultados del recorrido nativo. Usar las versiones de herramientas fijadas por el repositorio.
- Usar el fixture de [004](../004-graph-and-search/spec.md#measurable-outcomes) con 1.000 notas, al menos 5.000 enlaces y 500 palabras de media. Medir por separado hidratación de índices, consultas, mutaciones y RAM de índices frente a 250 ms, 15 ms, 5 ms y 25 MB, respectivamente.
- Para escritorio, usar el mismo equipo, sistema operativo, carpeta y builds de distribución. Registrar el nombre y versión del editor Electron elegido, configuración, metodología de memoria del árbol de procesos y tiempo desde lanzamiento hasta interacción. Medir al menos cinco ejecuciones por producto y estado, reportar mediana y rango, y especificar tratamiento de cachés y ventana de estabilización. Medir RAM sin bóveda y con la bóveda cargada. Registrar diferencias de funcionalidad o configuración relevantes para la comparación.

## Constitución

Se mantiene el núcleo offline y aislado de Tauri. Solo `VaultService` orquesta los módulos. La UI usa el cliente IPC, el disco conserva la fuente de verdad y el HTML se genera bajo demanda. La validación incluye escritura atómica, rutas confinadas, HTML sanitizado, errores tipados y paridad de contratos. Cualquier ampliación del contrato congelado sigue el procedimiento de aprobación del proyecto. [Constitución](../../.specify/memory/constitution.md)

La entrega funcional sigue el orden **US1 → US2 → US3 → US4 → US5**. El diseño de fixtures y del protocolo de medición puede avanzar en paralelo. Los resultados finales se toman sobre el binario integrado.
