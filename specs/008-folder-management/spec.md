# Feature Specification: Gestión de carpetas (008-folder-management)

**Feature Branch**: `008-folder-management`

**Created**: 2026-12-15

**Status**: Draft

**Input**: Pendiente del equipo: «añadir la función de eliminar/crear/renombrar carpeta, sin cambiar mucho la UI».

## Alcance respecto a las specs vigentes

Extiende las specs 002 (storage), 004 (índices), 006 (explorador y puente IPC) y 007 (integración). Hasta ahora una carpeta solo existía al crear una nota dentro de ella y no se podía renombrar, mover ni borrar. **No requiere enmendar la constitución 2.0.0**: ningún principio prohíbe las carpetas ni fija el número de comandos IPC (solo el límite de 15 líneas por comando). Sí exige: spec → plan → tareas, y que el cambio de contrato (`domain.rs`, interfaz de `ipc.ts`) sea un cambio atómico previo a los consumidores.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Crear carpetas (Priority: P1)

Como **usuario que organiza su bóveda**, quiero crear carpetas (también anidadas, como `proyectos/2026`) desde el explorador, para tener dónde guardar notas antes de escribirlas.

**Why this priority**: Es la base de las otras dos acciones y el hueco más visible: hoy no se puede crear una carpeta vacía.

**Independent Test**: Sobre una bóveda temporal, crear `a/b` y comprobar que existe en disco, que aparece en el árbol aunque esté vacía y que repetir la operación falla con `AlreadyExists`.

**Acceptance Scenarios**:

1. **Given** una bóveda abierta, **When** el usuario crea la carpeta `ideas` en la raíz, **Then** aparece en el árbol y puede seleccionarla para crear notas dentro.
2. **Given** la carpeta `ideas` seleccionada, **When** crea `sub`, **Then** se crea `ideas/sub`.
3. **Given** que `ideas` ya existe, **When** intenta crearla otra vez, **Then** ve el error `AlreadyExists` y el árbol no cambia.

---

### User Story 2 - Renombrar o mover carpetas (Priority: P2)

Como **usuario que reorganiza sus notas**, quiero renombrar o mover una carpeta con todo su contenido, para reordenar la bóveda sin tocar nota por nota.

**Why this priority**: Evita el trabajo manual más costoso de reorganizar y mantiene vivos los índices.

**Independent Test**: Renombrar una carpeta con notas, comprobar la ruta en disco, que los backlinks y la búsqueda apuntan a las rutas nuevas y que las pestañas abiertas siguen la nueva ruta.

**Acceptance Scenarios**:

1. **Given** `proyectos` con dos notas, **When** se renombra a `trabajo`, **Then** las notas pasan a `trabajo/…`, la búsqueda las devuelve con la ruta nueva y no queda nada bajo `proyectos`.
2. **Given** una nota abierta dentro de la carpeta, **When** se renombra la carpeta, **Then** la pestaña sigue abierta con la ruta nueva y sin perder el borrador.
3. **Given** que el destino ya existe, **When** se renombra, **Then** falla con `AlreadyExists` sin mover nada.
4. **Given** una carpeta, **When** se intenta moverla dentro de sí misma, **Then** falla con `InvalidName`.

---

### User Story 3 - Eliminar carpetas con confirmación (Priority: P3)

Como **usuario que limpia su bóveda**, quiero eliminar una carpeta con sus notas, con confirmación previa que me diga qué se perderá, para no borrar nada por accidente.

**Why this priority**: Es la acción destructiva; se entrega al final y con las mayores salvaguardas.

**Independent Test**: Eliminar una carpeta con notas y subcarpetas: desaparece del disco, del árbol, de la búsqueda y del grafo, y se cierran sus pestañas. Una carpeta con archivos que no son notas se rechaza sin borrar nada.

**Acceptance Scenarios**:

1. **Given** una carpeta con 3 notas, **When** el usuario pulsa eliminar, **Then** la confirmación nombra la carpeta y avisa de que se eliminarán sus notas; al cancelar no pasa nada.
2. **Given** la confirmación aceptada, **When** se elimina, **Then** las notas dejan de aparecer en árbol, búsqueda y backlinks (los enlaces hacia ellas pasan a rotos) y sus pestañas se cierran.
3. **Given** una carpeta que contiene imágenes u otros archivos que no son notas, **When** se intenta eliminar, **Then** se rechaza con `IoError` y no se borra nada.

### Edge Cases

- **Raíz y carpetas ocultas**: no se puede crear, renombrar ni eliminar la raíz, `.markman/`, `.git/` ni ninguna carpeta cuyo nombre empiece por `.` (`InvalidName`).
- **Nombres**: mismas reglas que las notas (caracteres prohibidos, nombres reservados de Windows, terminar en punto o espacio) y además **no pueden terminar en `.md`**, para no confundirse con una nota.
- **Rutas**: `..`, rutas absolutas y enlaces simbólicos que escapan de la bóveda fallan con `PathTraversal`.
- **Solo mayúsculas**: renombrar `Ideas` a `ideas` funciona también en sistemas sin distinción de mayúsculas.
- **Enlaces simbólicos dentro de una carpeta a eliminar**: se tratan como archivos ajenos y bloquean la eliminación.
- **Cambios externos**: las operaciones propias no generan eventos `vault-changed`; las externas siguen reportándose nota por nota y con eventos de carpeta.
- **Sin bóveda abierta**: `VaultNotOpen`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `VaultStorage` DEBE ofrecer `create_folder`, `rename_folder` y `delete_folder`, con la escritura de la instantánea del observador bajo el mismo candado que las notas para no producir eco.
- **FR-002**: `create_folder` DEBE crear también los padres que falten y fallar con `AlreadyExists` si la ruta existe.
- **FR-003**: `rename_folder` DEBE validar origen existente (`NotFound`), destino libre (`AlreadyExists`) y destino fuera del origen (`InvalidName`), y mover todo el contenido.
- **FR-004**: `delete_folder` DEBE rechazar con `IoError`, sin borrar nada, toda carpeta que contenga algo distinto de notas `.md` visibles y subcarpetas.
- **FR-005**: `VaultService` DEBE exponer las tres operaciones y mantener coherentes `graph/`, `search/` y la lista de rutas (renombrar reindexa las notas movidas; eliminar las purga). Cada una devuelve el árbol `VaultNode` resultante.
- **FR-006**: `src-tauri` DEBE exponer los comandos `crear_carpeta`, `renombrar_carpeta` y `eliminar_carpeta` (≤ 15 líneas, sin lógica, errores `VaultError`).
- **FR-007**: `src/services/ipc.ts` DEBE implementar los tres comandos en el cliente real y en el mock (que debe soportar carpetas vacías).
- **FR-008**: El explorador DEBE ofrecer crear una carpeta dentro de la seleccionada y renombrar o eliminar cada carpeta (no la raíz), con confirmación previa al eliminar y errores visibles junto a la acción.
- **FR-009**: Antes de mover o eliminar una carpeta, la app DEBE guardar el borrador de la nota abierta; al terminar, las pestañas de notas movidas DEBEN seguir la ruta nueva y las de notas eliminadas DEBEN cerrarse.
- **FR-010**: La puerta de paridad de la constitución DEBE actualizarse de 12 a 15 comandos.

### Key Entities

- **Carpeta de bóveda**: nodo `VaultNode` con `is_dir = true`; puede estar vacía.

## Success Criteria *(mandatory)*

- **SC-001**: El 100 % de las operaciones propias de carpeta dejan árbol, búsqueda y grafo idénticos a reconstruirlos desde disco.
- **SC-002**: 0 archivos fuera de la bóveda leídos o modificados en las pruebas de `PathTraversal` y enlaces simbólicos.
- **SC-003**: 0 bytes borrados cuando la carpeta contiene archivos que no son notas.
- **SC-004**: 0 eventos `vault-changed` por operaciones propias de carpeta.
- **SC-005**: Pasan `cargo test --workspace`, `clippy -D warnings`, `npm run typecheck`, `npm run build` y las pruebas de frontend.

## Assumptions

- Eliminar una carpeta borra definitivamente (como las notas); no hay papelera.
- Las operaciones sobre carpetas con cientos de notas pueden releer esas notas para reindexarlas.
- Un cambio externo hecho justo antes de la operación puede reportarse junto con ella (la instantánea solo se actualiza para la carpeta tocada).
