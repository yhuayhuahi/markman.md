# Implementation Plan: Puente Tauri, explorador y búsqueda

**Branch**: `006-tauri-ipc-shell` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

## Technical Context
- Tauri 2 + `tauri-plugin-dialog`; React 19; `@tauri-apps/api`.
- Los 8 comandos ya venían de la 001 y no cambian.

## Diseño
- `ipc.ts`: `VITE_IPC_MODE=tauri` usa el transporte real; si no, el mock.
- `lib.rs`: `forward_vault_events` retransmite un `Receiver` como `vault-changed`.
- `sidebar/`: el árbol se actualiza aplicando cada cambio (no hay comando de reescaneo y reabrir reiniciaría la bóveda).

## Constitution Check
Cumple I, II, IV y VI. Además de las carpetas exclusivas se tocan `package.json`, `Cargo.toml`, permisos e `icon.ico` (faltaba desde la 001 e impedía compilar en Windows).

## Pendiente para la 007
1. `VaultService` debe exponer `watch_events`; tras `abrir_boveda`, llamar a `forward_vault_events`.
2. Montar `Sidebar`, `EditorView` y `BacklinksPanel` en `App.tsx`.
3. Al renombrar o eliminar desde el árbol la nota abierta, coordinar el guardado pendiente del editor.
4. Cambiar el modo por defecto a `tauri`.

## Sin verificar
La interfaz no se probó a mano dentro de la app: `App.tsx` aún no la monta.
