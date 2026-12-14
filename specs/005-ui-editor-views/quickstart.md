# Quickstart & Validation Guide: `005-ui-editor-views`

**Feature**: `005-ui-editor-views` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

## Prerrequisitos

- Node.js `26.2.0` LTS (ver `.nvmrc`) y dependencias base ya instaladas (`npm ci` / `npm install`).
- Rama activa `005-ui-editor-views` con el contrato base de `001-core-foundation` (`src/types/contracts.ts`, `src/services/ipc.ts`).
- **Regla de aislamiento (`FR-001`, `SC-006`)**: 0 archivos creados o modificados fuera de `src/components/editor/` y `src/components/backlinks/` (y `specs/005-ui-editor-views/`).

## Comandos de Validación

1. **Verificación de tipos TypeScript estrictos**:
   ```bash
   npm run typecheck
   ```
   *Resultado esperado*: `0` errores de compilación bajo `strict: true`, `noUnusedLocals: true` y `noUnusedParameters: true`.

2. **Compilación de producción Vite**:
   ```bash
   npm run build
   ```
   *Resultado esperado*: bundle generado limpiamente sin advertencias ni importaciones rotas.

3. **Pruebas existentes del contrato IPC (regresión `001`)**:
   ```bash
   npm test
   ```
   *Resultado esperado*: todas las pruebas de `src/services/ipc.test.ts` en verde.

4. **Pruebas unitarias y de integración sobre mocks de `005-ui-editor-views`**:
   ```bash
   node --test src/components/editor/*.test.ts src/components/backlinks/*.test.ts
   ```
   *(Las pruebas que renderizan JSX `.tsx` con `renderToStaticMarkup` registran el hook local `src/components/editor/tsxTestLoader.mjs` basado en `vite.transformWithOxc` + stub `.css`, sin modificar `package.json`.)*
   *Resultado esperado*: 100 % de pruebas en verde cubriendo:
   - **US1 / SC-003**: Conmutación instantánea entre `edit`, `preview` y `split` preservando el 100 % del borrador no guardado y estado vacío cuando `notePath === null`.
   - **US2 / SC-001 / SC-002**: Debounce rápido de 120 ms a `previsualizar_md` únicamente en `split` (0 llamadas en `edit`), debounce de 500 ms a `guardar_nota`, reinicio en ráfagas continuas, descarte de respuestas asíncronas obsoletas y actualización de indicador inferior derecho (`dirty` → `saving` → `saved` / `error`).
   - **US3 / SC-004**: Renderizado diferenciado de backlinks y enlaces rotos en `BacklinksPanel`, delegación de clics sobre `a.wikilink` (`data-target`, `data-section`), `a.wikilink-broken` (`data-broken="true"`), bloqueo de enlaces externos (`preventDefault()`) y resolución de `#seccion` comparando texto normalizado de `<h1>`–`<h6>`.
   - **US4 / SC-005**: Manejo de `vault-changed` para `Modified`, `Renamed` (seguimiento automático a `new_path` + `onActivePathChange`), `Deleted` (recreación vía `crear_nota` cuando hay borrador local) y eventos de otras notas (refresco silencioso de relaciones sin interrumpir el texto).
   - **FR-008**: Guardado inmediato al cambiar de nota con borrador pendiente y cancelación de navegación si `guardar_nota` retorna `VaultError`.

5. **Auditoría Zero-Collision (`FR-001`, `SC-006`)**:
   ```bash
   git status --short
   ```
   *Resultado esperado*: todos los archivos de código modificados/creados bajo `src/` pertenecen exclusivamente a `src/components/editor/` y `src/components/backlinks/`.
