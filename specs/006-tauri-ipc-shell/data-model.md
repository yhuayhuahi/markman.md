# Data Model & State Transitions (`006-tauri-ipc-shell`)

**Date**: 2026-12-15 | **Branch**: `006-tauri-ipc-shell` | **Spec**: [spec.md](./spec.md)

> Los DTOs de contrato (`VaultNode`, `NoteDocument`, `SearchHit`, `VaultConfig`, `LayoutWidths`, `CollapsedPanels`, `ThemeDefinition`, `VaultGraphSnapshot`, `GraphQuery`, `ExternalChangeEvent`, `VaultError`) permanecen congelados en `src/types/contracts.ts` y `crates/vault_core/src/domain.rs`. Este documento modela el estado de presentación y coordinación propio del shell (`src/App.tsx`, `src/components/sidebar/`) y del adaptador IPC (`src-tauri/src/lib.rs`, `src/services/ipc.ts`).

---

## 1. Adaptador IPC y Cliente Conmutable

### `AppState` (`src-tauri/src/lib.rs`)
- **Fields**: `0: Mutex<VaultService>`
- **Invariants**:
  - Cada uno de los 12 comandos adquiere el mutex, delega en `VaultService` y devuelve `Result<T, VaultError>` en `<= 15` líneas efectivas.
  - Al invocar `abrir_boveda`, si `svc.take_watch_events()` devuelve `Some((generation, events))`, se inicia un hilo `forward_vault_events` ligado a `generation`. Al abrir otra bóveda, el receptor previo se desconecta y el hilo anterior termina limpiamente.

### `VaultIpcClient` & `IPC_MODE` (`src/services/ipc.ts`)
- **Modes**: `"tauri" | "mock"`
- **Invariants**:
  - Ambos modos implementan exactamente los 12 métodos del contrato más `subscribeVaultChanged`.
  - Todo rechazo en `createTauriIpcClient` se normaliza a `VaultError` (`isVaultError(e) ? e : { code: "IoError", message: String(e) }`).

---

## 2. Estado del Shell Principal (`src/App.tsx` + `src/components/sidebar/shellLayoutModel.ts`)

### `PaneState`
| Field | Type | Description |
|---|---|---|
| `tabs` | `string[]` | Rutas relativas abiertas en este panel (solo rutas, sin caché HTML en RAM). |
| `selection` | `{ path: string; section?: string } \| null` | Nota actualmente visible en este panel y sección opcional `#ancla`. |
| `document` | `NoteDocument \| null` | Último documento cargado en este panel (para alimentar `BacklinksPanel` cuando este panel está activo). |
| `draft` | `string` | Borrador Markdown en memoria del panel (alimenta Outline en vivo cuando este panel está activo). |

### `ShellState`
| Field | Type | Validation / Rules |
|---|---|---|
| `vaultTree` | `VaultNode \| null` | Árbol vigente de la bóveda abierta; actualizado por `abrir_boveda`, mutaciones locales y `vault-changed`. |
| `vaultConfig` | `VaultConfig` | Cargado vía `leer_config` al abrir bóveda; aplicado al DOM con `applyThemeAndConfig`. |
| `themes` | `ThemeDefinition[]` | Cargado vía `listar_temas` al abrir bóveda. |
| `layoutWidths` | `LayoutWidths` | Default `{ left: 25, center: 50, right: 25 }`. Restricciones: `15 <= left <= 40`, `15 <= right <= 40`, `center = 100 - left - right >= 25`. |
| `collapsedPanels` | `CollapsedPanels` | Default `{ left: false, right: false }`. |
| `splitOpen` | `boolean` | Indica si el panel secundario (`secondary`) está visible junto a `primary`. |
| `activePane` | `"primary" \| "secondary"` | Panel central enfocado al hacer clic. Si `splitOpen === false`, siempre `"primary"`. |
| `specialView` | `SpecialTabId \| null` | `"__settings__" \| "__graph__" \| null`. Cuando no es `null`, ocupa el área central completa preservando `primary` y `secondary`. |
| `overlay` | `"quick-switcher" \| "command-palette" \| null` | Modal de teclado activo (`Ctrl+O` / `Ctrl+P`). |

### State Transitions (Shell)
1. **Abrir bóveda**: `abrir_boveda` → resetea `primary`/`secondary`/`specialView`, carga `leer_config()` y `listar_temas()`, aplica tema con `applyThemeAndConfig`, sincroniza `layoutWidths` y `collapsedPanels` desde la config cargada.
2. **Arrastre de divisor (`pointermove` / `pointerup`)**:
   - Durante `pointermove`: recalcula `{ left, center, right }` respetando límites `15%–40%` laterales y `>= 25%` centro; actualiza estado visual sin escribir en disco.
   - En `pointerup`: invoca `guardar_config({ ...vaultConfig, layout_widths })` una sola vez.
3. **Colapso/expansión lateral**: alterna `collapsed_panels.left` o `collapsed_panels.right` e invoca inmediatamente `guardar_config`.
4. **Navegación a nota (`selectNote(path, section?)`)**: cierra `specialView` si estaba abierta, abre `path` en `activePane` (agregándola a `tabs` si no estaba).
5. **Renombrado / Eliminación de nota**: actualiza `tabs` y `selection` en **ambos** panes (`primary` y `secondary`) para evitar rutas huérfanas.
6. **Vista especial (`__settings__` / `__graph__`)**: activa `specialView` ocupando el ancho central completo; al cerrar (`onCloseTab`), vuelve a `null` restaurando `primary` y `secondary` intactos.

---

## 3. Explorador Dividido, Plantillas y Calendario (`src/components/sidebar/`)

### `SplitExplorerState`
| Field | Type | Description |
|---|---|---|
| `expandedFolders` | `ReadonlySet<string>` | Rutas relativas de carpetas expandidas en la partición superior; se preservan las existentes tras `vault-changed`. |
| `selectedFolder` | `string` | Ruta relativa de la carpeta seleccionada (`""` = raíz de la bóveda). |
| `directFiles` | `VaultNode[]` | Derivado: hijos con `is_dir === false` únicamente del nodo correspondiente a `selectedFolder`. |
| `availableTemplates` | `VaultNode[]` | Derivado: archivos `.md` encontrados bajo `config.templates_folder` dentro de `vaultTree`. |
| `dialog` | `CreateDialog \| RenameDialog \| DeleteDialog \| null` | `CreateDialog` incluye `templatePath: string` (`""` = Nota en blanco). |

### Template Substitution Rules
- `{{date}}` → fecha local actual formateada como `YYYY-MM-DD`.
- `{{title}}` → nombre base del archivo destino sin extensión `.md`.
- Si `availableTemplates.length === 0`, el diálogo de creación no muestra selector de plantilla (crea con `content = ""`).

### `DailyCalendarState`
| Field | Type | Description |
|---|---|---|
| `viewYear` | `number` | Año visible en el calendario (default: año actual). |
| `viewMonth` | `number` | Mes visible `0..11` (default: mes actual). |
| `existingDates` | `ReadonlySet<string>` | Derivado del `vaultTree`: conjunto de fechas `"YYYY-MM-DD"` cuya ruta `<daily_notes_folder>/YYYY-MM-DD.md` existe en la bóveda. |
| **Click on day `YYYY-MM-DD`** | Action | Si existe `<daily_notes_folder>/YYYY-MM-DD.md` → `onSelectNote(path)`. Si no existe → `crear_nota(path, "# YYYY-MM-DD\n\n")`, actualiza árbol y llama `onSelectNote(path)`. |

---

## 4. Quick Switcher y Command Palette

### `FuzzyMatchResult`
- Entrada: `query: string`, `paths: readonly string[]`.
- Reglas: búsqueda insensible a mayúsculas por subsecuencia; prioriza coincidencia en nombre de archivo y coincidencias consecutivas; si `query` está vacío, devuelve las rutas ordenadas alfabéticamente.

### `ShellCommand`
| Field | Type | Description |
|---|---|---|
| `id` | `string` | Identificador estable (`new-note`, `daily-note`, `open-settings`, `open-graph`, `toggle-split`, `cycle-theme`, `export-html`, `print-pdf`, etc.). |
| `label` | `string` | Nombre legible en español para filtrado en Command Palette. |
| `shortcut` | `string?` | Atajo informativo opcional (p. ej. `Ctrl+O`). |
| `disabled` | `boolean?` | Deshabilitado si requiere bóveda abierta o nota activa y no hay ninguna. |
| `run` | `() => void \| Promise<void>` | Acción ejecutable. |
