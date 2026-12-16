# Quickstart Validation Guide (`006-tauri-ipc-shell`)

**Date**: 2026-12-15 | **Branch**: `006-tauri-ipc-shell` | **Spec**: [spec.md](./spec.md)

## Prerequisites
- Rust toolchain (`cargo`) instalado y dependencias del workspace resueltas.
- Node.js + npm con dependencias instaladas (`npm ci` o `npm install`).

## 1. Automated Verification Commands

```bash
# 1) Pruebas del adaptador Tauri y del núcleo Rust
cargo test -p markman-tauri
cargo test -p vault_core

# 2) Verificación estricta de tipos TypeScript
npm run typecheck

# 3) Pruebas unitarias y de integración del frontend (incluyendo IPC, Sidebar, Layout, Templates, Calendar, Quick Switcher, Command Palette)
npm test

# 4) Build de producción del frontend
npm run build
```

**Expected outcomes**:
- Todos los comandos salen con código `0`, sin errores de compilación ni pruebas omitidas/fallidas.
- Auditoría estática de `src-tauri/src/lib.rs`: los 12 comandos tienen `<= 15` líneas efectivas cada uno, cero `unwrap()`/`expect()`/`panic!` no garantizados y cero lógica de negocio.

## 2. End-to-End Validation Scenarios

1. **Paridad IPC Mock vs. Tauri (`SC-001`, `SC-006`)**:
   - Ejecutar la suite de pruebas de `src/services/ipc.ts` verificando los 12 comandos y `subscribeVaultChanged` en `MockVaultProvider` y en `createTauriIpcClient` con transporte inyectado, incluyendo normalización de `VaultError`.
2. **Explorador Dividido y Plantillas (`FR-008`, `FR-009`, `FR-014`)**:
   - Abrir una bóveda; verificar partición superior (árbol de carpetas con raíz) y partición inferior (solo `.md` directos de la carpeta seleccionada).
   - Crear nota con plantilla desde `<templates_folder>/` comprobando sustitución de `{{date}}` (`YYYY-MM-DD`) y `{{title}}` (nombre sin `.md`).
   - Verificar que sin carpeta de plantillas o vacía, crear nota funciona sin error en modo "Nota en blanco".
   - Renombrar y eliminar (verificando cancelación vs. confirmación explícita) y confirmar mensajes legibles ante `AlreadyExists` / `InvalidName`.
3. **Layout 3 Paneles, Colapso y Vista Paralela (`FR-013`)**:
   - Verificar distribución inicial `25% | 50% | 25%`.
   - Arrastrar divisores verificando límites `15%–40%` en laterales y `>= 25%` en el centro, y comprobar que `guardar_config` se invoca una vez en `pointerup`.
   - Contraer/expandir ambos laterales y verificar persistencia inmediata de `collapsed_panels`.
   - Activar vista paralela de 2 notas: hacer clic en el panel secundario, abrir una nota desde el explorador y verificar que se abre en el panel activo y que `BacklinksPanel` refleja la nota del panel activo; abrir Ajustes/Grafo y confirmar que ocupa el centro completo preservando ambas rutas al cerrarse.
4. **Productividad: Búsqueda Global, Quick Switcher, Command Palette y Calendario Diario (`FR-011`, `FR-015`)**:
   - Buscar en la barra lateral, verificar debounce y descarte de respuestas fuera de orden.
   - Pulsar `Ctrl+O` y saltar a una nota por búsqueda difusa.
   - Pulsar `Ctrl+P`, filtrar y ejecutar comandos (incluyendo exportar `.html` autocontenido vía `previsualizar_md` y `window.print()`).
   - En el panel derecho debajo de Backlinks/Enlaces rotos, hacer clic en un día del mini calendario: verificar creación automática de `<daily_notes_folder>/YYYY-MM-DD.md` con `# YYYY-MM-DD\n\n` y apertura inmediata.
