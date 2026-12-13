# Component & Integration Contracts (`005-ui-editor-views`)

**Feature**: `005-ui-editor-views` | **Date**: 2026-12-13 | **Spec**: [spec.md](../spec.md)

Este documento define las interfaces públicas desacopladas (`FR-012`) que exponen `src/components/editor/` y `src/components/backlinks/` para integrarse sin fricción con `006-tauri-ipc-shell` (`src/components/sidebar/` y `src/App.tsx`), así como los contratos que consumen de `001-core-foundation` y `003-markdown-and-links`.

---

## 1. Contrato Público de `src/components/editor/index.ts`

```ts
import type { NoteDocument } from "../../types/contracts";
import type { VaultIpcClient } from "../../services/ipc";

export type EditorViewMode = "edit" | "preview" | "split";

export interface EditorViewProps {
  /** Ruta relativa de la nota abierta, o null si no hay nota seleccionada. */
  notePath: string | null;
  /** Lista de rutas abiertas como pestañas (solo rutas, sin caché HTML en RAM). */
  openTabs?: readonly string[];
  /** Callback al seleccionar otra pestaña (ejecutado tras flush saliente exitoso). */
  onSelectTab?: (path: string) => void;
  /** Callback al cerrar una pestaña (ejecutado tras flush saliente exitoso si es la activa). */
  onCloseTab?: (path: string) => void;
  /** Estado de colapso del panel izquierdo para mostrar botón de expansión en la barra superior. */
  leftCollapsed?: boolean;
  onExpandLeft?: () => void;
  /** Estado de colapso del panel derecho para mostrar botón de expansión en la barra superior. */
  rightCollapsed?: boolean;
  onExpandRight?: () => void;
  /** Sección opcional (#seccion) a la que desplazar al abrir/renderizar la nota. */
  targetSection?: string | null;
  /** Modo de vista inicial si el padre no controla el estado (default: "split"). */
  defaultViewMode?: EditorViewMode;
  /** Callback cuando el usuario hace clic en un [[wikilink]] válido (emitido tras flush saliente exitoso si estaba sucia). */
  onNavigate?: (targetPath: string, section?: string) => void;
  /** Callback cuando la nota activa cambia de ruta (`Renamed`) o se revierte a la ruta vigente tras fallo de flush (`FR-008`). */
  onActivePathChange?: (newPath: string) => void;
  /** Callback cuando la nota activa se cierra (tanto tras `Deleted` limpio como tras `Deleted` sucio + "Descartar y cerrar"). */
  onNoteClosed?: (closedPath: string) => void;
  /** Callback informativo cuando el usuario hace clic en un [[wikilink]] roto. */
  onBrokenLinkClick?: (target: string, label?: string) => void;
  /** Callback opcional cuando se intercepta un enlace externo (http/https/mailto). */
  onExternalLinkClick?: (href: string) => void;
  /** Emite el NoteDocument vigente cada vez que carga, guarda o refresca relaciones (alimenta BacklinksPanel). */
  onDocumentChange?: (doc: NoteDocument | null) => void;
  /** Inyección opcional del cliente IPC (por defecto usa `ipcClient` de `src/services/ipc.ts`). */
  ipc?: VaultIpcClient;
}
```

### Garantías de Integración (`FR-008`, `FR-012`)
- Al cambiar la prop `notePath` desde el contenedor padre (o al hacer clic interno en un wikilink):
  - Si existen cambios locales sin guardar y no hay conflicto externo bloqueado, el editor ejecuta `guardar_nota` sobre la nota saliente antes de cargar la entrante (y, en clics internos de `wikilink`, solo emite `onNavigate` una vez confirmado el guardado).
  - Si ese guardado falla con `VaultError`, el editor conserva la nota saliente abierta con el error visible sin descartar el borrador; en cambios iniciados por la prop `notePath`, invoca además `onActivePathChange(activePath)` para resincronizar la ruta seleccionada en el contenedor padre.
- `onDocumentChange` notifica inmediatamente a cualquier panel hermano (`BacklinksPanel`) cuando se carga una nota, finaliza `guardar_nota` / `crear_nota`, se refrescan backlinks tras un evento `vault-changed`, o se cierra la nota (`null`).

---

## 2. Contrato Público de `src/components/backlinks/index.ts`

```ts
export interface BacklinksPanelProps {
  /** Ruta relativa de la nota activa, o null si no hay nota seleccionada. */
  activePath: string | null;
  /** Lista de rutas entrantes (`NoteDocument.backlinks`). */
  backlinks: readonly string[];
  /** Lista de enlaces rotos (`NoteDocument.broken_links`). */
  brokenLinks: readonly string[];
  /** Callback al hacer clic sobre un backlink entrante para abrir esa nota. */
  onSelectNote: (targetPath: string) => void;
  /** Callback opcional al hacer clic sobre un enlace roto en el panel. */
  onBrokenLinkClick?: (target: string) => void;
  /** Callback opcional para contraer este panel lateral desde su cabecera superior. */
  onCollapse?: () => void;
}
```

### Garantías de Presentación (`FR-009`, `FR-010`)
- `activePath === null`: muestra estado vacío claro y orientador sin controles rotos.
- Sección **Backlinks entrantes**: muestra contador insignia, filas clicables con título base + carpeta secundaria y estado vacío limpio si `backlinks.length === 0`.
- Sección **Enlaces rotos**: diferenciada visualmente (acento ámbar/advertencia), muestra contador insignia, destinos sin resolver y estado vacío limpio si `brokenLinks.length === 0`.

---

## 3. Contratos Consumidos (Solo Lectura — Congelados)

### 3.1 IPC (`src/services/ipc.ts` y `src/types/contracts.ts` — `001-core-foundation`)
- Comandos usados por `005-ui-editor-views`:
  - `leer_nota(path: string): Promise<NoteDocument>`
  - `guardar_nota(path: string, content: string): Promise<NoteDocument>`
  - `crear_nota(path: string, content: string): Promise<NoteDocument>` (solo al elegir **Recrear nota** tras `Deleted` externo con borrador local)
  - `previsualizar_md(content: string): Promise<string>`
  - `subscribeVaultChanged(handler: (event: ExternalChangeEvent) => void): Promise<() => void>`

### 3.2 HTML Renderizado (`origin/003-markdown-and-links:specs/003-markdown-and-links/contracts/html-output.md`)
- Enlace válido: `<a href="#" class="wikilink" data-target="projects/alpha.md" data-section="inicio">alias</a>` (`data-section` opcional).
- Enlace roto: `<a href="#" class="wikilink wikilink-broken" data-target="nota-inexistente" data-broken="true">nota-inexistente</a>`.
- `preventDefault()` obligatorio en **todos** los clics sobre `<a>` (incluidos `http://`, `https://`, `mailto:`).
- Bloques de código: `<code class="language-...">`.
- Listas de tareas: `<input disabled type="checkbox">` (y `checked`).
- Tablas: respetan `style="text-align: left|center|right"`.
- Encabezados (`<h1>`–`<h6>`): **no incluyen `id`**; el salto a `#seccion` compara el texto normalizado del encabezado.

---

## 4. Tokens de Tema CSS Compartibles (`--mm-*`)

Definidos con valores por defecto (One Dark Pro / Gemini Chat oscuro) dentro de `editor.css` y `backlinks.css`, listos para ser heredados o sobreescritos desde el contenedor global en `006-tauri-ipc-shell` (incluido el futuro árbol de archivos estilo Obsidian en `src/components/sidebar/`):

| Token CSS | Valor por defecto | Uso |
|-----------|-------------------|-----|
| `--mm-bg-editor` | `#1e1f24` | Fondo principal del editor y vista de lectura |
| `--mm-bg-panel` | `#181a1f` | Fondo de paneles laterales (`backlinks/`, futuro `sidebar/`) y barra superior |
| `--mm-bg-elevated` | `#262932` | Código inline, píldora de estado inferior derecha, controles activos |
| `--mm-border` | `#2e3340` | Divisores, bordes de tablas y contornos sutiles |
| `--mm-text-primary` | `#dce0e8` | Texto principal de notas y encabezados H1 |
| `--mm-text-secondary` | `#8b93a6` | Breadcrumbs, rutas secundarias, placeholders y métricas |
| `--mm-accent-heading` | `#c678dd` | Acento suave para encabezados secundarios y énfasis |
| `--mm-accent-link` | `#8ab4f8` | `a.wikilink` válidos, foco y acciones primarias |
| `--mm-status-saved` | `#98c379` | Indicador `Guardado` y citas/cursivas sutiles |
| `--mm-status-warn` | `#e5c07b` | `Cambios pendientes`, `a.wikilink-broken` y banners de conflicto |
| `--mm-status-error` | `#e06c75` | Errores `VaultError` y acciones destructivas |
| `--mm-font-sans` | `Inter, system-ui, -apple-system, sans-serif` | Interfaz y encabezados |
| `--mm-font-mono` | `"JetBrains Mono", "Fira Code", ui-monospace, monospace` | Lienzo Markdown puro y bloques de código |
