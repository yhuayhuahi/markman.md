# Feature Specification: Gestor de Bóveda en Disco y Observador de Cambios Externos (002-vault-storage-watcher)

**Feature Branch**: `002-vault-storage-watcher`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Nombre de la feature: 002-vault-storage-watcher. Carpetas exclusivas: `crates/vault_core/src/storage/`. Objetivo: Implementar el gestor local de bóveda en disco y el observador de cambios externos del sistema de archivos, garantizando integridad de datos y compatibilidad con ediciones hechas fuera de la app (como agentes de IA o comandos de terminal)."

## Clarifications

### Session 2026-12-15

- Q: ¿Cómo debe responder `read_config` si `.markman/config.json` existe pero contiene JSON inválido o corrupto? → A: Devolver `VaultConfig::default()` sin modificar ni borrar el archivo corrupto en disco (recuperación limpia).
- Q: ¿Cómo debe actuar el almacenamiento cuando detecta un enlace simbólico dentro de `.markman/` que apunta fuera de la bóveda? → A: Devolver `VaultError::PathTraversal` si `.markman/`, `.markman/config.json` o `.markman/themes/` escapa de la bóveda; si es un archivo individual en `.markman/themes/*.json`, excluirlo del escaneo y devolver los temas válidos restantes.
- Q: ¿Qué validaciones debe aplicar el almacenamiento en `read_config`, `save_config` y `list_themes` respecto a bóveda cerrada y campos de `VaultConfig`? → A: Requerir bóveda abierta (`VaultNotOpen`) en las tres operaciones; en `save_config`, rechazar escapes de ruta (`..`, `/`, prefijo de unidad Windows) en `daily_notes_folder`/`templates_folder` con `PathTraversal` y rechazar nombres vacíos/inválidos, `font_size` fuera de `10..=36` o `font_family`/`theme_id` vacíos con `InvalidName`.
- Q: ¿Cómo debe combinar `list_themes` los temas prediseñados integrados con los archivos locales de `.markman/themes/*.json` cuando coinciden sus `id`? → A: Incluir al menos dos presets neutros inspirados en Gemini/Obsidian (`one-dark-pro` oscuro por defecto y `paper-light` claro) con mapa `tokens` que soporte tokens de variantes Markdown (`**negrita**`, `*cursiva*`, títulos, etc., heredando el color de texto en los presets neutros y personalizables en otros temas); un tema local válido en `.markman/themes/*.json` sobrescribe un preset con el mismo `id`, se ignoran temas con `id` vacío y la lista se ordena de forma determinista por `id`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Apertura, Exploración Jerárquica y Lectura Segura de Bóveda (Priority: P1)

Como **usuario con notas en una carpeta local**, quiero abrirla como bóveda, ver su árbol y leer cualquier nota, para trabajar con mis archivos sin que nada lea fuera de esa carpeta.

**Why this priority**: Constituye la capacidad base sobre la cual descansan todas las demás funciones del producto; sin lectura confiable del árbol y de los archivos `.md` locales bajo validación estricta de rutas, no es posible visualizar, indexar ni editar notas.

**Independent Test**: Puede probarse de forma autónoma sobre una carpeta temporal con subcarpetas anidadas, notas `.md` en UTF-8, archivos de otros formatos y carpetas ocultas (`.git`), verificando que el árbol `VaultNode` refleje solo la jerarquía válida de notas, que la lectura devuelva el texto exacto y que cualquier ruta fuera de la raíz sea rechazada con `PathTraversal`.

**Acceptance Scenarios**:

1. **Given** una carpeta local existente con subcarpetas, archivos `.md`, archivos no Markdown y un directorio oculto `.git`, **When** se abre dicha carpeta como bóveda activa, **Then** el sistema retorna un árbol `VaultNode` ordenado que incluye todas las notas `.md` visibles y su estructura de carpetas, omitiendo `.git`, archivos ocultos y formatos ajenos.
2. **Given** una bóveda abierta que contiene una nota con caracteres Unicode (acentos, símbolos, emojis) codificados en UTF-8, **When** se solicita leer la nota mediante su ruta relativa, **Then** el sistema devuelve su contenido íntegro sin alteraciones de codificación ni almacenamiento residente innecesario en memoria.
3. **Given** una bóveda abierta, **When** se solicita leer una ruta inexistente o una ruta manipulada para salir de la carpeta raíz (`../secreto.md` o ruta absoluta externa), **Then** el sistema rechaza la lectura devolviendo `NotFound` o `PathTraversal` respectivamente sin exponer información externa.

---

### User Story 2 - Ciclo de Vida de Notas con Escritura Atómica Garantizada (Priority: P2)

Como **autor de notas**, quiero crear, guardar, renombrar y eliminar notas con escritura atómica, para que un cierre inesperado nunca corrompa mis archivos.

**Why this priority**: Los archivos `.md` locales son la única fuente de verdad del usuario; proteger cada escritura contra corrupción parcial y validar nombres y colisiones es indispensable para evitar pérdida irreversible de información.

**Independent Test**: Puede probarse de manera independiente en directorios temporales ejecutando creaciones, guardados atómicos, renombrados/movimientos entre subcarpetas y eliminaciones, comprobando el estado exacto en disco tras cada paso, la ausencia de archivos temporales residuales y los errores controlados ante duplicados o nombres inválidos.

**Acceptance Scenarios**:

1. **Given** una bóveda abierta y una nota existente con contenido previo válido, **When** se guarda una nueva versión del contenido, **Then** el sistema escribe primero en un archivo temporal dentro del mismo directorio, fuerza la sincronización física en disco y reemplaza atómicamente el archivo destino, dejando el nuevo contenido íntegro y cero archivos temporales residuales.
2. **Given** una bóveda abierta, **When** se crea una nota nueva con ruta relativa válida y extensión `.md`, **Then** el archivo se persiste inmediatamente en disco; si la ruta ya existe o contiene caracteres inválidos del sistema operativo, la operación se rechaza con `AlreadyExists` o `InvalidName` sin sobrescribir archivos existentes.
3. **Given** una nota existente dentro de la bóveda abierta, **When** se renombra o mueve a otra ruta relativa válida y libre dentro de la misma bóveda, o cuando se solicita su eliminación, **Then** el cambio se refleja exactamente en disco y cualquier intento sobre una nota inexistente o fuera de la raíz falla con `NotFound` o `PathTraversal`.

---

### User Story 3 - Observación de Cambios Externos con Filtro Anti-Bucle (Priority: P3)

Como **usuario que combina la app con agentes de IA, scripts o git**, quiero que los cambios externos se detecten sin avisos por mis propios guardados, para ver siempre lo que hay en disco.

**Why this priority**: Habilita flujos híbridos modernos donde agentes externos o comandos de consola editan notas en vivo mientras la bóveda está abierta, evitando bucles de retroalimentación y reindexaciones duplicadas causadas por las propias escrituras de la aplicación.

**Independent Test**: Puede verificarse de forma autónoma sobre una bóveda temporal con el observador activo, realizando primero operaciones internas de creación/guardado/renombrado/eliminación a través del propio módulo (verificando que no se emitan eventos externos) y realizando después modificaciones directas en disco fuera del módulo (verificando la emisión precisa de `ExternalChangeEvent`).

**Acceptance Scenarios**:

1. **Given** una bóveda abierta con observación activa, **When** un proceso externo crea, modifica, renombra o elimina un archivo `.md` dentro de cualquier subcarpeta visible de la bóveda, **Then** el observador emite el correspondiente `ExternalChangeEvent` con el tipo de cambio y la ruta relativa normalizada lista para consumo del coordinador del dominio.
2. **Given** una bóveda abierta con observación activa, **When** la propia aplicación crea, guarda atómicamente, renombra o elimina una nota mediante el gestor de almacenamiento, **Then** el filtro anti-bucle suprime los eventos internos asociados (incluidos los del archivo temporal intermedio) sin emitir falsos `ExternalChangeEvent`.
3. **Given** una bóveda abierta con observación activa, **When** un proceso externo modifica archivos dentro de `.git`, `.markman/` u otros archivos ocultos o no `.md`, **Then** dichos eventos son descartados y no generan notificaciones `ExternalChangeEvent`.

---

### User Story 4 - Persistencia Local Segura de Configuración y Temas en `.markman/` (Priority: P2)

Como **usuario que personaliza su bóveda**, quiero que la configuración visual y los temas JSON se guarden localmente dentro de `.markman/` de forma atómica y aislada, sin contaminar mi árbol de notas ni disparar falsos eventos del observador.

**Why this priority**: Habilita la pestaña de configuraciones, la persistencia de anchos de paneles y los temas JSON prediseñados/locales respetando la soberanía local de la bóveda.

**Independent Test**: Puede verificarse con `tempfile` abriendo una bóveda vacía, leyendo configuración por defecto sin que exista `.markman/`, guardando un `VaultConfig` de forma atómica (creación perezosa de `.markman/config.json`), leyendo temas desde `.markman/themes/*.json`, validando rechazo de `PathTraversal` y verificando que `.markman/` nunca aparece en `VaultNode` ni emite `ExternalChangeEvent`.

**Acceptance Scenarios**:

1. **Given** una bóveda abierta sin carpeta `.markman/`, **When** se invoca `read_config`, **Then** el almacenamiento devuelve un `VaultConfig` con valores predeterminados válidos sin error ni creación innecesaria de archivos.
2. **Given** una bóveda abierta, **When** se invoca `save_config`, **Then** el almacenamiento crea perezosamente `.markman/` si no existe y persiste `.markman/config.json` mediante escritura atómica (`temp -> sync -> rename`), manteniendo `.markman/` fuera de `VaultNode` y sin emitir `ExternalChangeEvent`.
3. **Given** una bóveda con archivos `.markman/themes/*.json` (incluyendo algún JSON corrupto o un enlace simbólico individual que apunte fuera de `.markman/`), **When** se invoca `list_themes`, **Then** el sistema carga los temas válidos fusionados con los prediseñados, excluye archivos corruptos o symlinks individuales que escapen de `.markman/`, devuelve `PathTraversal` si `.markman/`, `.markman/config.json` o `.markman/themes/` apunta fuera de la bóveda y nunca provoca `panic`.

### Edge Cases

- **Operaciones sin bóveda abierta**: Toda solicitud de lectura, creación, guardado, renombrado, eliminación, configuración (`read_config`, `save_config`) o listado de temas (`list_themes`) invocada cuando aún no se ha abierto ninguna carpeta raíz falla de manera controlada con `VaultNotOpen`.
- **Enlaces simbólicos que escapan de la bóveda**: Si dentro de la carpeta de la bóveda existe un enlace simbólico cuyo destino real apunta fuera de la raíz autorizada, el sistema impide leer, escribir o recorrer dicho destino devolviendo `PathTraversal` en accesos directos y excluyéndolo del escaneo recursivo.
- **Portabilidad de nombres entre Linux y Windows**: Nombres vacíos, rutas que no terminen en `.md`, nombres con caracteres prohibidos en sistemas de archivos de escritorio (`<`, `>`, `:`, `"`, `|`, `?`, `*`, carácter nulo) o nombres de dispositivo reservados en Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`) son rechazados con `InvalidName`.
- **Subcarpetas intermedias al crear o mover notas**: Cuando el usuario crea o mueve una nota hacia una subcarpeta válida dentro de la bóveda que aún no existe en disco, el gestor crea automáticamente las subcarpetas intermedias permitidas dentro de la raíz; al eliminar la última nota de una subcarpeta, la nota se elimina sin borrar arbitrariamente carpetas del usuario salvo que una operación específica así lo defina.
- **Ráfagas de escrituras externas rápidas**: Cuando una herramienta externa (como un cambio de rama o un agente automatizado) modifica varias veces el mismo archivo `.md` en milisegundos o utiliza sus propios archivos temporales ocultos, el observador ignora los archivos temporales ocultos y entrega eventos `ExternalChangeEvent` limpios con rutas relativas válidas.
- **Reapertura o cambio de bóveda**: Al abrir una bóveda distinta sobre una instancia que ya vigilaba otra carpeta, el observador anterior se detiene y libera sus recursos antes de iniciar la vigilancia sobre la nueva raíz, evitando eventos cruzados de la bóveda previa.
- **Configuración corrupta en `.markman/config.json` o temas malformados**: Si `.markman/config.json` contiene JSON inválido, `read_config` retorna `VaultConfig::default()` sin modificar ni borrar el archivo corrupto en disco ni provocar `panic`; si un archivo en `.markman/themes/*.json` está corrupto, se omite de forma controlada sin impedir cargar los demás temas válidos.
- **Errores de permisos o codificación inválida**: Si un archivo en disco no contiene texto UTF-8 válido, la carpeta raíz deja de existir o el sistema operativo deniega permisos de acceso, el módulo retorna un error controlado `IoError` (o `NotFound` cuando el archivo objetivo desapareció) sin provocar cierres abruptos (`panic`).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Todo el trabajo de esta feature DEBE residir exclusivamente dentro de `crates/vault_core/src/storage/`, implementando el contrato `VaultStorage` y dependiendo únicamente de `crates/vault_core/src/domain.rs` (además de librerías estándar o externas propias de almacenamiento/observación), sin importar ningún otro módulo hermano (`parser/`, `renderer/`, `graph/`, `search/`) ni `service.rs` ni paquetes del entorno de escritorio.
- **FR-002**: El gestor DEBE permitir abrir una carpeta existente del sistema de archivos local como raíz activa de la bóveda, canonicalizando su ubicación real y rechazando con error controlado (`NotFound` o `IoError`) rutas inexistentes o que no correspondan a un directorio accesible.
- **FR-003**: Al abrir o escanear la bóveda, el gestor DEBE recorrer recursivamente la carpeta raíz para construir de forma determinista y ordenada el árbol jerárquico `VaultNode`, incluyendo únicamente archivos con extensión `.md` y carpetas visibles, e ignorando toda carpeta o archivo oculto cuyo nombre comience con `.` (como `.git`).
- **FR-004**: El gestor DEBE normalizar todas las rutas relativas expuestas en `VaultNode` y `ExternalChangeEvent` utilizando un separador uniforme (`/`) independiente del sistema operativo anfitrión (Linux o Windows).
- **FR-005**: El gestor DEBE leer bajo demanda el contenido completo en codificación UTF-8 de una nota existente a partir de su ruta relativa, retornando `NotFound` si la nota no existe e `IoError` si el archivo no es UTF-8 válido o no puede leerse.
- **FR-006**: El gestor DEBE crear nuevas notas `.md` dentro de la bóveda con contenido inicial UTF-8 (creando subdirectorios padres válidos dentro de la bóveda si aún no existen), rechazando con `AlreadyExists` cualquier ruta ya ocupada y con `InvalidName` nombres vacíos, sin extensión `.md` o incompatibles con sistemas de archivos Linux/Windows.
- **FR-007**: Toda escritura de contenido en disco (tanto al guardar cambios sobre una nota existente como al persistir contenido de nota) DEBE ejecutarse mediante escritura atómica obligatoria: creación de un archivo temporal oculto/interno en el mismo directorio destino, vaciado y sincronización física a disco (`sync`), y reemplazo atómico (`rename`) sobre el archivo final.
- **FR-008**: Si cualquier paso previo al reemplazo atómico falla durante el guardado de una nota, el archivo destino original DEBE permanecer intacto con su contenido previo y el gestor DEBE intentar limpiar el archivo temporal fallido antes de retornar `IoError`.
- **FR-009**: El gestor DEBE permitir renombrar o mover una nota `.md` existente de una ruta relativa origen a una ruta relativa destino dentro de la misma bóveda, validando que el origen exista (`NotFound`), que el destino tenga nombre válido (`InvalidName`), que no sobrescriba una nota existente (`AlreadyExists`) y que ambas rutas permanezcan dentro de la raíz (`PathTraversal`).
- **FR-010**: El gestor DEBE permitir eliminar una nota `.md` existente dada su ruta relativa dentro de la bóveda, retornando `NotFound` si el archivo no existe y rechazando la eliminación de directorios completos o rutas fuera de la raíz.
- **FR-011**: Toda operación que reciba rutas relativas o resuelva rutas en disco DEBE canonicalizar y verificar estrictamente que la ruta resultante (incluyendo la resolución de enlaces simbólicos) permanezca dentro de la carpeta raíz canonicalizada de la bóveda activa, bloqueando cualquier intento de escape con `VaultError::PathTraversal`.
- **FR-012**: El módulo DEBE incorporar un observador recursivo en segundo plano sobre la bóveda abierta que detecte creaciones, modificaciones, renombrados y eliminaciones externas de archivos `.md` visibles y los transforme en eventos tipados `ExternalChangeEvent` consumibles por `VaultService` sin acoplarse al marco de escritorio.
- **FR-013**: El observador DEBE implementar un mecanismo anti-bucle que identifique e ignore los eventos del sistema de archivos originados por las propias operaciones internas de creación, escritura atómica (incluidos sus archivos temporales), renombrado y eliminación realizadas por el gestor de almacenamiento.
- **FR-014**: Ninguna operación de almacenamiento ni hilo/tarea del observador en segundo plano PUEDE provocar un cierre abrupto (`panic`); toda condición de fallo DEBE traducirse a variantes de `VaultError` o manejarse de forma segura.
- **FR-015**: El módulo DEBE implementar lectura y escritura atómica (`temp -> sync -> rename`) de `.markman/config.json` (`read_config` / `save_config`) requiriendo bóveda abierta (`VaultNotOpen`), con creación perezosa del directorio `.markman/` al guardar y recuperación limpia a `VaultConfig::default()` cuando el archivo aún no existe o contiene JSON corrupto (sin modificar ni borrar el archivo corrupto en disco). Antes de persistir en `save_config`, DEBE rechazar con `PathTraversal` escapes de ruta (`..`, `/` inicial o prefijo de unidad Windows) en `daily_notes_folder` o `templates_folder`, y con `InvalidName` nombres vacíos/inválidos, `font_size` fuera de `10..=36` o `font_family`/`theme_id` vacíos.
- **FR-016**: El módulo DEBE cargar definiciones de temas JSON desde `.markman/themes/*.json` (`list_themes`) requiriendo bóveda abierta (`VaultNotOpen`) y fusionándolos con al menos dos presets integrados neutros inspirados en Gemini/Obsidian (`one-dark-pro` oscuro por defecto y `paper-light` claro) cuyo mapa `tokens` incluya tokens base y tokens de variantes Markdown (`--md-strong-color`, `--md-em-color`, `--md-heading-color`, etc., heredando el color del texto en los presets neutros y personalizables en temas externos). Un tema local válido con el mismo `id` sobrescribe al preset integrado, los temas con `id` vacío se ignoran y la lista final DEBE ordenarse de forma determinista por `id`. Además, DEBE confinar estrictamente toda resolución de rutas (incluidos enlaces simbólicos) dentro de `<vault>/.markman/`: rechazar con `VaultError::PathTraversal` si `.markman/`, `.markman/config.json` o `.markman/themes/` escapa de la raíz de la bóveda, excluir durante el escaneo cualquier archivo individual `.markman/themes/*.json` cuyo symlink apunte fuera de `.markman/` o cuyo JSON sea inválido, y garantizar que `.markman/` permanezca excluida de `VaultNode` y del flujo de eventos `ExternalChangeEvent`.
- **FR-017**: El módulo DEBE contar con una suite de pruebas automatizadas aisladas basadas en directorios temporales reales en disco que verifiquen explícitamente: exploración de árbol con exclusión de ocultos (incluyendo `.markman/`), ciclo CRUD completo, persistencia atómica de `.markman/config.json`, carga de `.markman/themes/*.json`, manejo de JSON corrupto, rechazo de *path-traversal* (notas y `.markman/`, incluidos segmentos `..` y enlaces simbólicos externos), detección de cambios externos y supresión anti-bucle en escrituras propias.

### Key Entities *(include if feature involves data)*

- **Bóveda Activa (Raíz Canonicalizada)**: Representa el directorio local actualmente abierto y verificado como frontera máxima de seguridad; actúa como punto de anclaje contra el cual se resuelven y validan todas las rutas relativas y el ciclo de vida del observador en segundo plano.
- **`VaultNode` (Árbol de Archivos y Carpetas)**: Estructura jerárquica producida al escanear el disco que refleja las carpetas visibles y notas `.md` disponibles bajo la raíz activa, ordenada de forma consistente para navegación.
- **Operación de Escritura Atómica (Archivo Temporal Transaccional)**: Unidad efímera de escritura creada en el mismo directorio que la nota destino para absorber los bytes escritos y la sincronización a disco antes de sustituir atómicamente a la nota definitiva, invisible para el árbol de notas y para los eventos externos.
- **Registro Anti-Bucle de Operaciones Internas**: Ventana o registro interno de mutaciones recientes originadas por la propia aplicación que permite discriminar entre efectos de guardado propio y modificaciones genuinamente externas sobre el sistema de archivos.
- **`ExternalChangeEvent`**: Notificación limpia y normalizada emitida cuando el observador confirma un cambio externo real (creación, modificación, eliminación o renombrado) sobre una nota `.md` válida dentro de la bóveda abierta.
- **`VaultConfig`**: Preferencias locales de interfaz y rutas relativas de la bóveda (`font_family`, `font_size`, `theme_id`, `layout_widths`, `collapsed_panels`, `daily_notes_folder`, `templates_folder`) persistidas de forma atómica en `<vault>/.markman/config.json`.
- **`ThemeDefinition`**: Descriptor de tema visual (`id`, `name`, `mode`, `tokens`) integrado como preset neutro o cargado desde `<vault>/.markman/themes/*.json`, con tokens base de interfaz y variantes tipográficas de Markdown.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El usuario puede abrir una bóveda local de hasta 5.000 notas `.md` distribuidas en subcarpetas anidadas y recibir su árbol jerárquico completo en menos de 1 segundo, con 0 carpetas ocultas (como `.git`) y 0 archivos ajenos a Markdown incluidos en el resultado.
- **SC-002**: El 100 % de las escrituras completadas o interrumpidas antes del reemplazo final mantienen la integridad de los datos en disco, dejando 0 notas truncadas o corruptas y 0 archivos temporales huérfanos tras operaciones exitosas.
- **SC-003**: El 100 % de los vectores de prueba de escape de ruta (segmentos `../`, rutas absolutas externas, combinaciones mixtas de separadores y enlaces simbólicos que apuntan fuera de la bóveda) son bloqueados con error controlado `PathTraversal` sin leer ni modificar ningún byte fuera de la carpeta raíz.
- **SC-004**: El 100 % de las creaciones, modificaciones, renombrados y eliminaciones externas sobre notas `.md` visibles dentro de la bóveda abierta son detectadas y emitidas como notificaciones de cambio externo en menos de 1 segundo desde que el cambio se confirma en el sistema de archivos.
- **SC-005**: El 100 % de las operaciones internas de creación, guardado atómico, renombrado y eliminación ejecutadas a través del propio gestor generan 0 notificaciones falsas de cambio externo.
- **SC-006**: La totalidad de la suite de pruebas automatizadas sobre bóvedas temporales descartables se ejecuta de forma repetible y aislada con 100 % de éxito en entornos de escritorio soportados y con 0 dependencias hacia otros módulos hermanos del dominio.

## Assumptions

- Las carpetas vacías (o carpetas que solo contienen archivos no `.md` u ocultos): se asume que las carpetas visibles dentro de la bóveda se representan en `VaultNode` con sus hijos ordenados (carpetas primero y luego notas en orden alfabético insensible a mayúsculas/minúsculas) para ofrecer navegación predecible al usuario y permitir crear notas dentro de subcarpetas existentes.
- Los archivos temporales empleados durante la escritura atómica utilizarán un prefijo oculto (por ejemplo, iniciando con `.`) dentro del mismo directorio destino, garantizando tanto que el reemplazo `rename` ocurra en el mismo volumen de almacenamiento como que cualquier escaneo concurrente los ignore por regla de archivos ocultos.
- En caso de que `guardar_nota` se invoque sobre una ruta relativa válida cuya nota aún no exista frente a `crear_nota`: `crear_nota` exige que la nota no exista previamente (`AlreadyExists` si existe), mientras que `guardar_nota` actualiza una nota existente en la bóveda (retornando `NotFound` si la nota objetivo no existe, en coherencia con los contratos congelados en `001-core-foundation`).
- Para eventos externos de renombrado cuando el sistema operativo reporta el movimiento como un par de eventos desacoplados (eliminación de ruta antigua + creación de ruta nueva) en lugar de un evento atómico único, emitir la secuencia equivalente de `ExternalChangeEvent` (`Deleted` + `Created`) o el evento `Renamed` preserva en ambos casos la consistencia total al ser procesada por el coordinador `VaultService`.
- El filtro anti-bucle distingue escrituras internas asociando la ruta normalizada (y huella temporal/estado de operación en curso + breve ventana de enfriamiento tras el `rename`) para absorber notificaciones diferidas del sistema operativo sobre la propia escritura sin ocultar ediciones externas posteriores.
