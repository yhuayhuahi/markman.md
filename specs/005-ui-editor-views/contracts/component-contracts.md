# Component & Integration Contracts: `005-ui-editor-views` (v2.0)

**Feature**: `005-ui-editor-views` | **Date**: 2026-12-15

---

## 1. Contrato Público de `src/components/editor/`

Exportado desde `src/components/editor/index.ts`:
- `EditorView`, `type EditorViewProps`, `type EditorViewHandle`
- `type EditorViewMode` (`"live" | "preview" | "source"`)
- `SETTINGS_TAB_ID` (`"__settings__"`), `GRAPH_TAB_ID` (`"__graph__"`), `isSpecialTab`
- `applyThemeAndConfig` (helper puro para aplicar `VaultConfig` + `ThemeDefinition` a `:root`)

### `EditorViewProps` (100 % retrocompatible con `src/App.tsx` actual)

```ts
export interface EditorViewHandle {
  prepareVaultMutation(path: string | null): Promise<boolean>;
  /** Desplaza suavemente el editor activo (CodeMirror o Lectura) a un encabezado del Outline. */
  scrollToHeading?(headingText: string, lineNumber: number): void;
}

export interface EditorViewProps {
  ref?: Ref<EditorViewHandle>;
  vaultMutationPending?: boolean;
  /** Ruta relativa de nota `.md`, SpecialTabId (`__settings__` | `__graph__`) o `null`. */
  notePath: string | null;
  /** Rutas y pestañas especiales abiertas (solo IDs/rutas, sin caché HTML en RAM). */
  openTabs?: readonly string[];
  /** Rutas disponibles de la bóveda para autocompletado de `[[wikilinks]]` en CodeMirror 6. */
  vaultNotePaths?: readonly string[];
  onSelectTab?: (path: string) => void;
  onCloseTab?: (path: string) => void;
  leftCollapsed?: boolean;
  onExpandLeft?: () => void;
  rightCollapsed?: boolean;
  onExpandRight?: () => void;
  targetSection?: string | null;
  /** Default: "live". */
  defaultViewMode?: EditorViewMode;
  onNavigate?: (targetPath: string, section?: string) => void;
  onActivePathChange?: (newPath: string) => void;
  onNoteClosed?: (closedPath: string) => void;
  onBrokenLinkClick?: (target: string, label?: string) => void;
  onExternalLinkClick?: (href: string) => void;
  /** Callback desacoplado al pulsar un chip `#etiqueta` en PropertiesHeader (Clarificación Q4). */
  onSelectTag?: (tag: string) => void;
  /** Emite el NoteDocument vigente cada vez que carga, guarda o refresca relaciones. */
  onDocumentChange?: (doc: NoteDocument | null) => void;
  /** Emite el borrador Markdown actual para sincronizar Outline en vivo sin esperar guardado. */
  onDraftChange?: (draft: string) => void;
  /** Callback opcional cuando SettingsTab guarda una nueva VaultConfig. */
  onConfigChange?: (config: VaultConfig) => void;
  ipc?: VaultIpcClient;
}
```

---

## 2. Contrato Público de `src/components/backlinks/`

Exportado desde `src/components/backlinks/index.ts`:
- `BacklinksPanel`, `type BacklinksPanelProps`, `type RightPanelTab`
- `GraphView`, `type GraphViewProps`
- `extractOutlineHeadings`, `type OutlineHeadingItem`

### `BacklinksPanelProps` (100 % retrocompatible con `src/App.tsx` actual)

```ts
export interface BacklinksPanelProps {
  activePath: string | null;
  backlinks: readonly string[];
  brokenLinks: readonly string[];
  /** Markdown actual de la nota (borrador o guardado) para alimentar la pestaña Outline H1–H6. */
  markdownContent?: string;
  onSelectNote: (targetPath: string) => void;
  onBrokenLinkClick?: (target: string) => void;
  /** Callback al seleccionar un encabezado en la pestaña Outline. */
  onSelectHeading?: (headingText: string, lineNumber: number) => void;
  onCollapse?: () => void;
  /** Pestaña inicial opcional del panel derecho (default: "backlinks"). */
  defaultTab?: RightPanelTab;
  ipc?: VaultIpcClient;
}
```

### `GraphViewProps`

```ts
export interface GraphViewProps {
  mode: "local" | "global";
  centerPath?: string | null;
  depth?: number;
  onSelectNote: (targetPath: string) => void;
  ipc?: VaultIpcClient;
}
```

---

## 3. Contrato IPC Consumido (Congelado en `src/services/ipc.ts` y `src/types/contracts.ts`)

| Operación IPC | Uso en `005-ui-editor-views` |
|---------------|------------------------------|
| `leer_nota(path)` | Carga inicial de nota, recarga tras `Modified`/`Renamed` limpio, refresco silencioso de relaciones y obtención de `latest.revision` al resolver conflictos. |
| `guardar_nota(path, content, expected_revision)` | Auto-guardado con *debounce* de 500 ms, *flush* `FR-008` y consolidación de conflictos. |
| `crear_nota(path, content)` | Acción **Recrear nota** tras `Deleted` con borrador local. |
| `previsualizar_md(content)` | Exclusivamente al entrar en *Modo Lectura* con borrador no renderizado y al exportar a HTML limpio si la nota tiene cambios pendientes. |
| `leer_config()` / `guardar_config(config)` / `listar_temas()` | Pestaña `__settings__` (`SettingsTab.tsx`) y aplicación en vivo de tokens `--mm-*`. |
| `obtener_grafo(query?)` | Pestaña `__graph__` (`{ include_tags }`) y pestaña `Grafo local` (`{ center_path, depth: 1, include_tags }`). |
| `subscribeVaultChanged(handler)` | Suscripción reactiva en `useEditorSession.ts` (limpiada al desmontarse). |

---

## 4. Contrato HTML de `003-markdown-and-links` Consumido por `MarkdownPreview.tsx`

| Elemento / Selector | Comportamiento requerido en `MarkdownPreview.tsx` |
|---------------------|---------------------------------------------------|
| `a.wikilink` (sin `data-broken="true"`) | `preventDefault()`; lee `data-target` y opcional `data-section` → `onNavigate(target, section)`. |
| `a.wikilink.wikilink-broken` / `a[data-broken="true"]` | `preventDefault()`; estilo visual diferenciado → `onBrokenLinkClick(data-target, textContent)`. |
| Otros `<a>` (`http://`, `https://`, `mailto:`) | `preventDefault()` obligatorio para evitar reemplazar el WebView → `onExternalLinkClick(href)`. |
| `pre[data-lang]` (no `mermaid`) | Barra superior con lenguaje (`data-lang`), botón **Copiar** con feedback visual y resaltado `span.tok-*`. |
| `pre[data-diagram="mermaid"]` | Carga diferida `import("mermaid")` (`securityLevel: "strict"`), render SVG; si falla sintaxis, conserva `<pre>` original intacto. |
| `span[data-math="inline"]`, `div[data-math="block"]` | Carga diferida `import("katex")`, render matemático; si falla sintaxis, conserva texto plano original intacto. |
| `div.mm-callout[data-callout]` | Estilizado por variante (`note`, `tip`, `important`, `warning`, `caution`) con `.mm-callout-title` y `.mm-callout-body`. |
| `<details>`, `<summary>`, `<kbd>`, `<mark>`, `<sub>`, `<sup>`, `<table>`, `<input disabled type="checkbox">` | Estilizado limpio respetando `style="text-align: left\|center\|right"` en celdas. |

---

## 5. Tokens CSS Canónicos (`--mm-*`)

Compartidos entre `editor.css`, `backlinks.css` y `themeRuntime.ts`:
- Superficies y texto: `--mm-bg-base`, `--mm-bg-surface`, `--mm-bg-elevated`, `--mm-border`, `--mm-text-primary`, `--mm-text-muted`, `--mm-accent`, `--mm-danger`, `--mm-warning`, `--mm-success`.
- Tipografía: `--mm-font-family`, `--mm-font-size`, `--mm-font-mono`.
- Sintaxis Markdown / Código (`tok-*`): `--mm-tok-keyword`, `--mm-tok-string`, `--mm-tok-comment`, `--mm-tok-number`, `--mm-tok-fn`, `--mm-tok-type`, `--mm-tok-operator`, `--mm-tok-punctuation`, `--mm-md-strong-color` (default `inherit` en temas neutros), `--mm-md-em-color` (default `inherit` en temas neutros).
