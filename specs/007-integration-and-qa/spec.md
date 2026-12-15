# Especificación de la fase 007 — Integración y QA

**Rama** `007-integration-and-qa` · **Fecha** 2026-12-14 · **Estado** Borrador

Esta fase cierra la entrega de las features 002–006 integradas en `main`. Una persona debe poder trabajar sobre una carpeta local de Markdown desde la aplicación de escritorio y seguir usando esa carpeta desde herramientas externas sin perder su borrador.

## Historias y criterios de aceptación

### US1 — Trabajar con una bóveda real (P1)

Como autor de notas, quiero abrir una carpeta local y gestionar su contenido para que mis archivos sigan siendo la fuente de verdad.

- Dada una carpeta temporal con notas enlazadas, frontmatter YAML, etiquetas `#tag` y configuración opcional en `.markman/`, al abrirla se obtiene el árbol navegable (excluyendo `.markman/`). Leer una nota devuelve el Markdown guardado, HTML sanitizado (con bloques de código ` ``` `/`~~~`, callouts, matemáticas y HTML seguro), `properties`, `tags` y relaciones actuales. Buscar devuelve las coincidencias (incluyendo filtros `#tag` y `prop:valor`) de la bóveda activa; `leer_config`/`guardar_config`/`listar_temas` operan sobre `.markman/` y `obtener_grafo` devuelve `VaultGraphSnapshot` unificado.
- Al crear, guardar, renombrar o borrar, se comprueba el resultado en disco y en el árbol, la búsqueda, las propiedades/etiquetas, el grafo unificado, los backlinks y los enlaces rotos. Volver a crear un destino faltante repara las referencias que resuelven a él.
- Previsualizar un borrador devuelve HTML seguro sin modificar archivos ni índices. Una operación rechazada devuelve un error tipado y conserva el estado previo si el disco no cambió.

**Prueba independiente** · Invocar los doce casos de uso contra una bóveda `tempfile`, sin montar la UI.

### US2 — Editar desde la aplicación y desde fuera (P1)

Como autor que también usa la terminal u otro editor, quiero ver sus cambios y decidir qué versión guardar cuando coincidan con los míos.

- Al crear, editar, mover o borrar externamente una nota, los índices se actualizan antes de que la UI reciba `vault-changed`. Los guardados de la propia app no provocan un conflicto por su aviso de retorno.
- Si otro proceso ya cambió la nota desde la versión leída, un autosave basado en la versión anterior conserva el archivo externo y el borrador. La UI permite recargar o guardar el borrador por decisión explícita. Si hubo otro cambio desde esa decisión, se vuelve a pedir resolución.
- Tras abrir otra bóveda, los eventos pendientes de la anterior no afectan su árbol, índices ni nota activa.

**Prueba independiente** · Coordinar escrituras internas y externas con barreras en pruebas del servicio, y verificar por separado el watcher real con un plazo acotado.

### US3 — Usar el flujo nativo desde la interfaz (P1)

Como usuario de escritorio, quiero abrir mi bóveda, editar y navegar desde la aplicación instalada.

- Desde el selector nativo, abrir una carpeta con notas y navegar por el explorador dividido (carpetas arriba / archivos abajo), Quick Switcher (`Ctrl+O`), Command Palette (`Ctrl+P`) y calendario de notas diarias. Rotar entre *Live Preview*, *Lectura* y *Fuente estilizada* sin perder el borrador, verificar que el autosave persiste en disco y comprobar la pestaña de Configuraciones (`.markman/`), lector de propiedades, Outline, bloques de código (` ``` `/`~~~`) y grafo interactivo con filtro de etiquetas.
- Abrir resultados de búsqueda, wikilinks y backlinks. Si se renombra la nota activa, coordinar sus cambios pendientes y abrir la nueva ruta. Antes de borrarla, pedir confirmación y resolver el borrador. Si una operación requerida falla, conservar la nota y el borrador.
- Ante un cambio externo, recargar una nota limpia, mostrar el conflicto si hay un borrador y mantener el árbol sincronizado. La aplicación distribuida usa el transporte Tauri.

**Prueba independiente** · Recorrer el flujo en el binario de escritorio con una carpeta temporal y modificar una nota desde la terminal.

### US4 — Verificar la consistencia antes de publicar (P2)

Como responsable de QA, quiero repetir las pruebas con archivos reales para detectar regresiones de persistencia y coordinación.

- La suite cubre los doce comandos en el servicio, fallos de disco, cambios externos, reapertura y conflictos. Compara los índices incrementales (búsqueda, propiedades/etiquetas, grafo unificado, backlinks y enlaces rotos) con una reconstrucción desde disco tras una secuencia mixta de 200 mutaciones.
- El recorrido de escritorio registra el resultado de cada paso y la plataforma. La suite de frontend incluye las pruebas de IPC, editor, backlinks y sidebar.

**Prueba independiente** · Ejecutar el conjunto de pruebas con una bóveda recién generada y revisar sus resultados y los del recorrido de escritorio.

### US5 — Medir arranque y memoria (P2)

Como responsable de calidad, quiero reproducir las mediciones de rendimiento y compararlas con un editor basado en Electron.

- Registrar por separado el arranque hasta que la app permite interactuar, la RAM en reposo sin bóveda y la RAM con la bóveda cargada. Usar la misma máquina, fixture y método para ambos productos y documentar las versiones, repeticiones y resultados.
- Contrastar las métricas del núcleo con los objetivos de 004. Publicar las mediciones de escritorio y la diferencia frente al comparador. Esta fase no fija un umbral nuevo de arranque o RAM total de la aplicación.

**Prueba independiente** · Regenerar el fixture y repetir el protocolo de medición a partir de sus instrucciones.

## Requisitos

- **FR-001** · `VaultService` coordina los doce casos de uso (`abrir_boveda`, `leer_nota`, `guardar_nota`, `crear_nota`, `eliminar_nota`, `renombrar_nota`, `previsualizar_md`, `buscar_notas`, `leer_config`, `guardar_config`, `listar_temas`, `obtener_grafo`) con almacenamiento (incluido `.markman/`), parser (wikilinks, propiedades YAML y tags), renderizador (código ` ``` `/`~~~`, HTML seguro, callouts, matemáticas), grafo unificado e índice de búsqueda. Cada mutación confirmada mantiene los índices consistentes con el disco.
- **FR-002** · Los archivos Markdown son la fuente persistente. La previsualización no modifica la bóveda. Se conserva el aislamiento entre módulos, la escritura atómica, la validación de rutas y la sanitización de HTML.
- **FR-003** · Los eventos externos se publican después de reconciliar el estado. Las sesiones de bóveda se aíslan incluso al reabrir la misma carpeta.
- **FR-004** · Un guardado detecta una versión externa que ya reemplazó la versión base antes de la comprobación de escritura. Preserva borrador y disco ante conflicto. La coordinación debe documentar el límite frente a herramientas que escriben sin cooperar durante la propia comprobación y reemplazo.
- **FR-005** · La aplicación de escritorio usa el transporte nativo y monta explorador, editor y backlinks. Los tests pueden seleccionar el proveedor mock de forma explícita.
- **FR-006** · La suite y el recorrido nativo verifican disco, errores tipados, consistencia, navegación, guardado y cambios externos.
- **FR-007** · QA documenta el resultado de los benchmarks del núcleo y de escritorio, con el consumo del proceso de la app y sus procesos asociados medido de forma comparable.

## Casos borde

- Apertura fallida o cambio de bóveda durante una lectura, guardado o evento pendiente.
- Nota activa renombrada o borrada, incluidos borradores y respuestas tardías.
- Guardados sucesivos, cambio externo antes de que llegue el aviso y segundo cambio durante la resolución.
- Eventos repetidos o agrupados, renombrado externo y contenido temporalmente ilegible.
- Error de persistencia o reconciliación. La UI recibe un estado coherente y el servicio define cuándo reintentar o reconstruir desde disco.

## Criterios de éxito

- **SC-001** · Los doce casos de uso pasan sobre `tempfile`. Tras 200 mutaciones mixtas, los resultados de búsqueda (incluidos `#tag` y `prop:valor`), propiedades/etiquetas, grafo unificado (`VaultGraphSnapshot`), backlinks y enlaces rotos coinciden con una reconstrucción desde disco. FR-001, FR-002 y FR-006.
- **SC-002** · Las pruebas de concurrencia conservan ambas versiones ante un conflicto detectado y no muestran eventos de una sesión anterior. FR-003 y FR-004.
- **SC-003** · El recorrido completo se valida en Windows y Linux. Un cambio externo procesado actualiza el árbol en el plazo de 006, inferior a 1 s desde la emisión del núcleo. FR-003, FR-005 y FR-006.
- **SC-004** · Quedan registrados los resultados frente a los objetivos de 004 y el comparativo de arranque y memoria de escritorio. FR-007.
