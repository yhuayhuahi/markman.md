# Feature Specification: Fundación del Núcleo y Contratos Congelados (001-core-foundation)

**Feature Branch**: `001-core-foundation`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Nombre de la feature: 001-core-foundation. Objetivo: Establecer el esqueleto compilable del proyecto (Cargo Workspace + Tauri + Frontend liviano) y congelar los contratos compartidos (`domain.rs`, traits de módulos, errores, tipos TypeScript y mocks de IPC) para habilitar el desarrollo paralelo de 5 desarrolladores sin conflictos de archivos."

## Clarifications

### Session 2026-12-09

- Q: ¿Qué deben devolver los comandos de mutación (`crear_nota`, `guardar_nota`, `renombrar_nota` y `eliminar_nota`) al finalizar con éxito? → A: `crear_nota`, `guardar_nota` y `renombrar_nota` devuelven el `NoteDocument` actualizado; `eliminar_nota` devuelve `void`.
- Q: ¿Las variantes de `VaultError` deben incluir un mensaje descriptivo junto al código tipado, o ser códigos puros sin mensaje? → A: Todas las variantes llevan código tipado y mensaje descriptivo (`{ code, message }`).
- Q: ¿Cómo deben representarse las colecciones `backlinks` y `broken_links` dentro de `NoteDocument`? → A: Listas de cadenas (`string[]`): rutas relativas normalizadas para `backlinks` y referencias de destino sin resolver para `broken_links`.

### Session 2026-12-15 (Evolución v2.0)

- Q: ¿Cómo se amplían los contratos congelados para soportar configuración local `.markman/`, temas JSON, propiedades YAML, etiquetas y grafo global? → A: Se amplía `NoteDocument` con `properties` (mapa clave-valor) y `tags` (`string[]`), se añaden los DTOs `VaultConfig`, `ThemeDefinition`, `GraphNode`, `GraphEdge` y `VaultGraphSnapshot`, y se añaden 4 comandos IPC (`leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`), llevando el contrato total a 12 comandos + evento `vault-changed`.
- Q: ¿Qué tipos de nodos y aristas modela `VaultGraphSnapshot`? → A: Nodos de tipo `note` (notas `.md`) y `tag` (etiquetas `#tag` unificadas), conectados por aristas de tipo `wikilink` (nota→nota) y `tag` (nota↔etiqueta); `obtener_grafo` acepta el parámetro opcional `include_tags` para filtrar etiquetas.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Congelación de Contratos Compartidos del Dominio (Priority: P1)

Como implementador de un módulo del núcleo de dominio, necesito disponer desde el inicio de un contrato único y congelado con todas las estructuras de datos transferibles, el catálogo de errores controlados y las fronteras formales de cada módulo independiente, para diseñar y probar cada componente con entradas y salidas inequívocas sin depender del avance de otros módulos.

**Why this priority**: Es el requisito habilitador más crítico del trabajo paralelo bajo SDD; sin un contrato de dominio estable y acordado, los desarrollos simultáneos de almacenamiento, enlaces, renderizado, grafo, búsqueda e interfaz generarían incompatibilidades estructurales al integrarse.

**Independent Test**: Puede verificarse de forma autónoma ejecutando pruebas unitarias de contrato sobre el módulo de dominio que comprueben la construcción, serialización e integridad de cada entidad (`NoteDocument`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`, `VaultConfig`, `ThemeDefinition`, `VaultGraphSnapshot`, `GraphNode`, `GraphEdge`), cada variante de `VaultError` y las firmas públicas de las cinco fronteras de módulo (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`).

**Acceptance Scenarios**:

1. **Given** las entidades del contrato de dominio definidas, **When** se serializan y deserializan instancias completas de `NoteDocument` (incluyendo `properties` y `tags`), `VaultNode`, `SearchHit`, `ExternalChangeEvent`, `VaultConfig`, `ThemeDefinition`, `VaultGraphSnapshot` y las seis variantes de `VaultError`, **Then** todos los atributos, jerarquías y códigos de error se preservan de forma determinista y sin pérdida de datos.
2. **Given** las cinco fronteras formales de módulo (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`), **When** se validan sus firmas de entrada y salida, **Then** todas emplean únicamente tipos pertenecientes al contrato compartido del dominio y expresan sus condiciones de fallo mediante `VaultError`.

---

### User Story 2 - Desarrollo Paralelo de Interfaz con Contratos Espejo y Mocks Funcionales (Priority: P2)

Como consumidor del contrato IPC en la capa de interfaz (`src/`), necesito contar con definiciones de tipos espejo idénticas a las del núcleo y con un servicio de comunicación equipado con respuestas simuladas realistas para los 12 comandos del producto y el evento de cambios externos, con el fin de construir y validar flujos completos de interfaz sin esperar la implementación real del backend.

**Why this priority**: Permite que el desarrollo visual y de interacción avance al 100 % en paralelo con los módulos del núcleo desde el primer día, validando navegación de árbol, lectura, edición, previsualización, búsqueda, backlinks, propiedades, temas/configuración, grafo interactivo y estados de error controlado.

**Independent Test**: Puede probarse de forma independiente ejercitando el servicio de comunicación del cliente en modo simulado a través de los 12 comandos (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) y la suscripción a `vault-changed`, verificando respuestas coherentes en sesión y errores tipados ante violaciones de reglas.

**Acceptance Scenarios**:

1. **Given** el cliente operando sobre el servicio simulado inicial, **When** se invoca `abrir_boveda` y posteriormente `leer_nota`, `buscar_notas`, `leer_config`, `listar_temas` y `obtener_grafo`, **Then** el consumidor recibe un árbol `VaultNode` realista con carpetas y notas `.md`, un `NoteDocument` con Markdown, HTML previsualizado, `properties`, `tags`, backlinks y enlaces rotos, una colección de `SearchHit` ordenada por puntaje, la configuración activa `VaultConfig`, la lista de temas `ThemeDefinition[]` y un `VaultGraphSnapshot` coherente.
2. **Given** una bóveda simulada abierta en sesión, **When** se invocan `crear_nota`, `guardar_nota`, `renombrar_nota`, `eliminar_nota`, `guardar_config` y `previsualizar_md`, **Then** las mutaciones simuladas se reflejan de forma consistente en consultas posteriores dentro de la misma sesión y se retornan errores controlados (`AlreadyExists`, `NotFound`, `InvalidName`, `PathTraversal`) cuando los argumentos son inválidos.
3. **Given** un consumidor suscrito al evento `vault-changed`, **When** se dispara un cambio externo simulado sobre la bóveda (creación, modificación, eliminación o renombrado), **Then** el oyente recibe un `ExternalChangeEvent` válido con el tipo de cambio y la ruta relativa afectada (o el par `old_path`/`new_path` en renombrados), dejando de recibir notificaciones una vez cancelada la suscripción.

---

### User Story 3 - Esqueleto Integral Verificable y Aislado sin Colisiones (Priority: P3)

Como mantenedor e integrador de la arquitectura del repositorio, necesito que el proyecto contenga el esqueleto completo y verificable de todas las capas y directorios de módulos vacíos respetando las reglas de aislamiento *Zero-Collision*, para que cada módulo evolucione de forma aislada dentro de su frontera física sin conflictos de fusión ni acoplamientos accidentales.

**Why this priority**: Asegura que la topología física del proyecto, la frontera delgada de comunicación de escritorio y el aislamiento entre módulos sean validados antes de iniciar cualquier implementación de lógica de negocio.

**Independent Test**: Puede probarse de manera independiente sobre una copia limpia del repositorio comprobando que todas las unidades del proyecto construyen sin errores, que los cinco módulos del dominio carecen de referencias cruzadas entre sí y que ningún archivo introduce lógica de negocio real fuera del alcance fundacional.

**Acceptance Scenarios**:

1. **Given** el repositorio recién clonado, **When** un desarrollador ejecuta la validación de integridad de todos los paquetes del núcleo, adaptador de escritorio e interfaz, **Then** el proyecto completo valida y construye limpiamente sin errores.
2. **Given** los esqueletos de `storage/`, `renderer/`, `parser/`, `graph/`, `search/` y el coordinador `service.rs`, **When** se inspeccionan sus dependencias internas, **Then** ninguno de los cinco submódulos importa a otro submódulo hermano ni al adaptador de escritorio, y únicamente `service.rs` coordina dichos módulos.
3. **Given** los puntos de entrada del adaptador de escritorio antes de conectar lógica real de dominio, **When** se invoca cualquiera de los comandos expuestos, **Then** la llamada responde de forma controlada mediante tipos del contrato o `VaultError` serializable sin provocar cierres abruptos.

### Edge Cases

- **Operación sin bóveda abierta**: Cuando se invoca `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas` u `obtener_grafo` antes de haber abierto una bóveda con `abrir_boveda`, el servicio simulado y el contrato rechazan la solicitud devolviendo `VaultError` con variante `VaultNotOpen`.
- **Intento de escape de ruta (*Path Traversal*)**: Cuando cualquier comando recibe una ruta con segmentos de escape (`../`, rutas absolutas externas o prefijos fuera de la raíz de la bóveda), la operación falla de forma controlada con la variante `PathTraversal`.
- **Nombres de nota inválidos o colisiones**: Cuando `crear_nota` o `renombrar_nota` recibe un nombre vacío, sin extensión `.md` o con caracteres no permitidos en nombres de ruta, devuelve `InvalidName`; si la ruta destino ya existe en la bóveda simulada, devuelve `AlreadyExists`.
- **Recursos inexistentes y búsquedas sin coincidencias**: Cuando `leer_nota`, `guardar_nota`, `eliminar_nota` o `renombrar_nota` referencia una nota que no existe en la bóveda, la operación DEBE devolver siempre `NotFound` (`guardar_nota` nunca crea notas nuevas; la creación corresponde exclusivamente a `crear_nota`). Cuando `buscar_notas` recibe una consulta vacía o sin coincidencias, devuelve una lista vacía de `SearchHit` sin error.
- **Previsualización de contenido vacío**: Cuando `previsualizar_md` recibe una cadena vacía, devuelve contenido HTML vacío de manera determinista sin requerir una bóveda abierta.
- **Ciclo de vida de suscripción a `vault-changed`**: Si múltiples componentes se suscriben simultáneamente a `vault-changed` y uno cancela su suscripción, los demás continúan recibiendo eventos mientras el suscriptor dado de baja no vuelve a ser invocado.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El repositorio DEBE establecer un esqueleto funcional dividido en tres unidades desacopladas: librería pura de dominio (`crates/vault_core`), adaptador delgado de escritorio (`src-tauri`) e interfaz web liviana (`src/`), compatible con entornos de escritorio Linux y Windows.
- **FR-002**: La librería de dominio (`crates/vault_core`) NO DEBE depender del entorno de escritorio ni de paquetes de interfaz gráfica, preservando separación estricta entre dominio y presentación.
- **FR-003**: El contrato de dominio (`crates/vault_core/src/domain.rs`) DEBE definir la entidad serializable `NoteDocument` con los atributos: ruta relativa de la nota, título, contenido Markdown crudo, representación HTML renderizada, mapa de propiedades frontmatter (`properties`), lista de etiquetas normalizadas sin duplicados (`tags`), colección de `backlinks` como lista de cadenas de rutas relativas normalizadas y colección de `broken_links` como lista de cadenas de referencias de destino sin resolver.
- **FR-004**: El contrato de dominio DEBE definir la entidad recursiva serializable `VaultNode` para representar el árbol de carpetas y archivos `.md` de una bóveda abierta (incluyendo nombre visible, ruta relativa, distinción carpeta/nota y nodos hijos).
- **FR-005**: El contrato de dominio DEBE definir la entidad serializable `SearchHit` con ruta relativa de la nota, título, fragmento de contexto coincidente y puntaje numérico de relevancia.
- **FR-006**: El contrato de dominio DEBE definir la entidad serializable `ExternalChangeEvent` modelando explícitamente las variantes `Created`, `Modified` y `Deleted` (cada una con la ruta relativa afectada dentro de la bóveda) y la variante `Renamed` con dos rutas relativas (`old_path` de origen y `new_path` de destino).
- **FR-007**: El contrato de dominio DEBE definir el error tipado y serializable `VaultError` contemplando explícitamente las variantes `NotFound`, `AlreadyExists`, `PathTraversal`, `InvalidName`, `VaultNotOpen` e `IoError`, serializadas uniformemente con código tipado y mensaje descriptivo (`{ code, message }`).
- **FR-007a**: El contrato de dominio DEBE definir las entidades serializables `VaultConfig` (`font_family`, `font_size`, `theme_id`, `layout_widths`, `collapsed_panels`, `daily_notes_folder`, `templates_folder`) y `ThemeDefinition` (`id`, `name`, `mode`, `tokens`: mapa de variables CSS `--mm-*`) para persistencia local en `.markman/`.
- **FR-007b**: El contrato de dominio DEBE definir las entidades serializables `GraphNode` (`id`, `label`, `kind`: `"note" | "tag"`, `degree`), `GraphEdge` (`source`, `target`, `kind`: `"wikilink" | "tag"`) y `VaultGraphSnapshot` (`nodes`, `edges`) para representar el grafo unificado de notas y etiquetas.
- **FR-008**: El contrato de dominio DEBE declarar las cinco fronteras formales de módulo independiente (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph` y `SearchIndex`) expresando sus entradas, salidas y errores exclusivamente mediante tipos de `domain.rs` (incluyendo persistencia `.markman/` en `VaultStorage`, extracción de propiedades/etiquetas en `WikiLinkParser` y snapshot del grafo unificado en `LinkGraph`).
- **FR-009**: El núcleo DEBE proveer el esqueleto compilable de los módulos `storage/`, `renderer/`, `parser/`, `graph/`, `search/` y del coordinador `service.rs` (`VaultService`), cumpliendo la regla *Zero-Collision* donde ningún submódulo hermano importa a otro y solo `service.rs` puede coordinarlos.
- **FR-010**: El adaptador de escritorio (`src-tauri`) DEBE declarar el esqueleto de despacho para los 12 comandos y el canal de eventos `vault-changed` manteniendo como máximo 15 líneas efectivas por comando, cero lógica de negocio y retorno controlado mediante `VaultError` sin cierres abruptos (`panic`).
- **FR-011**: El archivo de contratos del cliente (`src/types/contracts.ts`) DEBE mantener correspondencia estructural exacta 1:1 con todos los DTOs (`NoteDocument`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`, `VaultConfig`, `ThemeDefinition`, `GraphNode`, `GraphEdge`, `VaultGraphSnapshot`) y todas las variantes de `VaultError` definidas en `domain.rs`.
- **FR-012**: El servicio de comunicación del cliente (`src/services/ipc.ts`) DEBE definir y exportar las firmas tipadas de los 12 comandos (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) junto con el mecanismo de suscripción y desuscripción al evento `vault-changed`, fijando que `crear_nota`, `guardar_nota` y `renombrar_nota` devuelven el `NoteDocument` actualizado, `eliminar_nota` devuelve `void` y `guardar_config` devuelve `VaultConfig` confirmado.
- **FR-013**: El servicio `src/services/ipc.ts` DEBE operar con un conjunto de datos mock realistas en memoria (que incluya jerarquía de carpetas, notas Markdown con frontmatter YAML, `#etiquetas`, `[[wikilinks]]`, backlinks válidos, al menos un enlace roto, configuración `VaultConfig` por defecto, temas JSON prediseñados, grafo unificado `VaultGraphSnapshot`, respuestas de búsqueda con contexto y simulación fiel de las variantes de `VaultError`, garantizando que `guardar_nota` siempre devuelva `NotFound` si la nota no existe), permitiendo desarrollar y probar la interfaz sin backend real.
- **FR-014**: Esta feature TIENE PROHIBIDO implementar lógica real de negocio en cualquiera de los módulos (incluyendo lectura/escritura real de notas del usuario en disco, observador real de archivos del sistema operativo, análisis real definitivo de `[[wikilinks]]`, motor real definitivo de renderizado/sanitización, grafo definitivo o índice de búsqueda real).

### Key Entities *(include if feature involves data)*

- **`NoteDocument`**: Representa una nota Markdown completa entregada para edición y visualización; contiene su ruta relativa dentro de la bóveda, título derivado o visible, texto fuente Markdown, HTML renderizado listo para vista previa, mapa de propiedades frontmatter (`properties`), lista de etiquetas normalizadas (`tags`), referencias entrantes desde otras notas (`backlinks`, lista de rutas relativas normalizadas) y referencias salientes sin destino válido (`broken_links`, lista de destinos de wikilink sin resolver).
- **`VaultConfig`**: Representa la configuración local de la bóveda persistida en `.markman/config.json`: tipografía (`font_family`), tamaño de fuente (`font_size`), identificador de tema activo (`theme_id`), anchos de paneles (`layout_widths`), estado de paneles contraídos (`collapsed_panels`), carpeta de notas diarias (`daily_notes_folder`) y carpeta de plantillas (`templates_folder`).
- **`ThemeDefinition`**: Representa un tema visual JSON (prediseñado o cargado desde `.markman/themes/*.json`) con `id`, `name`, `mode` (`"dark" | "light"`) y un diccionario `tokens` de variables CSS `--mm-*`.
- **`VaultGraphSnapshot` (`GraphNode`, `GraphEdge`)**: Representa una fotografía serializable del grafo unificado de la bóveda: `nodes` tipados como `"note"` o `"tag"` con su grado de conectividad (`degree`), y `edges` tipadas como `"wikilink"` o `"tag"`.
- **`VaultNode`**: Representa un nodo dentro de la estructura jerárquica de la bóveda abierta; puede ser un directorio contenedor (con colección ordenada de nodos hijos) o un archivo de nota `.md`, identificado siempre por su nombre y ruta relativa a la raíz de la bóveda.
- **`SearchHit`**: Representa un resultado individual ante una consulta de búsqueda sobre la bóveda; asocia la ruta relativa y el título de la nota encontrada con un fragmento breve de texto donde ocurre el hallazgo y un valor numérico de relevancia para ordenamiento.
- **`ExternalChangeEvent`**: Representa un aviso asíncrono originado cuando un archivo `.md` o carpeta de la bóveda sufre un cambio fuera de la aplicación: `Created`, `Modified` o `Deleted` (identificando la ruta relativa afectada) y `Renamed` (identificando tanto la ruta relativa anterior `old_path` como la nueva ruta relativa `new_path`).
- **`VaultError`**: Representa el catálogo cerrado de errores de dominio controlados y comprensibles por la interfaz (`NotFound`, `AlreadyExists`, `PathTraversal`, `InvalidName`, `VaultNotOpen`, `IoError`), cada uno serializado con su código tipado y un mensaje descriptivo (`{ code, message }`) para permitir manejo condicional exacto y retroalimentación clara al usuario.
- **Fronteras de Módulo (`VaultStorage`, `MarkdownRenderer`, `WikiLinkParser`, `LinkGraph`, `SearchIndex`)**: Contratos de comportamiento que delimitan las responsabilidades respectivas de persistencia local, conversión a HTML seguro, extracción/resolución de enlaces entre notas, mantenimiento de relaciones del grafo y consulta de texto.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Cada consumidor del contrato congelado (módulos de almacenamiento, renderizado, análisis de enlaces, grafo, búsqueda, adaptador de escritorio e interfaz) puede desarrollarse y probarse de forma simultánea e independiente dentro de su directorio asignado con 0 conflictos de edición sobre archivos de implementación compartidos una vez establecida esta fundación.
- **SC-002**: El 100 % de las 12 operaciones principales de gestión de bóveda, configuración/temas y grafo, junto con la notificación de cambios externos, pueden ejecutarse desde la capa de interfaz en modo simulado, entregando respuestas coherentes o errores controlados en menos de 1 segundo sin requerir acceso al sistema de archivos real.
- **SC-003**: El 100 % de las entidades de transferencia de datos (`NoteDocument`, `VaultNode`, `SearchHit`, `ExternalChangeEvent`, `VaultConfig`, `ThemeDefinition`, `GraphNode`, `GraphEdge`, `VaultGraphSnapshot`) y el 100 % de las 6 categorías de error controlado mantienen equivalencia estructural exacta 1:1 entre el contrato del núcleo y el contrato del cliente, verificada mediante comprobaciones automatizadas.
- **SC-004**: La verificación integral del esqueleto del proyecto desde un entorno limpio finaliza con 0 errores de construcción, 0 referencias cruzadas entre los 5 módulos hermanos del dominio y 0 dependencias del entorno de escritorio dentro del núcleo de dominio.
- **SC-005**: Un recorrido simulado completo (abrir bóveda, explorar árbol jerárquico, consultar nota con referencias entrantes y enlaces rotos, previsualizar texto, crear, guardar, renombrar, buscar, eliminar una nota y recibir un aviso de cambio externo) finaliza con éxito en el primer intento sin intervención manual sobre datos internos.

## Assumptions

- Durante esta fase fundacional (`001-core-foundation`), el modo simulado en `src/services/ipc.ts` actúa como proveedor predeterminado para el desarrollo paralelo de la interfaz, manteniendo una arquitectura preparada para conmutar limpiamente hacia las invocaciones reales del adaptador de escritorio cuando los módulos del núcleo sean implementados en features posteriores.
- Las mutaciones realizadas contra los mocks de `src/services/ipc.ts` (`crear_nota`, `guardar_nota`, `renombrar_nota`, `eliminar_nota`) persisten únicamente en la memoria de la sesión activa de la aplicación y se restablecen al estado inicial realista al recargar la sesión o reabrir una bóveda simulada.
- Los esqueletos vacíos de `storage/`, `renderer/`, `parser/`, `graph/`, `search/` y `service.rs` proporcionan estructuras o implementaciones marcador mínimas (*stubs* sin lógica real de negocio) que retornan valores neutros o errores controlados `VaultError` con el único propósito de garantizar compilación limpia y verificación de tipos de extremo a extremo.
- Para el evento `ExternalChangeEvent`, el contrato adopta explícitamente `Created { path }`, `Modified { path }`, `Deleted { path }` y `Renamed { old_path, new_path }` (con espejo exacto 1:1 en `src/types/contracts.ts`). Cuando el sistema operativo reporte un renombrado externo como dos eventos desacoplados en lugar de un par atómico, el observador en `002-vault-storage-watcher` podrá emitir la secuencia equivalente `Deleted` + `Created` preservando la consistencia del sistema.
- La interfaz web inicial incluida en `src/` dentro de esta feature es únicamente un punto de entrada mínimo compilable (esqueleto base) que valida la conexión con `contracts.ts` e `ipc.ts`; el diseño visual completo de paneles, editor y visor pertenece a sus features específicas posteriores.
