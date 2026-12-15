# Data Model: `005-ui-editor-views` (v2.0)

**Feature**: `005-ui-editor-views` | **Date**: 2026-12-15

Todo el estado definido aquí es **estado visual efímero en memoria de la nota activa y controles de interfaz**. Ninguna entidad reemplaza ni duplica el dominio de `crates/vault_core/src/domain.rs` (`src/types/contracts.ts`), ni mantiene caché global de HTML de la bóveda (Principio V).

---

## 1. Tipos de Vista y Pestañas Especiales

### `EditorViewMode`
```ts
export type EditorViewMode = "live" | "preview" | "source";
```
- Orden de rotación del botón flotante (`FR-002`): `"live"` → `"preview"` → `"source"` → `"live"`.
- Valor inicial predeterminado: `"live"` (*Modo Live Preview*).

### `SpecialTabId`
```ts
export const SETTINGS_TAB_ID = "__settings__" as const;
export const GRAPH_TAB_ID = "__graph__" as const;
export type SpecialTabId = typeof SETTINGS_TAB_ID | typeof GRAPH_TAB_ID;
```
- `isSpecialTab(path: string | null): path is SpecialTabId` distingue pestañas de interfaz (`__settings__`, `__graph__`) de rutas de notas `.md`.
- Cuando `notePath` corresponde a un `SpecialTabId`, `editorSession` no invoca `leer_nota` ni retiene `NoteDocument` previo en memoria sin hacer *flush* (`FR-008`).

### `RightPanelTab`
```ts
export type RightPanelTab = "backlinks" | "outline" | "graph";
```
- Pestaña activa del panel derecho (`BacklinksPanel.tsx`):
  - `"backlinks"`: backlinks entrantes + enlaces rotos.
  - `"outline"`: árbol plano/indentado de encabezados `H1`–`H6` de la nota activa.
  - `"graph"`: grafo local (`obtener_grafo({ center_path: activePath, depth: 1, include_tags })`).

---

## 2. Sesión de Edición (`EditorSessionState`)

```ts
export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

export type ExternalConflict =
  | { kind: "Modified"; path: string; source: "watcher" | "optimistic" }
  | { kind: "Renamed"; oldPath: string; newPath: string }
  | { kind: "Deleted"; path: string };

export interface EditorSessionState {
  activePath: string | null;
  viewMode: EditorViewMode;
  document: NoteDocument | null;
  draft: string;
  savedContent: string;
  revision: string;
  previewHtml: string;
  previewVersion: number;
  editVersion: number;
  dirty: boolean;
  loading: boolean;
  saveStatus: SaveStatus;
  error: VaultError | null;
  conflict: ExternalConflict | null;
  notice: string | null;
  targetSection: string | null;
}
```

### Invariantes y Transiciones Clave

| Transición | Disparador | Regla / Invariante |
|------------|-----------|-------------------|
| `edit(nextDraft)` | Escritura en CodeMirror 6 (`live` o `source`) | Incrementa `editVersion`, marca `dirty = nextDraft !== savedContent`, reinicia temporizador único de `500 ms` para `guardar_nota`; **nunca** dispara `previsualizar_md` (`SC-001`). Si hay `conflict` activo, no agenda auto-guardado. |
| `autosave` | Expiración de `500 ms` sin nuevas teclas | Invoca `guardar_nota(activePath, draft, revision)` capturando `sentVersion = editVersion` y `epoch`. Si al volver `epoch` cambió, se descarta. Si `sentVersion === editVersion`, marca `saved`, actualiza `document`, `revision`, `savedContent`, `previewHtml` y `previewVersion`. Si el usuario tecleó mientras se guardaba (`editVersion > sentVersion`), actualiza `revision` y `document` (backlinks/tags/properties) **sin sobrescribir `draft`** y mantiene `dirty = true`. |
| `Conflict` al guardar | `guardar_nota` lanza `VaultError { code: "Conflict" }` | Cancela auto-guardado pendiente, establece `conflict = { kind: "Modified", path: activePath, source: "optimistic" }`, `saveStatus = "dirty"`, `error = null`. |
| `setViewMode("preview")` | Clic en botón flotante hacia *Lectura* | Si `previewVersion !== editVersion` (o `dirty === true`), invoca `previsualizar_md(draft)` inmediatamente con guarda `(epoch, editVersion)` y actualiza `previewHtml` al resolver (`FR-003`). |
| `setViewMode("live" \| "source")` | Clic en botón flotante hacia CodeMirror | Cambia `viewMode` inmediatamente (`< 50 ms`) preservando `draft` intacto (`SC-003`). |
| `resolveConflict("reload")` | Botón **Recargar versión externa** | Invoca `leer_nota(targetPath)`, reemplaza `draft`, `savedContent`, `revision`, `document`, `previewHtml`, limpia `conflict` y `dirty = false`. |
| `resolveConflict("keep")` | Botón **Conservar mis cambios** | Para `Modified`/`Renamed`: consulta `latest = await leer_nota(targetPath)` para obtener `latest.revision` y ejecuta `guardar_nota(targetPath, draft, latest.revision)`. Para `Deleted`: ejecuta `crear_nota(path, draft)`. Limpia `conflict` al confirmar. |
| `flushSave()` | Cambio/cierre de pestaña o navegación (`FR-008`) | Si `!dirty` retorna `true`; si hay `conflict` retorna `false`; cancela debounce y ejecuta `guardar_nota(activePath, draft, revision)`. Si falla (incluyendo `Conflict`), retorna `false` cancelando la navegación pendiente. |

---

## 3. Lector de Propiedades (`PropertyDisplayItem`)

Derivado directamente de `NoteDocument.properties: Record<string, PropertyValue>` y `NoteDocument.tags: string[]`:
```ts
export interface PropertyDisplayItem {
  key: string;
  value: PropertyValue;
  kind: "string" | "number" | "boolean" | "list";
}
```
- Si `Object.keys(properties).length === 0 && tags.length === 0`, `PropertiesHeader` no ocupa altura innecesaria (o queda oculto).
- Cada tag en `NoteDocument.tags` se presenta como chip clickeable `#<tag>` que emite `onSelectTag?.(tag)`.

---

## 4. Outline de Encabezados (`OutlineHeadingItem`)

Extraído en `src/components/backlinks/outlineModel.ts` desde el Markdown vigente (`draft` o `document.content`), omitiendo bloques cercados (`` ``` `` y `~~~`) y frontmatter YAML (`---`):
```ts
export interface OutlineHeadingItem {
  id: string;        // clave única estable (p. ej. `${line}:${normalizedText}`)
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;      // texto limpio del encabezado sin marcadores `#` ni cierres `#`
  line: number;      // número de línea 1-indexed en el documento Markdown
}
```
- Al hacer clic en un ítem del Outline:
  - En *Modo Lectura*, desplaza suavemente al encabezado `<h1>`–`<h6>` cuyo texto normalizado coincida (`wikilinkDom.ts`).
  - En *Modo Live Preview* o *Fuente*, desplaza CodeMirror 6 a la línea `line` (`EditorView.scrollIntoView`).

---

## 5. Grafo Interactivo (`GraphLayoutState`)

Alimentado por `VaultGraphSnapshot` (`nodes: GraphNode[]`, `edges: GraphEdge[]`) desde `obtener_grafo(query)`:
```ts
export interface PositionedGraphNode extends GraphNode {
  x: number;
  y: number;
  radius: number;
}

export interface GraphInteractionState {
  includeTags: boolean;
  highlightedTagId: string | null; // nodo `tag` seleccionado para resaltar vecinos
  zoom: number;                    // [0.35, 3.0]
  panX: number;
  panY: number;
}
```
- Clic en nodo `kind === "note"` → emite `onSelectNote(node.id)`.
- Clic en nodo `kind === "tag"` → alterna `highlightedTagId` (`node.id` / `null`) resaltando visualmente el nodo `tag` y sus nodos `note` adyacentes (Clarificación Q4, sin acciones secundarias extra).

---

## 6. Configuración y Temas en Vivo (`SettingsTabState`)

Alimentado por `leer_config()` (`VaultConfig`) y `listar_temas()` (`ThemeDefinition[]`):
- Campos editables en `SettingsTab.tsx`:
  - `font_family: string`
  - `font_size: number` (validado en rango ergonómico `12..24` px)
  - `theme_id: string` (selector sobre la lista devuelta por `listar_temas()`, incluyendo prediseñados y `.markman/themes/*.json`)
  - `daily_notes_folder: string`
  - `templates_folder: string`
- `applyThemeAndConfig(config: VaultConfig, theme?: ThemeDefinition)` aplica los tokens `--mm-*`, `--mm-font-family` y `--mm-font-size` sobre `document.documentElement.style` inmediatamente, y `guardar_config(nextConfig)` persiste en `.markman/config.json` vía IPC.
