# Implementation Plan: Gestión de carpetas

**Branch**: `008-folder-management` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

## Technical Context
Rust 1.100.1 (`vault_core`, `src-tauri`) y React/TypeScript. Sin dependencias nuevas.

## Constitution Check
| Principio | Estado |
|---|---|
| I (Core vs UI, ≤ 15 líneas por comando) | Cumple |
| II (Zero-Collision) | Cumple: `storage/` solo importa `domain`; `service.rs` coordina |
| IV (rutas, atomicidad, sin `panic!`) | Cumple: mismas validaciones que las notas; nada se borra fuera de la bóveda |
| V (RAM) | Cumple: sin cachés nuevas |
| VI (contrato atómico, pruebas con `tempfile`) | Cumple: el contrato va en su propio commit |
| VII | Sin cambios |

No hace falta enmendar la constitución.

## Diseño
1. **Contrato** (commit aparte): tres métodos en `VaultStorage` con implementación por defecto que devuelve error.
2. **`storage/`**: `create_folder`, `rename_folder`, `delete_folder`. Tras mover o borrar, se actualiza solo el subárbol afectado de la instantánea del observador (no se reescanea toda la bóveda, para no absorber cambios externos pendientes).
3. **`service.rs`**: coordina índices; devuelve `scan_tree()`.
4. **`src-tauri`**: tres comandos delgados. La puerta de la constitución pasa de 12 a 15.
5. **`ipc.ts`**: interfaz, cliente real y mock (con carpetas vacías).
6. **UI**: botón «Nueva carpeta» en la cabecera, acciones al pasar el ratón sobre cada carpeta y los mismos diálogos que las notas. `App.tsx` reasigna o cierra pestañas.

## Riesgos
- Entre comprobar y borrar una carpeta, otro programa podría añadirle un archivo ajeno (carrera inevitable sin bloqueo del sistema de archivos).
- En Windows, renombrar una carpeta falla si otro programa tiene algo abierto dentro; se informa como `IoError`.
