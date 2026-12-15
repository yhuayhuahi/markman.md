# Phase 0 Research: Puente Delgado IPC y Shell v2.0 (`006-tauri-ipc-shell`)

**Date**: 2026-12-15 | **Branch**: `006-tauri-ipc-shell` | **Spec**: [spec.md](./spec.md)

## 1. Adaptador IPC Tauri y Transporte Conmutable (`src-tauri/src/lib.rs` + `src/services/ipc.ts`)

- **Decision**: Mantener los 12 comandos ya expuestos en `src-tauri/src/lib.rs` (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) con `AppState(Mutex<VaultService>)`, retransmisión `forward_vault_events` sobre canal `vault-changed`, y el cliente conmutable `createTauriIpcClient` / `MockVaultProvider` en `src/services/ipc.ts`.
- **Rationale**: El adaptador actual ya satisface estrictamente el límite constitucional de `<= 15` líneas efectivas por comando (máximo actual: 10 líneas en `obtener_grafo` y `abrir_boveda`), cero lógica de dominio, cero `panic!`/`unwrap()`, y maneja la reconexión/reconciliación segura al cambiar de bóveda (`generation` + cierre de `Receiver`). En `src/services/ipc.ts`, `IPC_MODE` ya conmuta limpiamente entre `tauri` y `mock` sin cambiar firmas públicas. Solo requiere auditoría y pruebas unitarias/de contrato adicionales que cubran los 4 comandos v2.0 (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) en ambos transportes.
- **Alternatives considered**:
  - Usar `tauri::async_runtime::Mutex` con comandos `async`: descartado porque `VaultService` es síncrono y `std::sync::Mutex` con liberación inmediata antes de esperas de reintento (`retry_reconciliation`) evita overhead y mantiene cada comando en `<= 10` líneas.
  - Crear un comando IPC nuevo para exportar HTML/PDF: descartado por el Principio VI (contrato congelado) y aclaración Q1; la exportación en Command Palette se resuelve en el frontend reutilizando `previsualizar_md` y `window.print()`.

## 2. Layout Tipo Obsidian de 3 Paneles Redimensionables y Vista Paralela (`src/App.tsx`, `src/app.css`)

- **Decision**: Implementar el shell de `src/App.tsx` con CSS Grid dinámico controlado por porcentajes (`layout_widths: { left, center, right }`, inicial `25 | 50 | 25`) y banderas `collapsed_panels: { left, right }`, con 2 divisores arrastrables (`pointerdown` / `pointermove` / `pointerup`) acotados a `15% <= left, right <= 40%` y `center >= 25%`. Persistir `layout_widths` en `pointerup` y `collapsed_panels` inmediatamente al contraer/expandir mediante `guardar_config`. Para vista paralela (Split View), gestionar dos panes independientes (`primary` y `secondary`) con estado `activePane: "primary" | "secondary"`.
- **Rationale**: Cumple `FR-013` y la aclaración Q2/Q5: evita ráfagas de escrituras atómicas en `.markman/config.json` durante el arrastre, garantiza legibilidad mínima en todos los paneles y reutiliza `EditorView` (con `leftCollapsed`/`onExpandLeft`, `rightCollapsed`/`onExpandRight`, `vaultNotePaths`, `onDraftChange`, `onConfigChange`) y `BacklinksPanel` (con `onCollapse`, `markdownContent`, `onSelectHeading`) sin modificar archivos de `005-ui-editor-views`.
- **Alternatives considered**:
  - Librería externa de paneles redimensionables (`react-resizable-panels`): descartada para mantener el frontend liviano sin dependencias nuevas innecesarias; un hook puro (`useResizableLayout` o lógica en `shellModel.ts`) con Pointer Events cubre el requisito en < 100 líneas y es 100 % testeable en Node.
  - Guardar configuración con `debounce` mientras se arrastra: descartado por Q5; guardar solo en `pointerup` reduce I/O a exactamente una escritura atómica por gesto.

## 3. Explorador Dividido (Carpetas Arriba / Archivos Abajo) y Plantillas (`src/components/sidebar/`)

- **Decision**: Evolucionar `src/components/sidebar/` para dividir el explorador en dos particiones visibles cuando hay una bóveda abierta:
  1. **Partición superior (`FolderTree`)**: árbol puro y recursivo de carpetas (incluyendo la raíz de la bóveda como nodo seleccionable `""`) con estado `expanded` preservado ante eventos `vault-changed`.
  2. **Partición inferior (`FileList`)**: lista ordenada de archivos `.md` directos de `selectedFolder` (en raíz `""`, solo los `.md` directos de la raíz; en subcarpetas, solo sus `.md` directos), con acciones de selección, renombrado y eliminación con confirmación explícita.
  Al crear una nota, consultar las plantillas `.md` presentes bajo `config.templates_folder` (por defecto `"templates"`) en el `VaultNode` vigente; si existen, ofrecer un `<select>` ("Nota en blanco" + nombres de plantilla), leer la plantilla vía `leer_nota`, reemplazar `{{date}}` (`YYYY-MM-DD` en fecha local) y `{{title}}` (nombre de la nota sin `.md`) y enviarlo a `crear_nota(target, content)`. Si `templates_folder` no existe o está vacío, omitir el selector sin error.
- **Rationale**: Satisface `FR-008`, `FR-009`, `FR-014` y Q4 sin añadir comandos IPC nuevos (las plantillas se descubren desde el propio `VaultNode` y se leen bajo demanda con `leer_nota`). Mantiene `crear_nota(path, content)` atómico en una sola llamada.
- **Alternatives considered**:
  - Mostrar recursivamente todas las notas al seleccionar la raíz: descartado en Q4 para mantener el comportamiento estricto de explorador dividido por carpeta.
  - Crear nota vacía y luego llamar `guardar_nota`: innecesario porque `crear_nota(path, content)` ya acepta contenido inicial.

## 4. Mini Calendario de Notas Diarias (`src/components/sidebar/DailyCalendar.tsx` montado en panel derecho de `src/App.tsx`)

- **Decision**: Implementar un componente puro y compacto `DailyCalendar` dentro de `src/components/sidebar/` (re-exportado por `src/components/sidebar/index.ts`) y montarlo en el panel derecho de `src/App.tsx`, directamente debajo de `<BacklinksPanel />`, sin modificar ningún archivo de `src/components/backlinks/`. El calendario deriva los días con nota existente del conjunto de rutas del `VaultNode` que coinciden con `<daily_notes_folder>/YYYY-MM-DD.md`. Al hacer clic en un día: si la ruta existe, la abre con `onSelectNote`; si no existe, invoca `crear_nota("<daily_notes_folder>/YYYY-MM-DD.md", "# YYYY-MM-DD\n\n")`, actualiza el árbol y la abre inmediatamente.
- **Rationale**: Cumple `FR-001` (cero modificaciones en `src/components/backlinks/`), `FR-015` y la aclaración explícita del usuario en Q3 (ubicarlo en el panel derecho debajo de backlinks/enlaces rotos para conservar el layout principal de `005`).
- **Alternatives considered**:
  - Ubicar el calendario en la barra lateral izquierda: descartado por preferencia explícita del usuario en Q3.
  - Modificar `BacklinksPanel.tsx` para incrustar el calendario: prohibido por `FR-001` y la Matriz Zero-Collision.

## 5. Quick Switcher (`Ctrl+O`), Command Palette (`Ctrl+P`) y Exportación Frontend

- **Decision**: Implementar dos modales de teclado ligeros dentro de `src/components/sidebar/` (exportados por `index.ts` y activados globalmente desde `src/App.tsx` vía listener `keydown` para `Ctrl+O` / `Cmd+O` y `Ctrl+P` / `Cmd+P`):
  - **Quick Switcher (`Ctrl+O`)**: búsqueda difusa (*subsequence scoring* sobre ruta y título derivado) sobre el listado plano de notas `.md` del `VaultNode` actual, navegable con `ArrowUp`/`ArrowDown`/`Enter`/`Escape`.
  - **Command Palette (`Ctrl+P`)**: lista filtrable de comandos accionables del shell (Crear nueva nota, Abrir nota diaria de hoy, Abrir Ajustes, Abrir Grafo, Alternar vista dividida, Cambiar tema ciclando/seleccionando temas de `listar_temas`, Exportar nota activa como HTML autocontenido vía `previsualizar_md`, Imprimir / Exportar PDF vía `window.print()`).
- **Rationale**: Cumple `FR-015` y Q1 manteniendo 100 % de operación offline sin dependencias de terceros ni cambios en el contrato IPC. La exportación HTML genera un documento autocontenido con estilos básicos e inyecta únicamente el HTML ya sanitizado por `previsualizar_md` (Principio IV).
- **Alternatives considered**:
  - Usar `fuse.js` o `cmdk`: descartado para evitar peso adicional en el bundle cuando un algoritmo determinista de puntuación difusa en `shellCommands.ts` / `fuzzyMatch.ts` ocupa ~40 líneas y es directamente testeable.
