# Research & Technical Decisions: Vistas de Edición/Lectura, Auto-Guardado y Panel de Enlaces (`005-ui-editor-views`)

**Feature**: `005-ui-editor-views` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

## 1. Arquitectura de Estado y Pruebas sin Modificar `package.json`

- **Decision**: Separar toda la lógica reactiva y de negocio de UI (máquina de estados de sesión, doble *debounce*, control de versiones anti-carreras, manejo de `ExternalChangeEvent`, *flush* de guardado al navegar, delegación de clics en `<a>` y emparejamiento de encabezados `#seccion`) en módulos TypeScript puros dentro de `src/components/editor/` y `src/components/backlinks/`, consumidos por componentes React 19 delgados. Ejecutar pruebas automatizadas con `node --test` (integrado en Node.js `26.2.0` LTS) y `react-dom/server` (`renderToStaticMarkup`, ya presente en `package.json`). Dado que el *type-stripping* nativo de Node.js `26.2.0` rechaza sintaxis JSX (`.tsx`) e importaciones `.css`, se incluye un *loader hook* local `src/components/editor/tsxTestLoader.mjs` registrado vía `node:module` (`register(...)`) que usa `transformWithOxc` de `vite` (ya instalado en `node_modules`) para `.tsx` y retorna un módulo vacío para `.css`, manteniendo `0` cambios en `package.json`.
- **Rationale**: `FR-001` y `SC-006` exigen **0 modificaciones fuera de `src/components/editor/` y `src/components/backlinks/`**, lo que excluye editar `package.json` o `vite.config.ts`. Separar la lógica en controladores/reductores puros e inyectables (aceptando `VaultIpcClient` con valor por defecto `ipcClient` de `src/services/ipc.ts`) permite probar el 100 % de los escenarios de aceptación, temporizadores deterministas, carreras asíncronas y renderizado JSX sin añadir dependencias externas ni causar conflictos de merge.
- **Alternatives considered**:
  - Instalar `vitest`, `@testing-library/react` y `jsdom`: descartado porque requiere modificar `package.json`, `package-lock.json` y `tsconfig.json` fuera de las dos carpetas exclusivas asignadas.
  - Probar únicamente de forma manual en navegador: descartado por incumplir el rigor verificable de `SC-001`–`SC-006` y las puertas de calidad de `constitution.md`.

## 2. Doble Debounce y Control de Secuencia Anti-Carreras (`FR-005`, `FR-006`, `FR-007`)

- **Decision**: Implementar un controlador de temporizadores de doble canal acompañado de dos contadores monotónicos (`editVersion` y `sessionEpoch`):
  - **Canal rápido de previsualización (`PREVIEW_DEBOUNCE_MS = 120`)**: situado en el punto medio de la ventana exigida (`100–150 ms`). Solo se programa cuando `viewMode === "split"`. En `viewMode === "edit"` no se invoca `previsualizar_md`; al conmutar de `edit` hacia `preview` o `split` con cambios no previsualizados (`previewVersion !== editVersion`), se dispara inmediatamente `previsualizar_md` para garantizar frescura en `< 50 ms` de conmutación (`SC-003`).
  - **Canal de auto-guardado (`SAVE_DEBOUNCE_MS = 500`)**: se reinicia con cada pulsación de tecla y permanece pausado si existe un `ExternalConflict` activo. Al invocarse `guardar_nota(path, content)` captura `{ reqEpoch, reqVersion }`.
  - **Guarda de respuestas obsoletas**:
    - Si `reqEpoch !== state.sessionEpoch` (el usuario ya cambió de nota), la respuesta se descarta por completo.
    - En `previsualizar_md`: solo actualiza `previewHtml` si `reqVersion >= state.previewVersion`.
    - En `guardar_nota`: siempre actualiza `backlinks` y `broken_links` si el `reqEpoch` coincide, pero **jamás** sobrescribe `draftContent` ni la posición del cursor del `<textarea>`; únicamente transiciona el indicador a `saved` si `reqVersion === state.editVersion` (si el usuario tecleó algo nuevo mientras volaba la petición, el estado permanece `dirty` y el nuevo temporizador de 500 ms persiste la versión más reciente).
- **Rationale**: Garantiza `SC-001` (`< 200 ms` de vista previa sin escrituras por pausas `< 450 ms`), `SC-002` (`< 700 ms` totales de guardado y `0` caracteres perdidos/sobrescritos en ráfagas continuas) y `FR-007`.
- **Alternatives considered**:
  - Usar un único debounce de 500 ms para vista previa y guardado: descartado porque degrada la fluidez de la Vista Dividida e incumple `FR-005` y `SC-001`.
  - Bloquear la entrada del `<textarea>` mientras `guardar_nota` está en curso: descartado porque rompe la ergonomía de escritura continua (`US2` escenario 3).

## 3. Contrato HTML Consumido de `003-markdown-and-links` y Navegación a `#seccion`

- **Decision**: Alinear `MarkdownPreview` (`src/components/editor/`) al 100 % con el contrato real implementado en `origin/003-markdown-and-links:specs/003-markdown-and-links/contracts/html-output.md`:
  - **Enlaces internos válidos**: `<a href="#" class="wikilink" data-target="projects/alpha.md" data-section="inicio">alias</a>` (`data-section` es opcional).
  - **Enlaces internos rotos**: `<a href="#" class="wikilink wikilink-broken" data-target="nota-inexistente" data-broken="true">nota-inexistente</a>`.
  - **Delegación de clics**: Un único manejador `onClick` en el contenedor HTML busca `target.closest("a")`. Si existe un `<a>`, invoca siempre `event.preventDefault()` (bloqueando también enlaces externos `http://`, `https://`, `mailto:` para impedir que el WebView de Tauri reemplace la app).
    - Si tiene clase `wikilink`: si `data-broken === "true"` o clase `wikilink-broken`, emite `onBrokenLinkClick(dataTarget, linkText)`; en caso contrario emite `onNavigate(dataTarget, dataSection)`.
    - Si es un enlace estándar externo: no navega dentro del WebView y emite opcionalmente `onExternalLinkClick(href)`.
  - **Salto a `#seccion` sin atributos `id`**: Como `003` no genera atributos `id` en `<h1>`–`<h6>`, una función pura `findHeadingElement(container, section)` compara el texto normalizado (trim, minúsculas, espacios colapsados y equivalencia básica de guiones/tildes) de los encabezados `h1, h2, h3, h4, h5, h6` en orden de documento y ejecuta `scrollIntoView({ behavior: "smooth", block: "start" })` sobre la primera coincidencia.
  - **Elementos Markdown estilizados**: `<code class="language-...">`, `<input disabled type="checkbox">` (y `:checked`), y tablas con `style="text-align: left|center|right"`.
- **Rationale**: Evita cualquier desajuste de integración cuando las ramas `003` y `005` se fusionen en `main`.
- **Alternatives considered**:
  - Inventar atributos propios (`data-wikilink-target`) o buscar `document.getElementById(section)`: descartado tras verificar la implementación real de `003`.

## 4. Ciclo de Vida de `ExternalChangeEvent` y Flush al Navegar (`FR-008`, `FR-011`)

- **Decision**: Manejar explícitamente las 4 variantes congeladas de `ExternalChangeEvent` (`src/types/contracts.ts`) y el guardado preventivo al cambiar de nota:
  - `Modified` sobre `activePath`: limpia → recarga silenciosa con `leer_nota(activePath)`; sucia → pausa auto-guardado y muestra banner no intrusivo (`Recargar versión externa` / `Conservar mis cambios` con `guardar_nota`).
  - `Renamed` con `old_path === activePath`: actualiza `activePath` a `new_path` y notifica al padre mediante `onActivePathChange(new_path)`; limpia → `leer_nota(new_path)`; sucia → pausa auto-guardado, mantiene borrador sobre `new_path` y muestra banner (`Guardar en nueva ruta` vía `guardar_nota(new_path, draft)` / `Recargar versión externa` vía `leer_nota(new_path)`).
  - `Deleted` sobre `activePath`: limpia → limpia el documento actual y muestra aviso discreto de eliminación externa; sucia → pausa auto-guardado, mantiene el borrador y muestra banner (`Recrear nota` vía `crear_nota(activePath, draft)` — respetando que `guardar_nota` devuelve `NotFound` — / `Descartar y cerrar`).
  - Eventos sobre **otra nota**: jamás interrumpen ni sobrescriben el editor; si hay nota abierta, solicitan `leer_nota(activePath)` en segundo plano únicamente para refrescar `backlinks` y `broken_links`.
  - **Flush en navegación (`FR-008`)**: al intentar cambiar de nota con borrador pendiente (y sin conflicto externo bloqueado), cancela los temporizadores y ejecuta `guardar_nota(outgoingPath, draft)`. Si falla con cualquier `VaultError`, cancela la navegación, permanece en la nota saliente conservando el borrador y muestra el error en la barra de estado con `Reintentar guardado` y `Descartar cambios`.
- **Rationale**: Garantiza `0` pérdidas silenciosas de texto (`SC-005`, Principio IV de `constitution.md`) y compatibilidad exacta con la semántica congelada de `001-core-foundation`.
- **Alternatives considered**:
  - Tratar `Renamed` como `Deleted`: descartado porque rompe la continuidad cuando una nota se renombra desde fuera o desde el sidebar.
  - Navegar aunque falle `guardar_nota`: descartado por riesgo de pérdida irreversible de datos ante `IoError` o `NotFound`.

## 5. Lenguaje Visual Estilo Obsidian con Paleta Cómoda One Dark Pro / Gemini Chat

- **Decision**: Estilizar los componentes con CSS modular puro (`src/components/editor/editor.css` y `src/components/backlinks/backlinks.css`) usando Custom Properties (`--mm-*`) con valores por defecto inspirados en One Dark Pro / Gemini Chat oscuro y la disposición de la captura de referencia de Obsidian:
  - **Paleta base**:
    - Superficie principal del editor: `#1e1f24` (suave, sin negro puro agresivo).
    - Superficie de paneles laterales (`backlinks/`) y barra superior: `#181a1f`.
    - Superficies elevadas (código inline, píldoras, botones activos, cabeceras de tabla): `#262932`.
    - Bordes y divisores sutiles: `#2e3340`.
    - Texto principal: `#dce0e8`; texto secundario/metadatos: `#8b93a6`.
    - Acentos: púrpura suave `#c678dd` (encabezados H2/énfasis), azul suave `#8ab4f8` (wikilinks válidos, foco), verde `#98c379` (estado `guardado`, cursivas/citas sutiles), ámbar `#e5c07b` (cambios pendientes, enlaces rotos, avisos de conflicto), rojo suave `#e06c75` (errores `VaultError`).
  - **Disposición del área de edición (`src/components/editor/`)**:
    - Cabecera superior compacta con *breadcrumbs* de la ruta relativa a la izquierda (`carpeta / subcarpeta / nota`) y selector segmentado de 3 modos (`Edición` | `Dividida` | `Lectura`) a la derecha.
    - Banner de conflicto/aviso no intrusivo directamente bajo la cabecera (colapsado cuando no aplica).
    - Cuerpo principal ergonómico: `<textarea>` monoespaciado limpio con soporte de tecla `Tab` (inserta 2 espacios sin perder foco) y buena altura de línea (`1.65`) en Edición/Dividida; visor HTML con ancho de lectura cómodo y tablas limpias en Lectura/Dividida.
    - **Indicador de estado abajo a la derecha**: barra/píldora discreta fija en la esquina inferior derecha del editor (estilo barra de estado de Obsidian) mostrando `Guardado` / `Cambios pendientes` / `Guardando…` / `Error` (con acción de reintento), junto a métricas ligeras opcionales (palabras y caracteres).
  - **Disposición del panel de relaciones (`src/components/backlinks/`)**:
    - Panel lateral derecho oscuro con dos secciones plegables/claras con contador insignia (`Backlinks entrantes` y `Enlaces rotos`), filas compactas con hover suave y estados vacíos claros.
  - **Frontera de alcance respecto al árbol de archivos**: El árbol de archivos dividido (carpetas arriba / lista de notas abajo de la carpeta seleccionada, presente en la izquierda de la captura de referencia) corresponde a `src/components/sidebar/` en la feature `006-tauri-ipc-shell`. En `005` no se crea ni modifica `sidebar/`; se dejan documentados los tokens `--mm-*` en `contracts/component-contracts.md` para que `006` herede exactamente el mismo tema visual.
- **Rationale**: Cumple la estética cómoda solicitada por el usuario manteniendo 0 dependencias CSS adicionales (sin Tailwind/MUI) y 100 % de aislamiento de carpetas (`FR-001`, `SC-006`).
- **Alternatives considered**:
  - Introducir Tailwind CSS o una librería de componentes: descartado porque exige tocar `package.json` y `vite.config.ts` fuera de las dos carpetas exclusivas.
