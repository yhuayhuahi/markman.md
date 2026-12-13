# Feature Specification: Vistas de Edición/Lectura, Auto-Guardado y Panel de Enlaces (005-ui-editor-views)

**Feature Branch**: `005-ui-editor-views`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Nombre de la feature: 005-ui-editor-views. Carpetas exclusivas: `src/components/editor/` y `src/components/backlinks/`. Objetivo: Construir la experiencia principal de lectura y escritura de notas con 3 modos de vista, auto-guardado fluido estilo Obsidian y panel de relaciones de la nota actual, consumiendo inicialmente los mocks de `src/services/ipc.ts`."

## Clarifications

### Session 2026-12-13

- Q: ¿Cómo debe reaccionar el editor si llega un evento `vault-changed` de tipo `Renamed` (`{ kind: "Renamed", old_path, new_path }`) cuya `old_path` coincide con la nota abierta actualmente? → A: Opción A — Actualizar automáticamente la ruta activa a `new_path` (notificando al contenedor padre): si no hay cambios locales recargar desde `new_path`; si hay cambios locales sin guardar, pausar el auto-guardado, conservar el borrador apuntando a `new_path` y mostrar un aviso no intrusivo para guardar en `new_path` o recargar desde `new_path` (sin cambios a contratos congelados).
- Q: Si la nota abierta se elimina externamente (`Deleted`) mientras hay cambios locales sin guardar y el usuario elige conservar su texto, ¿qué comando IPC debe usar el editor para recuperarla? → A: Opción A — Ofrecer **Recrear nota** (invocando `crear_nota(path, content)` en la misma ruta, respetando que `guardar_nota` devuelve `NotFound` si el archivo no existe) o **Descartar y cerrar**.
- Q: ¿Adoptamos literalmente el contrato HTML de `origin/003-markdown-and-links` (`class="wikilink"`, `class="wikilink-broken"`, `data-target`, `data-section`, `data-broken="true"`, y salto a `#seccion` comparando el texto de encabezados sin depender de `id`) dentro de `005-ui-editor-views`? → A: Opción A — Adoptar el contrato exacto de `003` (`a.wikilink`, `a.wikilink-broken`, `data-target`, `data-section`, `data-broken="true"`, `preventDefault()` en todos los `<a>`, estilos para `<code class="language-...">`, `<input disabled type="checkbox">` y tablas alineadas, y scroll a `#seccion` comparando el texto normalizado de `<h1>`–`<h6>`).
- Q: Si hay cambios locales sin guardar y el usuario intenta navegar a otra nota pero el guardado inmediato de la nota saliente (`guardar_nota`) falla con un `VaultError`, ¿cómo debe comportarse el editor? → A: Opción A — Cancelar la navegación pendiente, permanecer en la nota actual conservando el borrador y mostrar el `VaultError` en el indicador de estado con opción de **Reintentar guardado** (o descartar explícitamente).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Redacción y Lectura Fluida en Tres Modos de Vista (Priority: P1)

Como usuario trabajando en una nota abierta, necesito alternar libremente entre Modo Edición (escritura directa en texto plano Markdown con buena ergonomía), Modo Lectura (visualización limpia del HTML seguro con formato claro para encabezados, tablas, listas de tareas y bloques de código) y Modo Vista Dividida (edición y vista HTML lado a lado), sin perder mi contenido ni mi contexto al cambiar de vista.

**Why this priority**: Constituye el espacio central de interacción del producto para leer y escribir notas, respetando además la regla constitucional que separa claramente el lienzo de edición Markdown puro de la vista HTML sanitizada (sin editor WYSIWYG en línea).

**Independent Test**: Puede verificarse de manera independiente montando el área de edición sobre los datos simulados de `src/services/ipc.ts`, cargando una nota con tablas y bloques de código, y alternando entre los tres modos mientras se edita texto para comprobar que el contenido permanece sincronizado y legible en cada vista.

**Acceptance Scenarios**:

1. **Given** una nota abierta en el área principal, **When** el usuario selecciona Modo Edición, Modo Lectura o Modo Vista Dividida desde el selector de vistas, **Then** la interfaz muestra respectivamente solo el editor de texto Markdown puro, solo el visor HTML con estilos tipográficos limpios para tablas y bloques de código, o ambos paneles lado a lado.
2. **Given** el usuario editando texto en Modo Edición, **When** cambia inmediatamente a Modo Lectura o Modo Vista Dividida antes de que transcurra el guardado automático, **Then** el texto recién escrito se conserva íntegramente y la vista HTML refleja la versión actual en edición sin regresar a una versión anterior.
3. **Given** la aplicación sin ninguna nota seleccionada actualmente, **When** se visualiza el área del editor y del panel de relaciones, **Then** ambos presentan un estado vacío claro y orientador sin controles rotos ni errores.

---

### User Story 2 - Previsualización en Vivo y Auto-Guardado de Doble Velocidad (Priority: P2)

Como autor concentrado en escribir, necesito que en Vista Dividida la previsualización HTML se refresque casi al instante (~100–150 ms tras pausar el tecleo) sin escribir en disco en cada micropausa, y que mis cambios se guarden automáticamente tras una pausa breve (~500 ms) mostrando un indicador visual discreto del estado (`guardando` / `guardado`), para no preocuparme nunca por guardar manualmente.

**Why this priority**: Garantiza una experiencia de escritura ágil y sin fricción donde la vista previa acompaña al autor en tiempo real mientras las escrituras persistentes y reindexaciones se agrupan eficientemente.

**Independent Test**: Puede probarse de forma autónoma escribiendo secuencias continuas en Vista Dividida sobre el servicio simulado, midiendo que `previsualizar_md` solo se invoque tras ~100–150 ms de inactividad de teclado sin llamar a `guardar_nota`, y que `guardar_nota` se invoque una única vez tras ~500 ms de pausa actualizando el indicador de estado y los metadatos de enlaces de la nota.

**Acceptance Scenarios**:

1. **Given** una nota abierta en Modo Vista Dividida, **When** el usuario escribe de forma continua y hace una micropausa de ~100–150 ms (inferior a 500 ms), **Then** el editor solicita `previsualizar_md` y actualiza el panel HTML en vivo sin invocar todavía `guardar_nota`.
2. **Given** cambios sin guardar en el editor (en Modo Edición o Vista Dividida), **When** transcurren ~500 ms desde la última pulsación de tecla, **Then** el indicador discreto pasa a `guardando`, se invoca `guardar_nota` y, al confirmarse la respuesta, el indicador muestra `guardado` y se refrescan los backlinks y enlaces rotos asociados a la nota.
3. **Given** una ráfaga continua de escritura durante varios segundos sin pausas mayores a 100 ms, **When** el usuario continúa tecleando, **Then** los temporizadores previos se reinician evitando ráfagas innecesarias de llamadas intermedias y el texto del cursor del usuario jamás es sobrescrito ni pierde el foco cuando regresan respuestas asíncronas.

---

### User Story 3 - Panel de Relaciones y Navegación Interna por Wikilinks (Priority: P3)

Como usuario explorando conexiones entre mis ideas, necesito visualizar en el panel de relaciones de la nota activa tanto las notas que enlazan hacia ella (backlinks entrantes) como los enlaces rotos detectados en su contenido, y poder hacer clic sobre cualquier backlink o sobre un `[[wikilink]]` dentro de la vista HTML para abrir directamente la nota correspondiente.

**Why this priority**: Materializa en la interfaz el valor del grafo de conocimiento, permitiendo descubrir contexto relacionado y detectar referencias rotas mientras se lee o edita cada nota.

**Independent Test**: Puede verificarse de manera independiente cargando desde `src/services/ipc.ts` una nota simulada que contenga backlinks entrantes, enlaces válidos y enlaces rotos en su HTML, comprobando la renderización de ambas secciones del panel `backlinks/` y que los clics disparen la navegación hacia la ruta relativa destino sin recargar toda la aplicación.

**Acceptance Scenarios**:

1. **Given** una nota abierta cuyo `NoteDocument` incluye backlinks entrantes y enlaces rotos, **When** se muestra el panel de relaciones (`backlinks/`), **Then** el usuario visualiza claramente diferenciadas la lista clicable de backlinks entrantes y la lista informativa de enlaces rotos detectados (o un mensaje limpio de lista vacía cuando alguna no tenga elementos).
2. **Given** el usuario leyendo una nota con `[[wikilinks]]` válidos en el visor HTML o viendo entradas en la lista de backlinks, **When** hace clic sobre un backlink o sobre un `[[wikilink]]` válido, **Then** el componente solicita abrir y cargar la nota destino correspondiente (y desplaza la vista a la sección `#seccion` si el enlace la especifica y existe en el documento).
3. **Given** un `[[wikilink]]` marcado visualmente como enlace roto dentro del visor HTML, **When** el usuario lo visualiza o hace clic sobre él, **Then** se distingue claramente de los enlaces válidos y el clic informa de manera controlada o emite la acción definida para destino inexistente sin romper la sesión ni producir errores no controlados.

---

### User Story 4 - Gestión No Intrusiva de Cambios Externos sobre la Nota Activa (Priority: P4)

Como usuario cuya bóveda puede recibir ediciones simultáneas de herramientas externas (como agentes de IA o comandos de terminal), necesito que cuando llegue una notificación `vault-changed` para la nota abierta esta se recargue sola si yo no tenía cambios sin guardar, o me presente un aviso discreto para elegir entre recargar la versión externa o conservar mi texto actual si estaba editando.

**Why this priority**: Evita tanto mostrar información desactualizada cuando un proceso externo edita una nota limpia como destruir el trabajo no guardado del usuario cuando ambos coinciden editando la misma nota.

**Independent Test**: Puede probarse de forma independiente disparando eventos simulados `vault-changed` a través de `src/services/ipc.ts` sobre la ruta de la nota abierta en estado limpio y en estado con ediciones pendientes, verificando respectivamente la recarga automática inmediata y el flujo de decisión del aviso no intrusivo.

**Acceptance Scenarios**:

1. **Given** una nota abierta sin modificaciones locales pendientes de guardar, **When** se recibe un evento `vault-changed` de modificación para la ruta de esa misma nota, **Then** la vista recarga automáticamente la nota mediante `leer_nota`, actualizando su texto Markdown, su HTML y su panel de enlaces sin interrumpir al usuario con diálogos bloqueantes.
2. **Given** una nota abierta con cambios locales aún no guardados (o en conflicto activo de edición), **When** se recibe un evento `vault-changed` afectando la ruta de esa nota, **Then** el auto-guardado automático se pausa sobre ese conflicto para no pisar silenciosamente el cambio externo y aparece un aviso no intrusivo que permite al usuario elegir explícitamente **Recargar versión externa** (descartando el borrador local) o **Conservar mis cambios** (guardando la versión local y cerrando el aviso).

### Edge Cases

- **Cambio de nota activa con borrador pendiente**: Si existen cambios locales pendientes en la nota actual y el usuario solicita navegar a otra nota (mediante clic en un wikilink, un backlink o cambio de nota activa desde el contenedor padre), el componente cancela el temporizador pendiente y ejecuta de inmediato el guardado de la nota saliente antes de cargar la nueva nota, impidiendo pérdida de cambios o escritura cruzada en la ruta equivocada. Si dicho guardado inmediato falla con un `VaultError`, la navegación pendiente se cancela permaneciendo en la nota actual con el borrador intacto y el error visible con opción de reintentar o descartar explícitamente.
- **Respuestas asíncronas desfasadas**: Si una respuesta de `previsualizar_md` o `guardar_nota` correspondiente a una versión anterior del texto llega después de que el usuario siguió escribiendo (o después de haber cambiado a otra nota), el componente descarta el resultado obsoleto para no revertir la vista previa ni marcar como `guardado` un contenido que sigue teniendo teclas nuevas sin persistir.
- **Ahorro de llamadas en Modo Edición exclusivo**: Mientras el usuario permanece en Modo Edición (con el visor HTML oculto), las pulsaciones de teclado no disparan llamadas de ~100–150 ms a `previsualizar_md`, manteniendo únicamente el temporizador de ~500 ms de `guardar_nota`; al conmutar a Modo Lectura o Vista Dividida se asegura la vista HTML actualizada.
- **Eliminación externa de la nota actualmente abierta**: Si `vault-changed` reporta la eliminación de la nota abierta: cuando no había cambios locales pendientes, la vista limpia el documento abierto e informa discretamente que la nota fue eliminada externamente; cuando sí había cambios locales sin guardar, pausa el auto-guardado y mantiene el texto visible en el editor con un aviso no intrusivo que ofrece **Recrear nota** (invocando `crear_nota(path, content)`, ya que `guardar_nota` devuelve `NotFound` para archivos inexistentes) o **Descartar y cerrar** sin perder el texto inesperadamente.
- **Renombrado externo de la nota actualmente abierta (`Renamed`)**: Si `vault-changed` llega con `{ kind: "Renamed", old_path, new_path }` donde `old_path` es la nota abierta, el editor actualiza su ruta activa a `new_path` y notifica al contenedor padre; si no había cambios locales recarga con `leer_nota(new_path)`, y si había cambios locales sin guardar pausa el auto-guardado, mantiene el borrador apuntando a `new_path` y muestra un aviso no intrusivo para guardar en `new_path` o recargar la versión externa.
- **Eventos `vault-changed` de otras notas**: Si `vault-changed` afecta a una nota distinta de la actualmente abierta, el editor no interrumpe la escritura ni recarga el texto del usuario, pero refresca de forma silenciosa las relaciones (backlinks/enlaces rotos) si la nota abierta pudiera verse afectada en sus vínculos.
- **Enlaces externos estándar dentro del visor HTML**: Al hacer clic en un enlace externo (`http://`, `https://`, `mailto:`) dentro del HTML renderizado, la vista intercepta la navegación predeterminada para impedir que el contenedor de escritorio reemplace la interfaz de la aplicación por una página externa.
- **Errores controlados (`VaultError`) durante guardado o lectura**: Si `guardar_nota` o `leer_nota` devuelve cualquier variante de `VaultError`, el indicador de estado muestra el error de manera legible y no bloqueante permitiendo reintentar sin borrar el contenido escrito en el editor.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Todo el código de componentes de esta feature DEBE residir exclusivamente dentro de `src/components/editor/` y `src/components/backlinks/`, comunicándose con el backend únicamente a través de `src/services/ipc.ts` y los tipos de `src/types/contracts.ts` (funcionando inicialmente sobre sus mocks sin acceso directo a archivos ni lógica de negocio duplicada).
- **FR-002**: El componente de edición (`src/components/editor/`) DEBE ofrecer un selector explícito entre tres modos de vista: **Modo Edición** (solo texto Markdown plano), **Modo Lectura** (solo HTML sanitizado renderizado) y **Modo Vista Dividida** (editor Markdown y vista HTML lado a lado), presentado mediante un control único flotante en la esquina superior derecha del área de contenido (debajo de la barra superior de pestañas) que cicla en orden (`Edición → Dividida → Lectura`) mostrando claramente el modo activo, quedando prohibido implementar edición WYSIWYG o *Live Preview* híbrido sobre el mismo lienzo.
- **FR-003**: Al alternar entre los tres modos de vista sobre una misma nota abierta, el componente DEBE preservar intacto el contenido Markdown actual en memoria (incluyendo ediciones aún no persistidas) y garantizar que la vista HTML muestre la representación actualizada de dicho contenido.
- **FR-004**: El visor de lectura/previsualización HTML DEBE aplicar estilos tipográficos limpios y legibles para encabezados, párrafos, listas, listas de tareas (`<input disabled type="checkbox">`), citas, tablas (respetando `style="text-align: left|center|right"`), bloques de código (`<code class="language-...">`) y diferenciación visual clara entre `[[wikilinks]]` válidos (`a.wikilink`) y enlaces rotos (`a.wikilink.wikilink-broken` / `data-broken="true"`), renderizando exclusivamente el HTML sanitizado recibido desde el servicio de comunicación.
- **FR-005**: Cuando la vista previa HTML esté visible (Modo Vista Dividida) y el usuario edite texto, el editor DEBE aplicar un retardo (*debounce*) rápido de entre 100 ms y 150 ms tras la última tecla antes de invocar `previsualizar_md`, evitando llamadas redundantes cuando el visor HTML no esté activo.
- **FR-006**: Cuando el usuario modifique el contenido de la nota abierta, el editor DEBE aplicar un retardo (*debounce*) de ~500 ms tras la última pausa de escritura antes de invocar `guardar_nota`, cancelando y reiniciando el temporizador si el usuario vuelve a teclear dentro de esa ventana.
- **FR-007**: El editor DEBE mostrar un indicador visual discreto y continuo del estado de persistencia de la nota actual (`cambios pendientes`, `guardando`, `guardado` y estado de `error` con opción de reintento si `guardar_nota` retorna `VaultError`), asegurando mediante control de versión/secuencia que respuestas antiguas nunca sobrescriban texto nuevo del usuario ni reporten `guardado` prematuramente.
- **FR-008**: Antes de cambiar de nota abierta mientras existan cambios locales pendientes de guardar (y sin conflicto externo bloqueado), el editor DEBE forzar el guardado inmediato de la nota saliente sobre su ruta original antes de cargar la nota entrante; si `guardar_nota` retorna un `VaultError`, DEBE cancelar la navegación pendiente, permanecer en la nota actual conservando el borrador y mostrar el error con opción de **Reintentar guardado** (o descartar explícitamente).
- **FR-009**: El panel de enlaces (`src/components/backlinks/`) DEBE mostrar para la nota activa: (a) la colección clicable de backlinks entrantes recibidos en `NoteDocument` y (b) la colección diferenciada de enlaces rotos detectados en la nota actual, actualizándose automáticamente tras cargar una nota, completar un `guardar_nota` o recibir cambios relevantes de la bóveda.
- **FR-010**: Tanto los clics sobre entradas de backlinks en `src/components/backlinks/` como los clics delegados sobre elementos `<a>` en el visor HTML de `src/components/editor/` DEBEN interceptarse siempre con `preventDefault()` (incluidos enlaces externos): los enlaces `a.wikilink` válidos (sin `data-broken="true"`) leen `data-target` y opcionalmente `data-section` para disparar la navegación interna a dicha ruta (y, al cargarse la vista HTML, desplazar al primer encabezado `<h1>`–`<h6>` cuyo texto normalizado coincida con `data-section`, dado que el renderizador no emite atributos `id` en encabezados), mientras que los enlaces rotos (`data-broken="true"` / `a.wikilink-broken`) emiten la acción controlada de enlace roto sin intentar cargar una ruta inexistente.
- **FR-011**: Los componentes DEBEN suscribirse al evento `vault-changed` mediante `src/services/ipc.ts` (cancelando limpiamente la suscripción al desmontarse) y, cuando el cambio externo afecte a la nota actualmente abierta:
  - Ante `Modified` sin cambios locales pendientes: recargar automáticamente la nota con `leer_nota`.
  - Ante `Modified` con cambios locales sin guardar: pausar el auto-guardado sobre ese conflicto y presentar un aviso no intrusivo con las opciones explícitas de **recargar la versión externa** o **conservar/guardar los cambios locales**.
  - Ante `Renamed` (`old_path` coincide con la nota activa): actualizar automáticamente la ruta activa a `new_path` y notificar al contenedor padre; recargar con `leer_nota(new_path)` si está limpia o, si hay cambios locales sin guardar, pausar el auto-guardado conservando el borrador sobre `new_path` y mostrar un aviso no intrusivo para guardar en `new_path` o recargar desde `new_path`.
  - Ante `Deleted` sobre la nota activa: si no hay cambios locales pendientes, limpiar el editor e informar discretamente de la eliminación; si existen cambios locales sin guardar, pausar el auto-guardado y presentar un aviso no intrusivo con las opciones **Recrear nota** (usando `crear_nota(path, content)`) o **Descartar y cerrar**.
- **FR-012**: Los componentes de `editor/` y `backlinks/` DEBEN exponer interfaces de propiedades y eventos desacopladas (ruta de nota seleccionada, pestañas abiertas `openTabs` almacenando únicamente rutas sin caché HTML en RAM con *flush* `FR-008` al cambiar o cerrar la pestaña activa, controles opcionales para expandir/contraer paneles laterales en cabeceras superiores alineadas de `38px`, notificación al solicitar abrir otra ruta o estado de nota) y barras de desplazamiento oscuras minimalistas consistentes con el tema, para integrarse posteriormente con la barra lateral/árbol de archivos sin editar archivos fuera de sus dos carpetas exclusivas.

### Key Entities *(include if feature involves data)*

- **Modo de Vista del Editor**: Estado de presentación seleccionado por el usuario para la nota activa (`Edición`, `Lectura` o `Vista Dividida`) que determina qué paneles se muestran y si el canal rápido de previsualización en vivo debe activarse.
- **Sesión de Edición de Nota Activa**: Representa el estado local de trabajo sobre el `NoteDocument` cargado; distingue la ruta activa, el último contenido confirmado como guardado, el borrador Markdown actual en pantalla, el HTML de vista previa vigente, la versión de edición en vuelo y la presencia o ausencia de cambios locales sin guardar (*dirty state*).
- **Estado de Persistencia / Conflicto Externo**: Indicador visible y no intrusivo que comunica si la nota está sincronizada (`guardado`), pendiente de persistir, `guardando`, con error recuperable (`VaultError`) o esperando decisión del usuario ante una modificación/eliminación externa concurrente (`ExternalChangeEvent`).
- **Vista de Relaciones de Nota (`Backlinks` y `Enlaces Rotos`)**: Proyección visual derivada de la nota activa que agrupa las rutas de notas que la referencian (navegables con un clic) y los destinos salientes no resueltos detectados en su texto.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En Modo Vista Dividida, al detener la escritura la vista previa HTML se actualiza visualmente en menos de 200 milisegundos tras la última tecla, sin disparar escrituras a almacenamiento mientras el usuario realiza pausas breves inferiores a 450 milisegundos.
- **SC-002**: Tras una pausa de escritura de ~500 milisegundos, los cambios se guardan automáticamente y el indicador visual confirma el estado `guardado` en menos de 700 milisegundos totales en condiciones normales (o sobre el servicio simulado), registrando 0 caracteres perdidos o sobrescritos durante ráfagas rápidas de escritura continua.
- **SC-003**: El usuario puede conmutar entre los 3 modos de vista (Edición, Lectura y Vista Dividida) en menos de 50 milisegundos conservando el 100 % del texto escrito aún no guardado.
- **SC-004**: El 100 % de los backlinks listados en el panel de relaciones y el 100 % de los enlaces internos válidos dentro de la vista de lectura disparan la navegación hacia la nota destino correcta con un solo clic, diferenciando visualmente el 100 % de los enlaces rotos.
- **SC-005**: Ante notificaciones de cambio externo sobre la nota activa, el 100 % de los casos sin edición local pendiente se recargan automáticamente sin intervención del usuario, y el 100 % de los casos con cambios locales sin guardar preservan el borrador del usuario presentando el aviso no intrusivo de elección (0 pérdidas silenciosas de texto en edición).
- **SC-006**: La totalidad de los componentes de edición, vista previa y relaciones operan de principio a fin consumiendo únicamente el contrato de comunicación simulado, con 0 modificaciones fuera de sus dos carpetas exclusivas asignadas.

## Assumptions

- El modo de vista inicial predeterminado al abrir por primera vez una nota es **Modo Vista Dividida** (o el último modo elegido por el usuario durante la sesión activa), permitiendo apreciar de inmediato tanto la edición Markdown como el renderizado seguro.
- Cuando el usuario hace clic sobre un `[[wikilink]]` marcado como **enlace roto** dentro de la vista de lectura (o en el panel de enlaces rotos), el componente emite un evento informativo/acción delegada hacia el contenedor (por ejemplo, permitiendo mostrar un aviso discreto de que la nota destino no existe o delegar la opción de crearla cuando se integre el contenedor principal) sin intentar cargar a ciegas una ruta inválida ni bloquear la vista actual.
- Para proporcionar buena ergonomía en el Modo Edición de texto plano Markdown sin incurrir en un motor WYSIWYG prohibido por la constitución, el editor emplea tipografía monoespaciada o limpia de alta legibilidad, manejo cómodo de tabulación/sangría y preservación estable del desplazamiento y cursor.
- Cuando el usuario elige **Conservar mis cambios** ante un aviso de cambio externo concurrente, el editor procede a guardar explícitamente el borrador local mediante `guardar_nota` para consolidar la versión elegida por el usuario como nueva verdad en almacenamiento y limpia el aviso de conflicto.
