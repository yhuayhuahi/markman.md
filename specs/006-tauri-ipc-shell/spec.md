# Feature Specification: Puente Delgado IPC, Explorador de Bóveda y Búsqueda Global (006-tauri-ipc-shell)

**Feature Branch**: `006-tauri-ipc-shell`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Nombre de la feature: 006-tauri-ipc-shell. Carpetas exclusivas: `src-tauri/src/`, `src/components/sidebar/` y `src/services/ipc.ts`. Objetivo: Construir la capa delgada de comandos/eventos IPC en Tauri, el explorador de archivos de la bóveda y la barra de búsqueda global en el frontend."

## Clarifications

### Session 2026-12-15

- Q: ¿Qué debe hacer la acción "exportar" en la Command Palette (`Ctrl+P`), dado que el contrato IPC congelado de 12 comandos no incluye un comando de exportación en el backend? → A: Exportar la nota activa desde el frontend como archivo `.html` autocontenido (usando el HTML sanitizado de `previsualizar_md`) o imprimir/PDF vía `window.print()`.
- Q: Cuando la vista paralela de 2 notas (Split View) está activa en el área central, ¿cómo deben enrutarse los clics de navegación, las vistas especiales (Ajustes/Grafo) y el panel derecho (Backlinks/Outline)? → A: El área central mantiene un panel activo (enfocado al hacer clic); toda navegación abre la nota en ese panel activo, el panel derecho refleja la nota del panel activo, y Ajustes/Grafo ocupan temporalmente el área central completa preservando las rutas abiertas al cerrarse.
- Q: ¿Dónde debe ubicarse el mini calendario de notas diarias en el shell de 3 paneles y qué contenido inicial debe tener una nota diaria recién creada al hacer clic en un día sin nota? → A: En el panel derecho del shell (`src/App.tsx`), ubicado debajo de la sección de backlinks/enlaces rotos (sin modificar `src/components/backlinks/`); al hacer clic en un día sin nota, crea `<daily_notes_folder>/YYYY-MM-DD.md` con `# YYYY-MM-DD\n\n` y la abre inmediatamente.
- Q: En el explorador dividido y el soporte de plantillas (`templates_folder`), ¿qué notas debe listar el panel inferior al seleccionar la raíz y cómo debe comportarse cuando `templates_folder` no existe o está vacío? → A: Al seleccionar la raíz (o cualquier carpeta) se listan solo sus archivos `.md` directos; si `templates_folder` no existe o está vacío se omite el selector (o solo ofrece "Nota en blanco") sin error, y si hay plantillas se reemplaza `{{date}}` (`YYYY-MM-DD`) y `{{title}}` (nombre sin `.md`).
- Q: ¿Qué límites de ancho mínimo/máximo y qué momento de guardado en `.markman/config.json` debe aplicar el redimensionamiento de los 3 paneles en `App.tsx`? → A: Paneles laterales acotados entre `15%` y `40%` (panel central mínimo `25%`), persistiendo `layout_widths` al soltar el divisor (`pointerup`) y `collapsed_panels` inmediatamente al contraer/expandir.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Selección de Bóveda, Árbol Navegable Reactivo y Gestión de Notas (Priority: P1)

Como **usuario que organiza sus notas**, quiero elegir una carpeta, navegar su árbol y crear, renombrar o eliminar notas con confirmación y errores claros, para administrar mi bóveda sin salir de la app.

**Why this priority**: Es la puerta de entrada principal a la aplicación; sin abrir una carpeta de bóveda ni navegar o administrar su árbol de notas, el usuario no puede iniciar su flujo de lectura y escritura.

**Independent Test**: Puede verificarse de manera independiente montando `src/components/sidebar/` contra `src/services/ipc.ts` en modo simulado y en modo real, comprobando apertura de carpeta, despliegue jerárquico de `VaultNode`, selección de nota activa, creación, renombrado, eliminación con confirmación, visualización amigable de errores `VaultError` y refresco automático del árbol al recibir `vault-changed`.

**Acceptance Scenarios**:

1. **Given** la aplicación recién iniciada sin bóveda abierta (o con una bóveda previa activa), **When** el usuario acciona abrir bóveda y confirma una carpeta en el selector nativo del sistema, **Then** se invoca `abrir_boveda` y la barra lateral despliega el árbol navegable de carpetas y archivos `.md` correspondiente.
2. **Given** una bóveda abierta en el explorador lateral, **When** el usuario crea una nota nueva, renombra una existente o confirma la eliminación de una nota en el diálogo de confirmación, **Then** la acción invoca el comando respectivo (`crear_nota`, `renombrar_nota`, `eliminar_nota`), actualiza el árbol lateral y notifica la selección o deselección correspondiente al contenedor principal; si el usuario cancela la confirmación de borrado, la nota permanece intacta.
3. **Given** una bóveda abierta en el explorador lateral, **When** una operación de creación o renombrado falla con un `VaultError` (como `AlreadyExists` o `InvalidName`) o llega un evento `vault-changed` externo que agrega, renombra o borra archivos, **Then** los errores se muestran de forma clara y recuperable junto a la acción, y los cambios externos refrescan automáticamente el árbol preservando el estado de expansión de carpetas existentes.

---

### User Story 2 - Puente Delgado de Escritorio y Cliente de Comunicación Conmutable (Priority: P2)

Como **desarrollador que integra la interfaz con el núcleo**, quiero un puente Tauri delgado y un cliente IPC conmutable entre mock y real, para probar la UI aislada y conectarla sin tocar los componentes.

**Why this priority**: Materializa la frontera arquitectónica constitucional entre interfaz y núcleo, permitiendo probar los componentes visuales de forma aislada con mocks durante el desarrollo paralelo y conectarlos al motor nativo mediante un único interruptor.

**Independent Test**: Puede verificarse de forma autónoma ejecutando la misma batería de llamadas sobre `src/services/ipc.ts` (los 12 comandos más la suscripción `vault-changed`) primero con el interruptor en modo simulado y luego contra el adaptador nativo real, auditando que cada comando del adaptador no supere 15 líneas efectivas, carezca de lógica de dominio, maneje concurrencia sin bloqueos y propague todas las variantes de `VaultError`.

**Acceptance Scenarios**:

1. **Given** el adaptador de escritorio inicializado con una instancia compartida y segura para concurrencia de `VaultService`, **When** el cliente invoca en modo real cualquiera de los 12 comandos (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`), **Then** el comando delega directamente en `VaultService` en 15 líneas efectivas o menos y devuelve el DTO serializado o el `VaultError` correspondiente sin provocar cierres abruptos (`panic`).
2. **Given** una bóveda abierta cuyo observador en el núcleo detecta un cambio externo y produce un `ExternalChangeEvent`, **When** el adaptador de escritorio recibe dicha notificación desde `vault_core`, **Then** la retransmite inmediatamente como evento `vault-changed` hacia todos los suscriptores activos en `src/services/ipc.ts`.
3. **Given** los componentes de interfaz consumiendo exclusivamente `src/services/ipc.ts`, **When** se conmuta la configuración entre modo simulado y modo real de escritorio, **Then** todas las firmas, tipos de retorno, errores `VaultError` y suscripciones a `vault-changed` mantienen comportamiento contractual idéntico sin requerir cambios en `sidebar/`, `editor/` ni `backlinks/`.

---

### User Story 3 - Barra de Búsqueda Global Instantánea con Contexto (Priority: P3)

Como **usuario con muchas notas**, quiero buscar desde la barra lateral y abrir un resultado con un clic, para llegar a una nota sin recordar en qué carpeta está.

**Why this priority**: Acelera drásticamente el acceso a cualquier nota sin obligar al usuario a recordar en qué subcarpeta la archivó ni desplegar manualmente múltiples niveles del árbol.

**Independent Test**: Puede probarse de manera independiente introduciendo consultas en la barra de búsqueda global dentro de `src/components/sidebar/` contra `src/services/ipc.ts`, comprobando el retardo ligero antes de llamar a `buscar_notas`, la presentación ordenada de `SearchHit` (título, ruta y fragmento), el estado vacío cuando no hay coincidencias y la apertura de la nota al seleccionar un resultado.

**Acceptance Scenarios**:

1. **Given** una bóveda abierta y el usuario escribiendo un término en la barra de búsqueda global, **When** hace una pausa ligera al teclear, **Then** el componente invoca `buscar_notas` y despliega la lista ordenada de `SearchHit` mostrando claramente para cada coincidencia su título, su ruta relativa y su fragmento de contexto.
2. **Given** una lista visible de resultados de búsqueda, **When** el usuario hace clic sobre un `SearchHit` (o selecciona con teclado el resultado activo), **Then** la barra lateral notifica la apertura de esa ruta relativa para cargarla inmediatamente en el área principal.
3. **Given** una consulta activa en la barra de búsqueda global, **When** la búsqueda no arroja coincidencias o cuando el usuario limpia el campo de búsqueda, **Then** la interfaz muestra respectivamente un aviso claro de "sin resultados" o restablece la vista limpia del explorador sin dejar resultados obsoletos.

---

### User Story 4 - Layout Tipo Obsidian, Explorador Dividido, Plantillas, Calendario y Navegación Rápida (`Ctrl+O` / `Ctrl+P`) (Priority: P2)

Como **usuario productivo en `markman.md` v2.0**, quiero un layout de 3 paneles redimensionables y contraíbles (persistido en `.markman/config.json`), un explorador dividido (carpetas arriba / archivos de la carpeta seleccionada abajo), vista paralela de 2 notas distintas, plantillas (`templates/`), calendario de notas diarias, Quick Switcher (`Ctrl+O`) y Command Palette (`Ctrl+P`).

**Why this priority**: Eleva la ergonomía diaria del shell al estándar de Obsidian sin introducir un sistema de plugins ni complejidad innecesaria.

**Independent Test**: Puede verificarse montando el shell (`App.tsx` + `Sidebar.tsx`) contra `src/services/ipc.ts` en modo simulado, arrastrando divisores y contrayendo paneles (validando persistencia vía `guardar_config`), seleccionando carpetas en el panel dividido, creando una nota desde plantilla con reemplazo de `{{date}}` y `{{title}}`, abriendo/creando una nota diaria en el calendario e invocando `Ctrl+O` y `Ctrl+P`.

**Acceptance Scenarios**:

1. **Given** la ventana principal abierta con distribución inicial `25% | 50% | 25%`, **When** el usuario arrastra los divisores entre paneles o contrae/expande cualquiera de los laterales (`|c|content|c|` → `|content|`), **Then** el layout actualiza las proporciones en memoria sin escrituras a disco durante el arrastre y persiste `layout_widths` al soltar el divisor (`pointerup`) y `collapsed_panels` inmediatamente al contraer/expandir en `.markman/config.json` mediante `guardar_config`.
2. **Given** una bóveda abierta en el explorador lateral, **When** el usuario hace clic en una carpeta en la partición superior, **Then** la partición inferior actualiza inmediatamente la lista de notas `.md` de esa carpeta; al crear una nota, puede elegir una plantilla de `templates/` que reemplaza `{{date}}` y `{{title}}`.
3. **Given** una bóveda abierta, **When** el usuario pulsa `Ctrl+O` (Quick Switcher), `Ctrl+P` (Command Palette) o hace clic en un día del mini calendario integrado, **Then** puede saltar a cualquier nota por búsqueda difusa, ejecutar comandos clave (crear nota, nota diaria, abrir ajustes, abrir grafo, cambiar tema, exportar la nota activa como `.html` autocontenido vía `previsualizar_md` o imprimir/PDF vía `window.print()`) o abrir/crear `<daily_notes_folder>/YYYY-MM-DD.md` en un solo clic.

### Edge Cases

- **Cancelación del selector nativo de carpeta**: Si el usuario abre el diálogo del sistema para seleccionar una bóveda y presiona cancelar sin elegir ninguna carpeta, no se invoca `abrir_boveda` con una ruta vacía ni se muestra error: si ya había una bóveda abierta, esta continúa activa sin interrupción; si no la había, permanece el estado inicial de bienvenida.
- **Modo simulado frente a diálogo nativo de carpeta**: Cuando la interfaz corre con el interruptor en modo simulado (o fuera del contenedor nativo de escritorio durante el desarrollo paralelo de UI), la acción de seleccionar carpeta en la barra lateral resuelve limpiamente contra una ruta de bóveda simulada a través de `src/services/ipc.ts` para que el flujo completo de apertura sea ejercitable sin entorno nativo.
- **Concurrencia de llamadas IPC y eventos asíncronos**: Cuando coinciden llamadas simultáneas desde la interfaz (por ejemplo, guardado automático desde el editor, búsqueda global desde la barra lateral y emisión asíncrona de `vault-changed` por un cambio externo), el acceso sincronizado a `VaultService` en `src-tauri/src/` evita condiciones de carrera e interbloqueos (*deadlocks*), liberando el acceso compartido antes o fuera de reenvíos bloqueantes.
- **Eliminación o renombrado de la nota actualmente seleccionada**: Si el usuario renombra desde el árbol la nota que está abierta en ese instante, la barra lateral informa la nueva ruta relativa activa; si el usuario confirma eliminar la nota actualmente abierta, informa su cierre/deselección para que ningún panel quede apuntando a una ruta huérfana.
- **Respuestas fuera de orden en búsqueda global**: Si el usuario teclea rápidamente y una respuesta de `buscar_notas` correspondiente a un prefijo anterior llega después de una consulta más reciente (o después de haber vaciado el campo), la respuesta antigua se descarta y nunca pisa los resultados vigentes.
- **Creación de notas con o sin sufijo `.md` escrito por el usuario**: Si al crear o renombrar una nota desde la interfaz el usuario escribe un nombre limpio sin añadir `.md` (por ejemplo `ideas`), la acción normaliza o completa `.md` de forma amigable antes de enviarlo (o si contiene caracteres prohibidos/ruta ocupada, presenta el mensaje legible del `VaultError` devuelto por el contrato sin perder el foco de corrección).
- **Cambio de bóveda activa**: Al abrir una segunda bóveda distinta durante la misma sesión, el árbol lateral reemplaza por completo la jerarquía anterior, limpia cualquier búsqueda previa activa y el puente en `src-tauri/src/` asegura que solo se retransmitan eventos `vault-changed` pertenecientes a la nueva bóveda abierta.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Todo el código de esta feature DEBE residir exclusivamente dentro de `src-tauri/src/`, `src/components/sidebar/`, `src/services/ipc.ts` (y sus pruebas en `src/services/ipc.test.ts`), `src/App.tsx` y `src/app.css`, sin modificar archivos pertenecientes a `crates/vault_core/` (salvo consumir su API pública existente), ni a `src/components/editor/`, `src/components/backlinks/` o `src/types/contracts.ts`.
- **FR-002**: El adaptador en `src-tauri/src/` DEBE gestionar una instancia compartida de `VaultService` protegida para acceso concurrente seguro y exponer exactamente los 12 comandos del contrato: `abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas` y `obtener_grafo`.
- **FR-003**: Cumpliendo el Principio I y el Principio IV de la Constitución, cada uno de los 12 comandos en `src-tauri/src/` NO DEBE superar las 15 líneas de código efectivo, TIENE PROHIBIDO incluir lógica de negocio o validaciones de dominio propias de `vault_core`, NO PUEDE ejecutar cierres abruptos (`panic`), y DEBE devolver errores tipados y serializables basados en `VaultError`.
- **FR-004**: El adaptador en `src-tauri/src/` DEBE suscribirse o recibir las notificaciones de cambio externo producidas por `VaultService` y retransmitirlas inmediatamente hacia la interfaz bajo el nombre de evento `vault-changed` con carga útil `ExternalChangeEvent` serializada, garantizando que al cambiar de bóveda no queden retransmisores duplicados o huérfanos de la bóveda previa.
- **FR-005**: El servicio `src/services/ipc.ts` DEBE implementar el transporte real hacia los 12 comandos y el oyente del evento `vault-changed` del adaptador de escritorio, conservando intactos los mocks realistas detrás de un interruptor limpio y explícito que permita alternar entre modo simulado y modo nativo real sin alterar ninguna firma pública consumida por la interfaz.
- **FR-006**: El servicio `src/services/ipc.ts` DEBE normalizar cualquier error recibido desde el transporte real para entregar siempre instancias conformes al contrato `VaultError` definido en `src/types/contracts.ts`.
- **FR-007**: El explorador en `src/components/sidebar/` DEBE incluir una acción para abrir o cambiar de bóveda invocando el selector nativo de carpetas del entorno de escritorio (con respaldo limpio en modo simulado), llamando a `abrir_boveda` únicamente cuando el usuario confirme una carpeta válida.
- **FR-008**: El explorador en `src/components/sidebar/` DEBE renderizar de manera recursiva y navegable el árbol `VaultNode` (permitiendo expandir/contraer carpetas, resaltar la nota activa y abrir una nota al seleccionarla) y DEBE refrescar automáticamente dicho árbol cuando ocurran operaciones locales de estructura o cuando se reciba un evento `vault-changed`.
- **FR-009**: El explorador en `src/components/sidebar/` DEBE permitir al usuario crear una nueva nota (en la raíz o dentro de una carpeta seleccionada), renombrar una nota existente y eliminar una nota existente exigiendo confirmación explícita previa antes de ejecutar `eliminar_nota`.
- **FR-010**: Ante cualquier fallo controlado (`VaultError`) retornado durante la apertura de bóveda o las acciones de crear, renombrar o eliminar notas, `src/components/sidebar/` DEBE presentar retroalimentación visual comprensible y no bloqueante al usuario sin corromper el estado del árbol.
- **FR-011**: La barra de búsqueda global (ubicada dentro de `src/components/sidebar/`) DEBE proveer un campo de consulta rápida con retardo ligero (*debounce* ~150–250 ms) que invoque `buscar_notas`, descarte respuestas desfasadas de consultas previas y muestre la lista de `SearchHit` con título, ruta relativa y fragmento de contexto, abriendo la nota correspondiente al seleccionar un resultado.
- **FR-012**: Los componentes de `src/components/sidebar/` DEBEN exponer propiedades y eventos limpios y desacoplados (bóveda abierta, ruta de nota seleccionada, notificación de nota renombrada o eliminada, apertura de pestañas especiales de ajustes/grafo) para su ensamblaje final con `editor/` y `backlinks/` sin generar dependencias directas entre carpetas de componentes hermanos.
- **FR-013**: El shell (`src/App.tsx` y `src/app.css`) DEBE implementar el layout de 3 paneles redimensionables arrastrando con el ratón (distribución inicial `25% | 50% | 25%`, con paneles laterales acotados entre `15%` y `40%` y panel central mínimo de `25%`) y botones para contraer/expandir ambos laterales (`|c|content|c|` → `|content|`), persistiendo `layout_widths` al soltar el divisor (`pointerup`) y `collapsed_panels` inmediatamente al contraer/expandir en `.markman/config.json` mediante `guardar_config`, así como soportar vista paralela de 2 notas distintas en el área central con seguimiento de panel activo (enfocado al hacer clic): toda navegación abre la nota en el panel activo, el panel derecho (Backlinks/Outline) refleja siempre la nota del panel activo, y las vistas especiales (Ajustes o Grafo) ocupan temporalmente el área central completa preservando las rutas abiertas al cerrarse.
- **FR-014**: El explorador en `src/components/sidebar/` DEBE dividirse en dos particiones (árbol puro de carpetas arriba y lista de archivos `.md` directos de la carpeta seleccionada abajo, incluyendo la raíz para sus `.md` directos) y ofrecer soporte de plantillas desde `templates_folder` (por defecto `templates/`) con sustitución de `{{date}}` (`YYYY-MM-DD`) y `{{title}}` (nombre sin `.md`) al crear una nota; si `templates_folder` no existe o no contiene archivos `.md`, la creación de notas omite el selector de plantillas (o ofrece únicamente "Nota en blanco") sin producir errores.
- **FR-015**: El shell y la barra lateral DEBEN proveer Quick Switcher (`Ctrl+O` con búsqueda difusa de notas), Command Palette (`Ctrl+P` con acciones del editor/bóveda, incluyendo exportación en frontend de la nota activa como `.html` autocontenido usando `previsualizar_md` o impresión/PDF vía `window.print()`) y un mini calendario integrado para notas diarias ubicado en el panel derecho del shell (`src/App.tsx`), debajo de la sección de backlinks/enlaces rotos (sin modificar `src/components/backlinks/`), que marque días con nota existente y abra o cree inmediatamente `<daily_notes_folder>/YYYY-MM-DD.md` (con encabezado inicial `# YYYY-MM-DD\n\n` al crearse) con un clic.

### Key Entities *(include if feature involves data)*

- **Estado Compartido del Servicio de Bóveda**: Contenedor seguro para concurrencia en la capa adaptadora de escritorio que custodia la instancia activa de `VaultService` y coordina tanto las solicitudes entrantes de los 12 comandos como el canal saliente de notificaciones `vault-changed`.
- **Modo de Transporte del Cliente IPC (`Simulado` vs. `Nativo`)**: Configuración controlada dentro de `src/services/ipc.ts` que dirige todas las llamadas y suscripciones del frontend hacia el proveedor en memoria con datos mock o hacia el puente real de escritorio manteniendo un contrato idéntico.
- **Estado Visual del Explorador de Bóveda**: Proyección interactiva del árbol `VaultNode` en la barra lateral que conserva qué carpetas están expandidas, cuál ruta relativa está seleccionada actualmente y el estado transitorio de formularios/confirmaciones de creación, renombrado, eliminación o error.
- **Sesión de Búsqueda Global**: Estado reactivo del buscador lateral que asocia el término actual escrito por el usuario, el identificador de la última consulta enviada y la colección vigente de `SearchHit` listos para navegación directa.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de los 12 comandos expuestos en la capa adaptadora cumplen simultáneamente con tener un máximo de 15 líneas efectivas por comando, 0 reglas de lógica de negocio propias del dominio y 0 cierres abruptos ante entradas válidas, inválidas o concurrentes.
- **SC-002**: El usuario puede seleccionar una carpeta de bóveda, visualizar su árbol navegable y abrir cualquier nota o resultado de búsqueda global con un clic en menos de 1 segundo para bóvedas de hasta 1.000 notas.
- **SC-003**: Al escribir en la barra de búsqueda global, los resultados con título, ruta y fragmento de contexto se actualizan en pantalla en menos de 250 milisegundos tras detener la escritura, con 0 resultados obsoletos mostrados tras borrar o modificar rápidamente la consulta.
- **SC-004**: El 100 % de las notificaciones de cambios externos emitidas por el núcleo llegan a los suscriptores del frontend a través del evento `vault-changed` y actualizan automáticamente el árbol lateral en menos de 1 segundo sin intervención manual del usuario.
- **SC-005**: El 100 % de las acciones destructivas de eliminación de notas requieren confirmación explícita previa (0 eliminaciones accidentales de un solo clic sin confirmar), y el 100 % de los errores controlados (`AlreadyExists`, `InvalidName`, `NotFound`, `PathTraversal`, `VaultNotOpen`, `IoError`, `Conflict`) se traducen en mensajes legibles en la interfaz sin bloquear la aplicación.
- **SC-006**: Tanto el explorador lateral, la búsqueda global y el shell funcionan sin cambios de código en ambos modos del interruptor de comunicación (simulado y nativo real), registrando 0 modificaciones fuera de sus rutas exclusivas asignadas (`src-tauri/src/`, `src/components/sidebar/`, `src/services/ipc.ts`, `src/services/ipc.test.ts`, `src/App.tsx` y `src/app.css`).

## Assumptions

- Para preservar el aislamiento sin conflictos de archivos frente a la feature `005-ui-editor-views` (`src/components/editor/` y `src/components/backlinks/`), la barra de búsqueda global vive íntegramente como subcomponente dentro de `src/components/sidebar/` y comunica la selección de una nota mediante el mismo contrato de eventos de navegación de la barra lateral.
- El interruptor entre modo simulado y modo real en `src/services/ipc.ts` detecta de forma segura la disponibilidad del entorno nativo de escritorio (o respeta una bandera explícita de entorno/configuración durante desarrollo y pruebas), evitando fallos cuando un desarrollador ejecuta la interfaz aislada en navegador con mocks.
- El selector nativo de carpetas emplea la capacidad oficial de diálogos del sistema operativo provista por el contenedor de escritorio (y en modo simulado ofrece una selección inmediata de la bóveda mock) sin otorgar acceso directo arbitrario al sistema de archivos desde el código del frontend: toda lectura y escritura sigue pasando exclusivamente por `VaultService` a través de los 12 comandos IPC.
- Cuando el árbol se refresca automáticamente por un evento `vault-changed`, el explorador conserva expandidas las carpetas cuyas rutas relativas continúan existiendo en el nuevo `VaultNode`, evitando que el árbol se colapse bruscamente mientras el usuario trabaja.
