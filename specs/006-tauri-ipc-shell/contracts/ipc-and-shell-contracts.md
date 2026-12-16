# Interface & Component Contracts (`006-tauri-ipc-shell`)

**Date**: 2026-12-15 | **Branch**: `006-tauri-ipc-shell` | **Spec**: [spec.md](../spec.md)

## 1. Frontera IPC Tauri (`src-tauri/src/lib.rs` ↔ `src/services/ipc.ts`)

Todos los comandos usan `#[tauri::command(rename_all = "snake_case")]`, devuelven `Result<T, VaultError>`, contienen `<= 15` líneas efectivas y cero lógica de negocio.

| # | Comando IPC | Argumentos | Retorno | Evento / Notas |
|---|---|---|---|---|
| 1 | `abrir_boveda` | `{ root_path: string }` | `VaultNode` | Inicia `forward_vault_events` y reemplaza generación previa. |
| 2 | `leer_nota` | `{ path: string }` | `NoteDocument` | Lectura bajo demanda sin caché HTML. |
| 3 | `guardar_nota` | `{ path: string, content: string, expected_revision: string }` | `NoteDocument` | Escritura atómica con control de concurrencia (`Conflict`). |
| 4 | `crear_nota` | `{ path: string, content: string }` | `NoteDocument` | Usado por creación normal, plantillas y notas diarias. |
| 5 | `eliminar_nota` | `{ path: string }` | `void` | Solo tras confirmación explícita en UI. |
| 6 | `renombrar_nota` | `{ old_path: string, new_path: string }` | `NoteDocument` | Actualiza referencias en grafo e índice. |
| 7 | `previsualizar_md` | `{ content: string }` | `string` | HTML sanitizado; reutilizado por exportación `.html` en frontend. |
| 8 | `buscar_notas` | `{ query: string }` | `SearchHit[]` | Invocado con debounce (~200 ms) y descarte de tickets obsoletos. |
| 9 | `leer_config` | `{}` | `VaultConfig` | Lee `.markman/config.json` (o defaults). |
| 10 | `guardar_config` | `{ config: VaultConfig }` | `VaultConfig` | Persiste `layout_widths`, `collapsed_panels`, tema y carpetas. |
| 11 | `listar_temas` | `{}` | `ThemeDefinition[]` | Lista presets integrados + `.markman/themes/*.json`. |
| 12 | `obtener_grafo` | `{ include_tags?: boolean, center_path?: string, depth?: number }` | `VaultGraphSnapshot` | Snapshot de topología en RAM. |

### Evento IPC Saliente
- **Nombre**: `vault-changed`
- **Payload**: `ExternalChangeEvent` (`Created` | `Modified` | `Deleted` | `Renamed`)
- **Suscripción**: `subscribeVaultChanged(handler): Promise<() => void>`

---

## 2. Contratos de Componentes de `src/components/sidebar/`

Exportados públicamente desde `src/components/sidebar/index.ts` para su consumo exclusivo por `src/App.tsx`:

### `SidebarProps`
```ts
export interface SidebarProps {
  activePath: string | null;
  vaultTree?: VaultNode | null;
  templatesFolder?: string;
  onSelectNote: (path: string) => void;
  onVaultOpened?: (tree: VaultNode) => void;
  onTreeChange?: (tree: VaultNode) => void;
  onNoteRenamed?: (oldPath: string, newPath: string) => void;
  onNoteDeleted?: (path: string) => void;
  onOpenSettings?: () => void;
  onOpenGraph?: () => void;
  onCollapse?: () => void;
  beforeVaultMutation?: (path: string | null) => Promise<boolean>;
  onBusyChange?: (busy: boolean) => void;
  ipc?: VaultIpcClient;
  pickFolder?: () => Promise<string | null>;
}
```
> Retrocompatibilidad garantizada: todas las props nuevas son opcionales para no romper pruebas existentes (`sidebarRender.test.ts`).

### `DailyCalendarProps` (montado en el panel derecho de `src/App.tsx`, debajo de `BacklinksPanel`)
```ts
export interface DailyCalendarProps {
  vaultTree: VaultNode | null;
  dailyNotesFolder: string;
  activePath: string | null;
  onOpenOrCreateDailyNote: (dateIso: string) => Promise<void> | void;
}
```

### `QuickSwitcherProps` (`Ctrl+O`)
```ts
export interface QuickSwitcherProps {
  open: boolean;
  notePaths: readonly string[];
  onSelectNote: (path: string) => void;
  onClose: () => void;
}
```

### `CommandPaletteProps` (`Ctrl+P`)
```ts
export interface CommandPaletteProps {
  open: boolean;
  commands: readonly ShellCommand[];
  onClose: () => void;
}
```

---

## 3. Contrato de Integración con Módulos Hermanos (Solo Lectura / Consumo por Barrel)

- `src/App.tsx` importa de `src/components/editor/index.ts`:
  - `EditorView`, `EditorViewHandle`, `GRAPH_TAB_ID`, `SETTINGS_TAB_ID`, `applyThemeAndConfig`
- `src/App.tsx` importa de `src/components/backlinks/index.ts`:
  - `BacklinksPanel`
- `src/App.tsx` NO modifica ningún archivo dentro de `src/components/editor/` ni `src/components/backlinks/`.
