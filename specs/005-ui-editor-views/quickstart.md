# Quickstart Validation Guide: `005-ui-editor-views` (v2.0)

**Feature**: `005-ui-editor-views` | **Date**: 2026-12-15

Guía ejecutable para validar de extremo a extremo la evolución v2.0 de `src/components/editor/` y `src/components/backlinks/` operando 100 % offline contra los mocks de `src/services/ipc.ts`.

---

## 1. Prerrequisitos

- Node.js `>= 26.2.0` (`node -v`).
- Dependencias instaladas (`npm install` con CodeMirror 6, `mermaid` y `katex` locales).
- Verificación de contratos congelados en [contracts/component-contracts.md](./contracts/component-contracts.md) y entidades en [data-model.md](./data-model.md).

---

## 2. Comandos de Validación Automatizada

```bash
# 1. Verificación estricta de tipos TypeScript (incluye compatibilidad con src/App.tsx)
npm run typecheck

# 2. Pruebas unitarias y de renderizado JSX de 005 + cliente IPC
npm test

# 3. Compilación de producción con Vite (verifica bundling offline de CodeMirror 6 y chunks diferidos Mermaid/KaTeX)
npm run build
```

**Resultados esperados**:
- `npm run typecheck` termina con código `0` y `0` errores.
- `npm test` ejecuta con éxito `src/services/ipc.test.ts`, `src/components/editor/editorSession.test.ts`, `src/components/editor/editorRevision.test.ts`, `src/components/editor/wikilinkDom.test.ts`, `src/components/editor/editorV2.test.ts` y `src/components/backlinks/backlinks.test.ts`.
- `npm run build` genera el bundle de producción sin errores y con chunks separados para `mermaid` y `katex` (carga diferida).

---

## 3. Escenarios de Validación Funcional

1. **Rotación de 3 modos (`Live Preview → Lectura → Fuente`)**:
   - Abrir una nota con frontmatter YAML, encabezados, listas de tareas, bloques ` ``` ` y `~~~`, callout, Mermaid y KaTeX.
   - Escribir en *Live Preview* y comprobar que las líneas inactivas ocultan marcadores Markdown y no se dispara `previsualizar_md` durante pausas `< 450 ms` (`SC-001`).
   - Rotar a *Lectura* antes de los `500 ms` y verificar que se invoca `previsualizar_md` mostrando el borrador actualizado con barra de lenguaje + botón **Copiar** en bloques de código, diagramas Mermaid y fórmulas KaTeX (`SC-003`).
   - Rotar a *Fuente* y verificar marcadores visibles estilizados y `Ctrl+F` / autocompletado `[[`.
2. **Auto-guardado, Conflicto Optimista (`Conflict`) y `vault-changed`**:
   - Escribir ráfaga continua y pausar `~500 ms`: confirmar una sola llamada a `guardar_nota` con `expected_revision` y actualización de `properties`, `tags`, `backlinks` y `broken_links` (`SC-002`).
   - Simular `VaultError { code: "Conflict" }` y `ExternalChangeEvent` (`Modified`, `Renamed`, `Deleted`): confirmar pausa del auto-guardado, banner no intrusivo y opciones **Recargar versión externa** / **Conservar mis cambios** (refrescando `revision`) / **Recrear nota** (`SC-005`).
3. **Configuraciones, Propiedades, Exportación, Outline y Grafo**:
   - Abrir pestaña `__settings__`, cambiar tema/fuente y confirmar aplicación inmediata de tokens `--mm-*` y persistencia vía `guardar_config`.
   - Pulsar un chip `#etiqueta` en `PropertiesHeader` y verificar emisión de `onSelectTag(tag)`.
   - Probar **Exportar HTML** (descarga `.html` autocontenido) y **Exportar PDF** (`window.print()`).
   - Alternar pestañas del panel derecho (`Backlinks`, `Outline`, `Grafo local`) y pestaña `__graph__` (`Grafo global`), verificando salto a encabezados, toggle `include_tags`, clic en nodo `note` (`onSelectNote`) y clic en nodo `tag` (resaltado de notas conectadas).

---

## 4. Verificación de Aislamiento (`SC-006`)

```bash
git status -sb
```

Confirmar que los cambios de código fuente residen exclusivamente en `src/components/editor/`, `src/components/backlinks/` (y `package.json`/`package-lock.json` para dependencias aprobadas de v2.0), sin tocar `crates/`, `src-tauri/`, `src/types/contracts.ts`, `src/services/ipc.ts` ni `src/App.tsx`.
