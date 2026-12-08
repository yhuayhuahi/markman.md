# Feature Specification: Fundación del Núcleo y Contratos Congelados (001-core-foundation)

**Feature Branch**: `001-core-foundation`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Nombre de la feature: 001-core-foundation. Objetivo: Establecer el esqueleto compilable del proyecto (Cargo Workspace + Tauri + Frontend liviano) y congelar los contratos compartidos (`domain.rs`, traits de módulos, errores, tipos TypeScript y mocks de IPC) para habilitar el desarrollo paralelo de 5 desarrolladores sin conflictos de archivos."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Congelación de Contratos Compartidos del Dominio (Priority: P1)

Como integrante del equipo de 5 desarrolladores, necesito disponer desde el inicio de un contrato único y congelado con todas las estructuras de datos transferibles, el catálogo de errores controlados y las fronteras formales de cada módulo independiente, para diseñar y probar mi componente asignado con entradas y salidas inequívocas sin bloquearme por el avance de otros integrantes.

**Why this priority**: Es el requisito habilitador más crítico del trabajo paralelo bajo SDD; sin un contrato de dominio estable y acordado, los desarrollos simultáneos de almacenamiento, enlaces, renderizado, grafo, búsqueda e interfaz generarían incompatibilidades estructurales al integrarse.

**Independent Test**: Puede verificarse de forma autónoma ejecutando pruebas unitarias de contrato sobre el módulo de dominio que comprueben la construcción, serialización e integridad de cada entidad (`NoteDocument`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`), cada variante de `VaultError` y las firmas públicas de las cinco fronteras de módulo (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`).

**Acceptance Scenarios**:

1. **Given** las entidades del contrato de dominio definidas, **When** se serializan y deserializan instancias completas de `NoteDocument`, `VaultNode`, `SearchHit`, `ExternalChangeEvent` y las seis variantes de `VaultError`, **Then** todos los atributos, jerarquías y códigos de error se preservan de forma determinista y sin pérdida de datos.
2. **Given** las cinco fronteras formales de módulo (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`), **When** se validan sus firmas de entrada y salida, **Then** todas emplean únicamente tipos pertenecientes al contrato compartido del dominio y expresan sus condiciones de fallo mediante `VaultError`.

---

### User Story 2 - Desarrollo Paralelo de Interfaz con Contratos Espejo y Mocks Funcionales (Priority: P2)

Como responsable de la experiencia de usuario en el frontend, necesito contar con definiciones de tipos espejo idénticas a las del núcleo y con un servicio de comunicación equipado con respuestas simuladas realistas para los 8 comandos del producto y el evento de cambios externos, con el fin de construir y validar flujos completos de interfaz sin esperar la implementación real del backend.

**Why this priority**: Permite que el desarrollo visual y de interacción avance al 100 % en paralelo con los módulos del núcleo desde el primer día, validando navegación de árbol, lectura, edición, previsualización, búsqueda, backlinks y estados de error controlado.

**Independent Test**: Puede probarse de forma independiente ejercitando el servicio de comunicación del cliente en modo simulado a través de los 8 comandos (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`) y la suscripción a `vault-changed`, verificando respuestas coherentes en sesión y errores tipados ante violaciones de reglas.

**Acceptance Scenarios**:

1. **Given** el cliente operando sobre el servicio simulado inicial, **When** se invoca `abrir_boveda` y posteriormente `leer_nota` y `buscar_notas`, **Then** el consumidor recibe un árbol `VaultNode` realista con carpetas y notas `.md`, un `NoteDocument` con Markdown, HTML previsualizado, backlinks y enlaces rotos, y una colección de `SearchHit` ordenada por puntaje con fragmentos de contexto.
2. **Given** una bóveda simulada abierta en sesión, **When** se invocan `crear_nota`, `guardar_nota`, `renombrar_nota`, `eliminar_nota` y `previsualizar_md`, **Then** las mutaciones simuladas se reflejan de forma consistente en consultas posteriores dentro de la misma sesión y se retornan errores controlados (`AlreadyExists`, `NotFound`, `InvalidName`, `PathTraversal`) cuando los argumentos son inválidos.
3. **Given** un consumidor suscrito al evento `vault-changed`, **When** se dispara un cambio externo simulado sobre la bóveda, **Then** el oyente recibe un `ExternalChangeEvent` válido con el tipo de cambio y la ruta afectada, dejando de recibir notificaciones una vez cancelada la suscripción.

---

### User Story 3 - Esqueleto Integral Verificable y Aislado sin Colisiones (Priority: P3)

Como equipo de 5 desarrolladores trabajando en paralelo, necesitamos que el repositorio contenga el esqueleto completo y verificable de todas las capas y directorios de módulos vacíos respetando las reglas de aislamiento *Zero-Collision*, para que cada integrante trabaje exclusivamente en su módulo sin conflictos de fusión ni acoplamientos accidentales.

**Why this priority**: Asegura que la topología física del proyecto, la frontera delgada de comunicación de escritorio y el aislamiento entre módulos sean validados antes de iniciar cualquier implementación de lógica de negocio.

**Independent Test**: Puede probarse de manera independiente sobre una copia limpia del repositorio comprobando que todas las unidades del proyecto construyen sin errores, que los cinco módulos del dominio carecen de referencias cruzadas entre sí y que ningún archivo introduce lógica de negocio real fuera del alcance fundacional.

**Acceptance Scenarios**:

1. **Given** el repositorio recién clonado, **When** un desarrollador ejecuta la validación de integridad de todos los paquetes del núcleo, adaptador de escritorio e interfaz, **Then** el proyecto completo valida y construye limpiamente sin errores.
2. **Given** los esqueletos de `storage/`, `renderer/`, `parser/`, `graph/`, `search/` y el coordinador `service.rs`, **When** se inspeccionan sus dependencias internas, **Then** ninguno de los cinco submódulos importa a otro submódulo hermano ni al adaptador de escritorio, y únicamente `service.rs` coordina dichos módulos.
3. **Given** los puntos de entrada del adaptador de escritorio antes de conectar lógica real de dominio, **When** se invoca cualquiera de los comandos expuestos, **Then** la llamada responde de forma controlada mediante tipos del contrato o `VaultError` serializable sin provocar cierres abruptos.

### Edge Cases

- **Operación sin bóveda abierta**: Cuando se invoca `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota` o `buscar_notas` antes de haber abierto una bóveda con `abrir_boveda`, el servicio simulado y el contrato rechazan la solicitud devolviendo `VaultError` con variante `VaultNotOpen`.
- **Intento de escape de ruta (*Path Traversal*)**: Cuando cualquier comando recibe una ruta con segmentos de escape (`../`, rutas absolutas externas o prefijos fuera de la raíz de la bóveda), la operación falla de forma controlada con la variante `PathTraversal`.
- **Nombres de nota inválidos o colisiones**: Cuando `crear_nota` o `renombrar_nota` recibe un nombre vacío, sin extensión `.md` o con caracteres no permitidos en nombres de ruta, devuelve `InvalidName`; si la ruta destino ya existe en la bóveda simulada, devuelve `AlreadyExists`.
- **Recursos inexistentes y búsquedas sin coincidencias**: Cuando `leer_nota`, `guardar_nota` (sobre nota no creada si el contrato exige existencia previa o ruta inexistente en eliminación/renombrado), `eliminar_nota` o `renombrar_nota` referencia una nota ausente, devuelve `NotFound`; cuando `buscar_notas` recibe una consulta vacía o sin coincidencias, devuelve una lista vacía de `SearchHit` sin error.
- **Previsualización de contenido vacío**: Cuando `previsualizar_md` recibe una cadena vacía, devuelve contenido HTML vacío de manera determinista sin requerir una bóveda abierta.
- **Ciclo de vida de suscripción a `vault-changed`**: Si múltiples componentes se suscriben simultáneamente a `vault-changed` y uno cancela su suscripción, los demás continúan recibiendo eventos mientras el suscriptor dado de baja no vuelve a ser invocado.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El repositorio DEBE establecer un esqueleto funcional dividido en tres unidades desacopladas: librería pura de dominio (`crates/vault_core`), adaptador delgado de escritorio (`src-tauri`) e interfaz web liviana (`src/`), compatible con entornos de escritorio Linux y Windows.
- **FR-002**: La librería de dominio (`crates/vault_core`) NO DEBE depender del entorno de escritorio ni de paquetes de interfaz gráfica, preservando separación estricta entre dominio y presentación.
- **FR-003**: El contrato de dominio (`crates/vault_core/src/domain.rs`) DEBE definir la entidad serializable `NoteDocument` con los atributos: ruta relativa de la nota, título, contenido Markdown crudo, representación HTML renderizada, colección de backlinks y colección de enlaces rotos.
- **FR-004**: El contrato de dominio DEBE definir la entidad recursiva serializable `VaultNode` para representar el árbol de carpetas y archivos `.md` de una bóveda abierta (incluyendo nombre visible, ruta relativa, distinción carpeta/nota y nodos hijos).
- **FR-005**: El contrato de dominio DEBE definir la entidad serializable `SearchHit` con ruta relativa de la nota, título, fragmento de contexto coincidente y puntaje numérico de relevancia.
- **FR-006**: El contrato de dominio DEBE definir la entidad serializable `ExternalChangeEvent` con la clasificación del tipo de cambio externo detectado y la ruta relativa afectada dentro de la bóveda.
- **FR-007**: El contrato de dominio DEBE definir el error tipado y serializable `VaultError` contemplando explícitamente las variantes `NotFound`, `AlreadyExists`, `PathTraversal`, `InvalidName`, `VaultNotOpen` e `IoError`.
- **FR-008**: El contrato de dominio DEBE declarar las cinco fronteras formales de módulo independiente (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph` y `SearchIndex`) expresando sus entradas, salidas y errores exclusivamente mediante tipos de `domain.rs`.
- **FR-009**: El núcleo DEBE proveer el esqueleto compilable de los módulos `storage/`, `renderer/`, `parser/`, `graph/`, `search/` y del coordinador `service.rs` (`VaultService`), cumpliendo la regla *Zero-Collision* donde ningún submódulo hermano importa a otro y solo `service.rs` puede coordinarlos.
- **FR-010**: El adaptador de escritorio (`src-tauri`) DEBE declarar el esqueleto de despacho para los 8 comandos y el canal de eventos `vault-changed` manteniendo como máximo 15 líneas efectivas por comando, cero lógica de negocio y retorno controlado mediante `VaultError` sin cierres abruptos (`panic`).
- **FR-011**: El archivo de contratos del cliente (`src/types/contracts.ts`) DEBE mantener correspondencia estructural exacta 1:1 con todos los DTOs (`NoteDocument`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`) y todas las variantes de `VaultError` definidas en `domain.rs`.
- **FR-012**: El servicio de comunicación del cliente (`src/services/ipc.ts`) DEBE definir y exportar las firmas tipadas de los 8 comandos (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`) junto con el mecanismo de suscripción y desuscripción al evento `vault-changed`.
- **FR-013**: El servicio `src/services/ipc.ts` DEBE operar inicialmente con un conjunto de datos mock realistas en memoria (que incluya jerarquía de carpetas, notas Markdown interconectadas con `[[wikilinks]]`, backlinks válidos, al menos un enlace roto, respuestas de búsqueda con contexto y simulación de las variantes de `VaultError`), permitiendo desarrollar y probar la interfaz sin backend real.
- **FR-014**: Esta feature TIENE PROHIBIDO implementar lógica real de negocio en cualquiera de los módulos (incluyendo lectura/escritura real de notas del usuario en disco, observador real de archivos del sistema operativo, análisis real definitivo de `[[wikilinks]]`, motor real definitivo de renderizado/sanitización, grafo definitivo o índice de búsqueda real).

### Key Entities *(include if feature involves data)*

- **`NoteDocument`**: Representa una nota Markdown completa entregada para edición y visualización; contiene su ruta relativa dentro de la bóveda, título derivado o visible, texto fuente Markdown, HTML renderizado listo para vista previa, referencias entrantes desde otras notas (backlinks) y referencias salientes sin destino válido (enlaces rotos).
- **`VaultNode`**: Representa un nodo dentro de la estructura jerárquica de la bóveda abierta; puede ser un directorio contenedor (con colección ordenada de nodos hijos) o un archivo de nota `.md`, identificado siempre por su nombre y ruta relativa a la raíz de la bóveda.
- **`SearchHit`**: Representa un resultado individual ante una consulta de búsqueda sobre la bóveda; asocia la ruta relativa y el título de la nota encontrada con un fragmento breve de texto donde ocurre el hallazgo y un valor numérico de relevancia para ordenamiento.
- **`ExternalChangeEvent`**: Representa un aviso asíncrono originado cuando un archivo `.md` o carpeta de la bóveda sufre un cambio fuera de la aplicación (creación, modificación, eliminación o renombrado), indicando el tipo de evento y la ruta relativa afectada.
- **`VaultError`**: Representa el catálogo cerrado de errores de dominio controlados y comprensibles por la interfaz (`NotFound`, `AlreadyExists`, `PathTraversal`, `InvalidName`, `VaultNotOpen`, `IoError`), permitiendo reaccionar de forma predecible ante fallos sin exponer errores internos no estructurados.
- **Fronteras de Módulo (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`)**: Contratos de comportamiento que delimitan las responsabilidades respectivas de persistencia local, conversión a HTML seguro, extracción/resolución de enlaces entre notas, mantenimiento de relaciones del grafo y consulta de texto.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Los 5 integrantes del equipo pueden trabajar simultáneamente sobre sus áreas asignadas (almacenamiento, renderizado, análisis de enlaces, grafo/búsqueda e interfaz) con 0 conflictos de edición sobre archivos de implementación compartidos una vez establecida esta fundación.
- **SC-002**: El 100 % de las 8 operaciones principales de gestión de bóveda y la notificación de cambios externos pueden ejecutarse desde la capa de interfaz en modo simulado, entregando respuestas coherentes o errores controlados en menos de 1 segundo sin requerir acceso al sistema de archivos real.
- **SC-003**: El 100 % de las 4 entidades de transferencia de datos y el 100 % de las 6 categorías de error controlado mantienen equivalencia estructural exacta 1:1 entre el contrato del núcleo y el contrato del cliente, verificada mediante comprobaciones automatizadas.
- **SC-004**: La verificación integral del esqueleto del proyecto desde un entorno limpio finaliza con 0 errores de construcción, 0 referencias cruzadas entre los 5 módulos hermanos del dominio y 0 dependencias del entorno de escritorio dentro del núcleo de dominio.
- **SC-005**: Un recorrido simulado completo (abrir bóveda, explorar árbol jerárquico, consultar nota con referencias entrantes y enlaces rotos, previsualizar texto, crear, guardar, renombrar, buscar, eliminar una nota y recibir un aviso de cambio externo) finaliza con éxito en el primer intento sin intervención manual sobre datos internos.

## Assumptions

- Durante esta fase fundacional (`001-core-foundation`), el modo simulado en `src/services/ipc.ts` actúa como proveedor predeterminado para el desarrollo paralelo de la interfaz, manteniendo una arquitectura preparada para conmutar limpiamente hacia las invocaciones reales del adaptador de escritorio cuando los módulos del núcleo sean implementados en features posteriores.
- Las mutaciones realizadas contra los mocks de `src/services/ipc.ts` (`crear_nota`, `guardar_nota`, `renombrar_nota`, `eliminar_nota`) persisten únicamente en la memoria de la sesión activa de la aplicación y se restablecen al estado inicial realista al recargar la sesión o reabrir una bóveda simulada.
- Los esqueletos vacíos de `storage/`, `renderer/`, `parser/`, `graph/`, `search/` y `service.rs` proporcionan estructuras o implementaciones marcador mínimas (*stubs* sin lógica real de negocio) que retornan valores neutros o errores controlados `VaultError` con el único propósito de garantizar compilación limpia y verificación de tipos de extremo a extremo.
- Para el evento `ExternalChangeEvent`, los tipos de cambio contemplados cubren el ciclo estándar de archivos en una bóveda (`Created`, `Modified`, `Deleted`, `Renamed` o equivalentes semánticos espejo entre núcleo y cliente), preservando la ruta relativa afectada dentro de la bóveda.
- La interfaz web inicial incluida en `src/` dentro de esta feature es únicamente un punto de entrada mínimo compilable (esqueleto base) que valida la conexión con `contracts.ts` e `ipc.ts`; el diseño visual completo de paneles, editor y visor pertenece a sus features específicas posteriores.
