# Research & Technical Decisions: `005-ui-editor-views` (v2.0)

**Date**: 2026-12-15 | **Feature**: `005-ui-editor-views`

---

## 1. Motor de Edición: CodeMirror 6 para *Live Preview* pragmático y *Fuente estilizada*

- **Decision**: Incorporar el conjunto modular mínimo de CodeMirror 6 (`@codemirror/state`, `@codemirror/view`, `@codemirror/language`, `@codemirror/lang-markdown`, `@codemirror/autocomplete`, `@codemirror/search`, `@codemirror/commands`, `@lezer/highlight`) encapsulado en `src/components/editor/MarkdownCodeMirror.tsx` y extensiones puras en `src/components/editor/cmExtensions.ts`.
- **Rationale**:
  - Permite un único modelo de documento en memoria (`EditorState`) compartiendo historial, posición de cursor, búsqueda interna (`Ctrl+F` vía `@codemirror/search`) y autocompletado de `[[wikilinks]]` (`@codemirror/autocomplete`) entre **Modo Live Preview** (`live`) y **Modo Fuente** (`source`).
  - Usando `Compartment` para alternar entre las decoraciones de *Live Preview* y *Fuente*, el cambio `live ↔ source` ocurre en `< 5 ms` sin desmontar el editor ni perder selección/scroll (`SC-003`).
  - La arquitectura de `ViewPlugin` + `Decoration.replace` / `Decoration.mark` sobre el árbol sintáctico de `@codemirror/lang-markdown` (limitado a `view.visibleRanges`) mantiene latencia `< 16 ms` por pulsación (`SC-001`) incluso en notas largas.
  - En *Live Preview* pragmático (Clarificación 2026-12-15), las decoraciones ocultan marcadores Markdown solo cuando la selección no intersecta la línea/nodo para: encabezados (`#`), negrita (`**`), cursiva (`*`), tachado (`~~`), código inline (`` ` ``), `[[wikilinks]]`, enlaces `[texto](url)`, checkboxes (`- [ ]`/`- [x]`), citas (`>`) y separadores (`---`). Los bloques complejos (tablas, callouts, bloques de código cercados, Mermaid, KaTeX) se estilizan en CodeMirror y mantienen su render completo en **Modo Lectura**.
  - En *Modo Fuente*, se desactiva el `Compartment` de ocultamiento de marcadores y se conserva el `HighlightStyle` semántico vinculado a tokens CSS `--mm-*` (encabezados, negritas, cursivas, código inline, enlaces), respetando la regla de temas neutros (sin forzar cambios de color en negrita/cursiva salvo que el tema activo defina el token correspondiente).
- **Alternatives considered**:
  - *Textarea + overlay*: frágil con fuentes proporcionales, saltos de línea y sin AST real para *Live Preview*.
  - *Widgets HTML completos en CodeMirror para tablas/Mermaid/KaTeX*: duplica el motor de renderizado de Rust, viola el presupuesto de complejidad y riesgo de `< 16 ms` por tecla; descartado en Clarificación Q1.

---

## 2. Reemplazo del doble debounce por canal único de guardado + preview bajo demanda

- **Decision**: Eliminar el antiguo modo `split` y el temporizador de 120 ms a `previsualizar_md`. En `editorSession.ts`, los modos válidos pasan a ser `"live" | "preview" | "source"` (default `"live"`). Mientras el usuario edita en `live` o `source`, solo corre el *debounce* de `500 ms` hacia `guardar_nota(path, content, expected_revision)`. Al cambiar a `"preview"` (*Modo Lectura*) con un borrador pendiente (`dirty === true`) o sin HTML fresco para la versión actual, se invoca `previsualizar_md(draft)` una sola vez de forma inmediata con guarda de versión/época.
- **Rationale**:
  - Cumple `FR-002`, `FR-003`, `FR-005`, `FR-006`, `SC-001` y `SC-002`: cero llamadas IPC a `previsualizar_md` mientras se escribe en CodeMirror 6.
  - Simplifica la máquina de estados y elimina el tráfico innecesario IPC durante ráfagas de escritura.
- **Alternatives considered**:
  - *Mantener `previsualizar_md` en segundo plano*: desperdicia CPU/IPC cuando el visor HTML está oculto y contradice `FR-005` y `SC-001`.

---

## 3. Conflicto optimista (`VaultError { code: "Conflict" }`) y eventos `vault-changed`

- **Decision**: Integrar `VaultError { code: "Conflict" }` en `editorSession.ts` dentro del mismo flujo de resolución de conflictos externos (`ExternalConflictBanner`). Cuando `guardar_nota(path, draft, revision)` falla con `code === "Conflict"`:
  1. Se pausa el auto-guardado y se establece `conflict = { kind: "Modified", path }` (reutilizando el banner no intrusivo).
  2. **Recargar versión externa** invoca `leer_nota(path)` y reemplaza el borrador/revisión/HTML.
  3. **Conservar mis cambios** invoca primero `leer_nota(path)` para obtener la `revision` vigente en disco y luego `guardar_nota(path, draft, latest.revision)`, consolidando el borrador local sin perder caracteres.
- **Rationale**:
  - Alinea `005` con el bloqueo optimista introducido en `001`/`002` (`expected_revision`).
  - Garantiza cero pérdida silenciosa de trabajo (`SC-005`) y una única UX consistente de resolución de conflictos.
- **Alternatives considered**:
  - *Reintento silencioso automático*: puede sobrescribir cambios de un agente/editor externo sin consentimiento; descartado en Clarificación Q2.

---

## 4. Bloques de código enriquecidos, Mermaid y KaTeX 100 % offline con carga diferida

- **Decision**:
  - Instalar `mermaid` y `katex` como dependencias locales en `package.json` para operación 100 % offline.
  - En `MarkdownPreview.tsx`, tras inyectar el HTML sanitizado de Rust, ejecutar una pasada ligera de mejora progresiva sobre el contenedor DOM:
    1. **Bloques de código (`pre[data-lang]`)**: envolver/decorar con barra superior mostrando `data-lang`, botón **Copiar** (`navigator.clipboard.writeText` con feedback visual temporal `Copiado`) y soporte de clases `tok-*` estilizadas vía tokens `--mm-tok-*`.
    2. **Mermaid (`pre[data-diagram="mermaid"]`)**: solo si existe al menos un nodo coincidente en el DOM, cargar dinámicamente `const { default: mermaid } = await import("mermaid")`, inicializar con `securityLevel: "strict"` y tema acorde al `ThemeMode`, y renderizar SVG seguro; si el diagrama tiene sintaxis inválida, conservar intacto el `<pre>` de texto plano original sin mostrar avisos ni romper la nota.
    3. **KaTeX (`[data-math="inline"]`, `[data-math="block"]`)**: solo si existe al menos un nodo coincidente, cargar dinámicamente `const katex = await import("katex")` (y su CSS empaquetado localmente), renderizar con `throwOnError: true` dentro de `try/catch`; ante error de sintaxis, conservar el texto plano original intacto.
- **Rationale**:
  - Cumple `FR-004`, Principio IV (HTML sanitizado de Rust + `securityLevel: "strict"` en Mermaid), Principio V (cero costo de RAM/parseo de `mermaid`/`katex` en notas sin diagramas ni matemáticas) y Clarificación Q5.
- **Alternatives considered**:
  - *Importación estática al arranque*: incrementa el bundle inicial y la memoria residente innecesariamente.
  - *CDN externo*: prohibido por la restricción 100 % offline de la Constitución.

---

## 5. Pestañas especiales (`__settings__`, `__graph__`), Propiedades, Exportación HTML/PDF y Panel Derecho multipestaña

- **Decision**:
  - Definir identificadores constantes de pestañas especiales en `src/components/editor/specialTabs.ts`: `SETTINGS_TAB_ID = "__settings__"` y `GRAPH_TAB_ID = "__graph__"`. Al activarse cualquiera de ellas, `EditorView` realiza *flush* previo si había una nota sucia (`FR-008`) y monta `SettingsTab` o `GraphView` (modo global) sin cargar `NoteDocument` ni cachear HTML.
  - **Configuraciones (`SettingsTab.tsx`)**: consume `leer_config()`, `listar_temas()` y `guardar_config(config)` vía `ipc.ts`. Aplica en vivo los tokens `--mm-*`, `--mm-font-family` y `--mm-font-size` sobre `:root` (`applyThemeAndConfig` en `themeRuntime.ts`), reflejando inmediatamente tanto los temas prediseñados (`One Dark Pro`, `Gemini Dark`, `Gemini Light`, `Nord`, `Solarized Light`) como temas locales de `.markman/themes/*.json`.
  - **Lector de Propiedades (`PropertiesHeader.tsx`)**: panel colapsable encima del contenido de la nota que renderiza `NoteDocument.properties` (soportando `string`, `number`, `boolean`, `string[]`) y chips clickeables de `NoteDocument.tags` que invocan `onSelectTag?.(tag)` (Clarificación Q4).
  - **Exportación HTML/PDF (`noteExport.ts`)**:
    - *HTML limpio*: obtiene el HTML sanitizado vigente (vía `previsualizar_md(draft)` si la nota está sucia o `doc.html` si está limpia), lo envuelve en un documento HTML5 autocontenido con estilos tipográficos limpios y dispara descarga mediante `Blob` + `<a download="<titulo>.html">`.
    - *PDF*: asegura el visor de lectura actualizado e invoca `window.print()` apoyado por reglas `@media print` en `editor.css` que ocultan toolbar, barra de estado, paneles laterales y botones flotantes.
  - **Panel Derecho multipestaña (`BacklinksPanel.tsx`)**: añade pestañas `Backlinks` (entrantes + enlaces rotos), `Outline` (`outlineModel.ts` extrae encabezados `H1`–`H6` del Markdown/documento activo y emite `onSelectHeading?.(headingText, lineNumber)` para salto suave) y `Grafo local` (`GraphView.tsx` en modo compacto consultando `obtener_grafo({ center_path: activePath, depth: 1, include_tags })`).
  - **Grafo interactivo (`GraphView.tsx` + `graphLayout.ts`)**: motor ligero en SVG + simulación de fuerzas determinista en TypeScript puro (sin dependencias externas pesadas como D3/Cytoscape) con zoom/pan por ratón, toggle `include_tags`, clic en nodo `note` → `onSelectNote(id)`, clic en nodo `tag` → resalta localmente el nodo `tag` y sus notas vecinas conectadas (Clarificación Q4).
- **Rationale**:
  - Cero cambios al contrato IPC congelado (`contracts.ts` / `ipc.ts`), cero dependencias pesadas para el grafo, 100 % testable en `node --test` con modelos puros (`outlineModel.ts`, `graphLayout.ts`, `noteExport.ts`, `themeRuntime.ts`).
- **Alternatives considered**:
  - *D3-force / Cytoscape*: añade peso innecesario para grafos locales y globales de ~100–1,000 nodos cuando una simulación de fuerzas simple con Barnes-Hut/repulsión acotada y SVG interactivo es más liviana y mantenible.
