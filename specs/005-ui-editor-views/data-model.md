# Data Model: Vistas de Edición/Lectura, Auto-Guardado y Panel de Enlaces (`005-ui-editor-views`)

**Feature**: `005-ui-editor-views` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

Todos los tipos de dominio compartidos (`NoteDocument`, `ExternalChangeEvent`, `VaultError`, `isVaultError`) se importan directamente desde `src/types/contracts.ts` sin redefinirlos ni alterarlos. Este documento modela únicamente el estado local efímero de la interfaz dentro de `src/components/editor/` y `src/components/backlinks/`.

## 1. Entidades de Estado Local (`src/components/editor/`)

### 1.1 `EditorViewMode`
Modo de presentación activo del editor (`FR-002`, `FR-003`):
- `"edit"` — Modo Edición (solo `<textarea>` Markdown puro; canal rápido `previsualizar_md` desactivado).
- `"preview"` — Modo Lectura (solo visor HTML sanitizado).
- `"split"` — Modo Vista Dividida (editor y visor HTML lado a lado; canal rápido de 120 ms activo). **Valor por defecto al iniciar sesión.**

### 1.2 `SaveStatus`
Estado observable del indicador discreto ubicado en la esquina inferior derecha (`FR-007`):

| Variante (`kind`) | Campos adicionales | Significado |
|-------------------|--------------------|-------------|
| `"idle"` | *(ninguno)* | Únicamente cuando no hay nota abierta (`activePath === null`) o durante la carga inicial (`EditorStatusBar` oculto/neutro). |
| `"dirty"` | *(ninguno)* | Existen cambios locales pendientes de persistir (`draftContent !== lastSavedContent`). |
| `"saving"` | *(ninguno)* | Llamada `guardar_nota` o `crear_nota` en vuelo. |
| `"saved"` | `savedAt: number` | Contenido sincronizado con disco (`editVersion === savedVersion`), tanto tras completar `leer_nota` inicial como tras `guardar_nota` / `crear_nota`. |
| `"error"` | `error: VaultError`, `failedAction: "load" \| "save" \| "recreate"` | Fallo controlado; conserva el borrador y expone reintento. |

### 1.3 `ExternalConflict`
Conflicto activo producido por un `ExternalChangeEvent` sobre la nota abierta cuando existían cambios locales sin guardar (`FR-011`). Mientras `conflict !== null`, el auto-guardado de 500 ms permanece pausado:

| Variante (`kind`) | Campos | Acciones ofrecidas en el banner no intrusivo |
|-------------------|--------|----------------------------------------------|
| `"modified"` | `path: string` | **Recargar versión externa** (`leer_nota(path)`) \| **Conservar mis cambios** (`guardar_nota(path, draft)`) |
| `"renamed"` | `oldPath: string`, `newPath: string` | **Guardar en nueva ruta** (`guardar_nota(newPath, draft)`) \| **Recargar versión externa** (`leer_nota(newPath)`) |
| `"deleted"` | `path: string` | **Recrear nota** (`crear_nota(path, draft)`) \| **Descartar y cerrar** (limpia sesión) |

### 1.4 `ExternalNotice`
Aviso informativo discreto (no bloqueante, cerrable) para eventos que no requieren resolución de conflicto:

| Variante (`kind`) | Campos | Cuándo se muestra |
|-------------------|--------|-------------------|
| `"deleted_clean"` | `path: string` | La nota abierta sin cambios locales fue eliminada externamente (`Deleted`). |
| `"broken_link"` | `target: string` | El usuario hizo clic en un `[[wikilink]]` roto (cuando el contenedor padre no intercepta con otra UI). |

### 1.5 `EditorSessionState`
Estado completo de la sesión del editor para la nota activa:

| Campo | Tipo | Regla / Invariante |
|-------|------|--------------------|
| `activePath` | `string \| null` | Ruta relativa de la nota abierta (`null` en estado vacío). |
| `note` | `NoteDocument \| null` | Último `NoteDocument` confirmado desde `leer_nota`, `guardar_nota` o `crear_nota`. |
| `draftContent` | `string` | Texto Markdown actualmente en el `<textarea>` (fuente de verdad mientras edita). |
| `lastSavedContent` | `string` | Último contenido confirmado en almacenamiento (`isDirty := draftContent !== lastSavedContent`). |
| `previewHtml` | `string` | Último HTML sanitizado vigente para el visor de lectura/vista dividida. |
| `viewMode` | `EditorViewMode` | `"split"` por defecto; cambiar de modo jamás altera `draftContent`. |
| `editVersion` | `number` | Entero monotónico incrementado en cada edición local del usuario. |
| `savedVersion` | `number` | Último `editVersion` confirmado por `guardar_nota` / `crear_nota` / `leer_nota`. |
| `previewVersion` | `number` | Último `editVersion` reflejado en `previewHtml`. |
| `sessionEpoch` | `number` | Entero incrementado cada vez que cambia la nota abierta o se cierra; invalida respuestas en vuelo de notas previas. |
| `saveStatus` | `SaveStatus` | Reflejado en el indicador inferior derecho. |
| `conflict` | `ExternalConflict \| null` | Si es distinto de `null`, pausa el auto-guardado automático. |
| `notice` | `ExternalNotice \| null` | Aviso discreto descartable. |
| `pendingSection` | `string \| null` | Sección `#seccion` pendiente de scroll tras cargar o mostrar la vista HTML. |
| `isLoading` | `boolean` | `true` durante `leer_nota` inicial o cambio de nota. |

## 2. Entidades de Estado Local (`src/components/backlinks/`)

### 2.1 `BacklinksPanelData`
Proyección de solo lectura derivada de la nota activa (`FR-009`):

| Campo | Tipo | Regla |
|-------|------|-------|
| `activePath` | `string \| null` | Si es `null`, el panel muestra estado vacío orientador (`US1` escenario 3). |
| `backlinks` | `readonly string[]` | Rutas relativas de notas que enlazan hacia `activePath`; cada entrada es clicable. |
| `brokenLinks` | `readonly string[]` | Destinos no resueltos detectados en `activePath`; diferenciados visualmente de backlinks. |

### 2.2 `BacklinkDisplayItem`
Modelo derivado para renderizar cada fila del panel con estética Obsidian:
- `path: string` — Ruta relativa completa (usada al navegar y como tooltip).
- `title: string` — Nombre base legible sin extensión `.md`.
- `folder: string` — Prefijo de subcarpeta (vacío si está en raíz), mostrado en tono secundario.

## 3. Transiciones de Estado Clave

### 3.1 Edición y Doble Debounce (`FR-005`, `FR-006`, `FR-007`)
1. Usuario teclea → `draftContent = next`, `editVersion += 1`, `saveStatus = { kind: "dirty" }`.
2. Si `viewMode === "split"` → reinicia temporizador de **120 ms** → invoca `previsualizar_md(draft)` capturando `(epoch, ver)`. Al volver, solo aplica `previewHtml` si `epoch === sessionEpoch && ver >= previewVersion`.
3. Si `viewMode === "edit"` → **no** programa `previsualizar_md`. Al cambiar luego a `"preview"` o `"split"`, si `previewVersion < editVersion`, invoca `previsualizar_md(draft)` de inmediato.
4. Si `conflict === null` → reinicia temporizador de **500 ms** → al dispararse, pasa `saveStatus = { kind: "saving" }` e invoca `guardar_nota(activePath, draft)` capturando `(epoch, ver)`.
   - Éxito con `epoch === sessionEpoch`: actualiza `note.backlinks`, `note.broken_links`, `lastSavedContent` (si `ver >= savedVersion`), `savedVersion = ver`. Si `ver === editVersion`, `saveStatus = { kind: "saved", savedAt }` y sincroniza `previewHtml` si `ver > previewVersion`. Si el usuario siguió escribiendo (`ver < editVersion`), mantiene `saveStatus = { kind: "dirty" }` sin tocar `draftContent`.
   - Error `VaultError` con `epoch === sessionEpoch`: `saveStatus = { kind: "error", error, failedAction: "save" }`, conservando intacto `draftContent`.

### 3.2 Cambio de Nota con Borrador Pendiente (`FR-008`)
1. Llega solicitud de cambiar a `nextPath` (por clic interno en `a.wikilink`, clic en `BacklinksPanel` o cambio de prop `notePath` desde el contenedor padre).
2. Si `isDirty && conflict === null`:
   - Cancela temporizadores activos y ejecuta `guardar_nota(activePath, draftContent)`.
   - Si **éxito** → en clic interno de `wikilink` emite `onNavigate(nextPath, section)`; en cambio por prop `notePath` procede a cargar `nextPath` incrementando `sessionEpoch`.
   - Si **`VaultError`** → **cancela la navegación** (no emite `onNavigate` en clics internos; en cambio por prop `notePath` invoca `onActivePathChange(activePath)` para resincronizar al padre), mantiene `activePath` y `draftContent`, y fija `saveStatus = { kind: "error", error, failedAction: "save" }` (con opciones **Reintentar guardado** o **Descartar cambios**).

### 3.3 Eventos `vault-changed` (`FR-011`)

| Evento | Estado local | Transición |
|--------|--------------|------------|
| `Modified(p)` donde `p === activePath`, o `Created(p)` donde `p === activePath`, o `Renamed(old, next)` donde `old !== activePath && next === activePath` | Limpia (`!isDirty`) | Recarga silenciosa con `leer_nota(activePath)`. |
| `Modified(p)` donde `p === activePath`, o `Created(p)` donde `p === activePath`, o `Renamed(old, next)` donde `old !== activePath && next === activePath` | Sucia (`isDirty`) | Cancela debounce de guardado; `conflict = { kind: "modified", path: activePath }`. |
| `Renamed(old, next)` donde `old === activePath` | Limpia (`!isDirty`) | Actualiza `activePath = next`, emite `onActivePathChange(next)` y recarga `leer_nota(next)`. |
| `Renamed(old, next)` donde `old === activePath` | Sucia (`isDirty`) | Cancela debounce; actualiza `activePath = next`, emite `onActivePathChange(next)` y fija `conflict = { kind: "renamed", oldPath: old, newPath: next }`. |
| `Deleted(p)` donde `p === activePath` | Limpia (`!isDirty`) | Limpia `activePath`/`note`/`draftContent`, emite `onNoteClosed(p)` y `onDocumentChange(null)`, y muestra `notice = { kind: "deleted_clean", path: p }`. |
| `Deleted(p)` donde `p === activePath` | Sucia (`isDirty`) | Cancela debounce; conserva `draftContent` y fija `conflict = { kind: "deleted", path: p }` (**Recrear nota** usa `crear_nota(p, draftContent)`; **Descartar y cerrar** limpia sesión y emite `onNoteClosed(p)` y `onDocumentChange(null)`). |
| Cualquier otro evento que no afecte a `activePath` (`p !== activePath`, o `Renamed` con `old !== activePath && next !== activePath`) | Cualquiera | No interrumpe la edición; si `activePath !== null`, refresca en segundo plano únicamente `note.backlinks` y `note.broken_links` vía `leer_nota(activePath)`. |
