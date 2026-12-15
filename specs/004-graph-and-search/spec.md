# Feature Specification: Grafo de Enlaces e Índice de Búsqueda en Memoria (004-graph-and-search)

**Feature Branch**: `004-graph-and-search`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Nombre de la feature: 004-graph-and-search. Carpetas exclusivas: `crates/vault_core/src/graph/` y `crates/vault_core/src/search/`. Objetivo: Implementar los dos índices en memoria RAM (Grafo de enlaces y Motor de búsqueda) con hidratación inicial rápida, actualizaciones incrementales sin reindexar toda la bóveda y bajo consumo de memoria."

## Clarifications

### Session 2026-12-15

- Q: ¿Cómo debe construir `LinkGraph::snapshot` el subgrafo local cuando `GraphQuery.center_path` está presente y cómo debe calcular `GraphNode.degree`? → A: Recorrido BFS no dirigido hasta `depth` saltos (salientes + backlinks + tags si `include_tags = true`); si `depth == 0` incluye solo el nodo central; si `center_path` no existe devuelve snapshot vacío; `degree` cuenta las aristas incidentes dentro del snapshot devuelto.
- Q: ¿Qué formato de `label`, dirección de aristas `tag` y manejo de enlaces rotos debe aplicar `VaultGraphSnapshot`? → A: Notas: `id = ruta normalizada`, `label = nombre base sin .md`; Etiquetas: `id = "tag:<nombre>"`, `label = "#<nombre>"`; Arista `tag`: `source = ruta_nota → target = "tag:<nombre>"`; Enlaces rotos se omiten del `VaultGraphSnapshot` (solo nodos existentes y aristas resueltas), con orden determinista de nodos por `id` y aristas por `(source, target, kind)`.
- Q: ¿Cómo debe evaluar `SearchIndex::search` los filtros `#tag` y `prop:valor` sobre `PropertyValue` (incluyendo listas, booleanos, números y consultas solo de filtros)? → A: Lógica `AND` entre filtros `#tag`, `prop:valor` y texto libre (normalizado sin mayúsculas ni tildes). Soporta `prop:"valor con espacios"`. `#tag` exige coincidencia exacta normalizada; `prop:valor` compara clave exacta normalizada y valor normalizado exacto para `Bool`/`Number` o subcadena para `String` y cada elemento de `List`. Si no hay texto libre, asigna puntaje base positivo determinista y usa el inicio del cuerpo como `snippet`.
- Q: ¿Cómo debe sincronizarse el ciclo de vida de etiquetas y propiedades entre `upsert_note`, `upsert_note_tags`/`upsert_note_metadata`, `rename_note`, `remove_note` y `hydrate`? → A: `upsert_note` preserva tags/propiedades previos de esa ruta hasta que `upsert_note_tags`/`upsert_note_metadata` los reemplace; `rename_note` los migra a `new_path`; `remove_note` los elimina (purgando nodos `tag` con grado 0); `hydrate` limpia todo estado previo (incluidos tags/propiedades); los tags entrantes se normalizan defensivamente (minúsculas, sin `#`, únicos, no vacíos).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Grafo Bidireccional con Backlinks Instantáneos y Sanación de Enlaces Rotos (Priority: P1)

Como **autor de notas conectadas**, quiero ver al instante quién enlaza a mi nota y qué enlaces están rotos, y que todo se actualice al editar, crear, renombrar o borrar, para confiar en mi red de notas sin reabrir la bóveda.

**Why this priority**: Mantiene viva y confiable la red de conocimiento entre notas en todo momento; sin limpieza exacta de aristas previas ni sanación reactiva de enlaces rotos, el usuario vería backlinks fantasma o alertas obsoletas que obligarían a reabrir la bóveda.

**Independent Test**: Puede verificarse de manera completamente aislada en memoria ejercitando `LinkGraph` mediante hidratación inicial de un conjunto de notas y secuencias de creación, edición, renombrado y eliminación, comprobando en cada transición los backlinks y enlaces rotos devueltos sin acceso a disco ni dependencia de `search/`.

**Acceptance Scenarios**:

1. **Given** un grafo hidratado donde `nota-a.md` y `nota-b.md` enlazan a `destino.md`, y `nota-a.md` también referencia a `faltante`, **When** se consultan las relaciones de `destino.md` y `nota-a.md`, **Then** `destino.md` reporta a `nota-a.md` y `nota-b.md` como backlinks, y `nota-a.md` reporta `faltante` como enlace roto.
2. **Given** el estado anterior, **When** `nota-a.md` se edita eliminando su enlace hacia `destino.md`, **Then** la actualización incremental remueve únicamente esa relación y `destino.md` pasa a listar solo `nota-b.md` sin conservar backlinks fantasma.
3. **Given** `nota-a.md` con un enlace roto hacia `faltante`, **When** se registra la creación (o renombrado entrante) de `faltante.md`, **Then** el grafo sana automáticamente la referencia sin reindexar la bóveda completa: `nota-a.md` deja de reportar `faltante` como enlace roto y `faltante.md` incluye inmediatamente a `nota-a.md` en sus backlinks.
4. **Given** `destino.md` referenciado válidamente desde `nota-b.md`, **When** `destino.md` se elimina o cambia de nombre, **Then** `destino.md` desaparece como nodo activo y la referencia saliente en `nota-b.md` pasa automáticamente a reportarse como enlace roto.

---

### User Story 2 - Búsqueda Rápida Insensible a Mayúsculas y Tildes con Relevancia y Contexto (Priority: P2)

Como **usuario que busca algo en sus notas**, quiero resultados sin importar mayúsculas ni tildes, con el título primero y un fragmento de contexto, para encontrar la nota correcta rápido.

**Why this priority**: Permite recuperar conocimiento con mínima fricción cognitiva y ortográfica en español y otros idiomas acentuados, manteniendo el índice sincronizado nota por nota sin reconstrucciones completas costosas.

**Independent Test**: Puede probarse de forma autónoma en memoria sobre `SearchIndex` indexando notas con títulos y párrafos con y sin tildes, ejecutando consultas variadas y mutaciones incrementales por nota, y validando el orden de `SearchHit`, la exactitud de los fragmentos de contexto y la ausencia de entradas obsoletas sin depender de `graph/` ni tocar el sistema de archivos.

**Acceptance Scenarios**:

1. **Given** un índice hidratado con una nota titulada `Diseño de Árboles` y otra nota titulada `Notas Generales` que menciona `arboles` en su cuerpo, **When** el usuario busca `arbol`, `ÁRBOL` o `árbol`, **Then** ambas notas aparecen en los resultados `SearchHit`, ubicando en primer lugar `Diseño de Árboles` por coincidencia en título, e incluyendo en cada resultado un fragmento de texto legible alrededor del término encontrado.
2. **Given** un índice en memoria activo, **When** una nota individual se inserta, actualiza su texto, cambia de ruta o se elimina, **Then** el índice actualiza exclusivamente la entrada afectada y las búsquedas inmediatas posteriores reflejan el nuevo texto/ruta sin devolver jamás la ruta eliminada o el texto sustituido.

---

### User Story 3 - Escalabilidad y Bajo Consumo de RAM en Bóvedas de Miles de Notas (Priority: P3)

Como **usuario con una bóveda grande**, quiero que cargar y actualizar el grafo y el buscador sea fluido y use poca memoria, para que la app no se vuelva lenta al crecer mis notas.

**Why this priority**: Respalda directamente el principio constitucional de huella mínima de memoria y alto rendimiento, evitando que el crecimiento de la bóveda degrade la velocidad de escritura o agote recursos del equipo.

**Independent Test**: Puede verificarse de manera independiente mediante pruebas automatizadas sobre bóvedas sintéticas en memoria de 1.000+ notas con miles de enlaces cruzados y centenares de actualizaciones incrementales, comprobando tiempos de respuesta, consistencia exacta frente a una reconstrucción desde cero y ausencia de HTML en las estructuras almacenadas.

**Acceptance Scenarios**:

1. **Given** una colección sintética en memoria de al menos 1.000 notas con enlaces cruzados y contenido textual realista, **When** se ejecuta la hidratación inicial del grafo y del índice de búsqueda y luego consultas de backlinks, enlaces rotos y búsqueda textual, **Then** tanto la hidratación como las consultas finalizan dentro de los umbrales de respuesta interactiva manteniendo únicamente estructuras de grafo y texto plano liviano.
2. **Given** una bóveda sintética hidratada en memoria sobre la cual se aplica una secuencia extensa de creaciones, ediciones, renombrados y eliminaciones incrementales, **When** se compara el estado resultante contra un grafo e índice recién hidratados desde cero con el estado final de esas notas, **Then** ambos estados producen exactamente los mismos backlinks, enlaces rotos, nodos/aristas del grafo unificado y resultados de búsqueda sin residuos en memoria.

---

### User Story 4 - Grafo Unificado (Notas + Etiquetas) y Búsqueda por `#tag` y `prop:valor` (Priority: P2)

Como **usuario que organiza su bóveda con wikilinks, etiquetas y propiedades YAML**, quiero visualizar un grafo global y local que unifique notas y `#etiquetas` (con opción de filtrar etiquetas) y buscar notas usando `#tag` o `prop:valor` junto con texto libre.

**Why this priority**: Convierte el grafo y la búsqueda en herramientas de descubrimiento semántico comparables a Obsidian sin sacrificar la velocidad ni el bajo consumo de RAM en Rust.

**Independent Test**: Puede verificarse en memoria hidratando notas con enlaces, etiquetas y propiedades YAML, comprobando que `LinkGraph::snapshot(&GraphQuery { include_tags: true, .. })` incluye nodos `note` y `tag` con grados y aristas exactos, `include_tags: false` omite nodos/aristas `tag`, el subgrafo local con `center_path` y `depth` realiza BFS no dirigido hasta `depth` saltos, la eliminación de la última nota con un tag elimina el nodo `tag` huérfano, y `SearchIndex` filtra con exactitud consultas `#tag`, `prop:valor` y combinaciones mixtas.

**Acceptance Scenarios**:

1. **Given** notas hidratadas con `[[wikilinks]]` y etiquetas `#arquitectura` y `#rust`, **When** se invoca `snapshot(&GraphQuery)` con `include_tags: true` y `include_tags: false` (tanto en modo global `center_path: None` como local `center_path: Some(...)` con `depth`), **Then** con `include_tags: true` el `VaultGraphSnapshot` incluye nodos `kind: "note"` y `kind: "tag"` conectados por aristas `kind: "wikilink"` y `kind: "tag"`, con `include_tags: false` devuelve solo nodos `note` y aristas `wikilink`, en modo local ejecuta BFS no dirigido hasta `depth` saltos (`depth == 0` devuelve solo el nodo central; `center_path` inexistente devuelve snapshot vacío), y `degree` refleja el total de aristas incidentes dentro del snapshot devuelto.
2. **Given** una nota que elimina su única referencia a `#temporal` (o es eliminada del grafo), **When** se ejecuta la actualización incremental, **Then** la arista `tag` se remueve y el nodo `tag:temporal` desaparece automáticamente al llegar a grado 0 sin dejar nodos huérfanos.
3. **Given** un índice de búsqueda hidratado con notas que poseen propiedades YAML (`status: draft`, `autor: ana`) y etiquetas (`#arquitectura`), **When** el usuario busca `#arquitectura`, `status:draft` o `#arquitectura diseño`, **Then** `SearchIndex` devuelve únicamente las notas que satisfacen los filtros de etiqueta/propiedad y términos textuales, ordenadas por relevancia y sin almacenar HTML.

### Edge Cases

- **Aislamiento estricto *Zero-Collision* entre `graph/` y `search/`**: Ambos módulos residen en el núcleo stateful en RAM pero tienen prohibido importarse mutuamente o importar `storage/`, `parser/`, `renderer/`, `service.rs` o paquetes de escritorio; solo dependen de `domain.rs`.
- **Enlaces repetidos en una misma nota, auto-enlaces y ciclos**: Si `nota-a.md` incluye tres veces `[[nota-b]]`, `nota-b.md` reporta a `nota-a.md` una sola vez (sin duplicados) en su lista de backlinks; si `nota-a.md` se enlaza a sí misma o existe un ciclo `A -> B -> C -> A`, las consultas y actualizaciones terminan en tiempo constante/finito sin recursión infinita.
- **Múltiples notas apuntando al mismo enlace roto**: Si tres notas distintas referencian `[[proyecto-x]]` antes de que exista y luego se crea `proyecto-x.md`, las tres referencias se sanan en la misma actualización incremental y `proyecto-x.md` refleja inmediatamente las tres notas como backlinks.
- **Desempate determinista en resultados y listas**: Cuando dos notas obtienen idéntico puntaje de relevancia en `SearchIndex`, o cuando `LinkGraph` devuelve colecciones de backlinks y enlaces rotos, el orden de salida es determinista (ordenado por puntaje descendente y, ante empate o listas de enlaces, por ruta relativa en orden alfabético ascendente).
- **Recorte seguro de fragmentos (*snippets*) en UTF-8 y notas cortas**: La generación del fragmento de contexto alrededor de una coincidencia respeta siempre fronteras válidas de caracteres Unicode (jamás corta a mitad de un carácter acentuado o emoji) y maneja correctamente notas cuyo cuerpo completo es más corto que la ventana del fragmento o coincidencias que ocurren solo en el título.
- **Consultas vacías, caracteres especiales y términos múltiples**: Una consulta vacía o de solo espacios retorna cero resultados de inmediato; consultas con signos de puntuación o múltiples palabras evalúan los términos normalizados sin provocar errores ni cierres abruptos (`panic`).
- **Reemplazo completo al cambiar de bóveda**: Al hidratar una nueva bóveda sobre instancias existentes de grafo e índice, el 100 % de los nodos, aristas y entradas léxicas de la bóveda anterior se limpian antes de poblar los nuevos datos.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Todo el código de producción y pruebas unitarias de esta feature DEBE residir exclusivamente dentro de `crates/vault_core/src/graph/` y `crates/vault_core/src/search/`, implementando respectivamente los contratos `LinkGraph` y `SearchIndex` declarados en `crates/vault_core/src/domain.rs` (pudiendo extender las pruebas de integración existentes en `crates/vault_core/tests/index_memory.rs` para validar presupuesto combinado de RAM/latencia sin vulnerar *Zero-Collision*).
- **FR-002**: Cumpliendo el principio *Zero-Collision*, `graph/` y `search/` TIENEN ESTRICTAMENTE PROHIBIDO importarse entre sí o importar `storage/`, `renderer/`, `parser/`, `service.rs` o dependencias de interfaz; ambos DEBEN operar únicamente en memoria RAM sin realizar operaciones de disco ni red.
- **FR-003**: El módulo `graph/` DEBE mantener estructuras bidireccionales en memoria indexadas por ruta relativa normalizada que registren tanto los enlaces salientes (resueltos y rotos) como los enlaces entrantes (backlinks) de cada nota registrada en la bóveda.
- **FR-004**: El módulo `graph/` DEBE soportar hidratación inicial masiva a partir del conjunto completo de notas y sus referencias extraídas al abrir una bóveda, limpiando cualquier estado previo en memoria.
- **FR-005**: El módulo `graph/` DEBE soportar actualizaciones incrementales por nota individual ante eventos de creación, edición, renombrado y eliminación sin reconstruir el grafo completo de la bóveda, eliminando de inmediato todas las aristas salientes obsoletas de la versión anterior de una nota para impedir backlinks fantasma. `upsert_note` DEBE preservar las etiquetas previamente asociadas a esa ruta hasta que `upsert_note_tags` las reemplace explícitamente (normalizándolas defensivamente a minúsculas, sin `#` inicial, sin vacíos ni duplicados); `rename_note` DEBE migrar dichas etiquetas a `new_path`; `remove_note` DEBE eliminarlas purgando los nodos `tag` cuyo grado llegue a 0; y `hydrate` DEBE limpiar todo estado previo incluidas las etiquetas.
- **FR-006**: El módulo `graph/` DEBE rastrear referencias salientes no resueltas (enlaces rotos) y ejecutar sanación automática incremental cuando una nota creada o renombrada satisfaga referencias pendientes, así como marcar automáticamente como enlaces rotos las referencias entrantes hacia una nota que sea eliminada o renombrada a otra ubicación.
- **FR-007**: El módulo `graph/` DEBE exponer consultas inmediatas y deterministas (sin duplicados y ordenadas de forma estable) para obtener la lista de backlinks de una nota, la lista de enlaces rotos salientes de una nota y el snapshot global o local `VaultGraphSnapshot` mediante `snapshot(&self, query: &GraphQuery)`, unificando nodos de nota (`kind: "note"`, `id = ruta normalizada`, `label = nombre base sin .md`) y nodos virtuales de etiqueta (`kind: "tag"`, `id = "tag:<nombre>"`, `label = "#<nombre>"`), conectados mediante aristas `kind: "wikilink"` (solo destinos resueltos existentes con `source != target`; enlaces rotos y auto-enlaces se omiten del snapshot) y aristas `kind: "tag"` (`source = ruta_nota`, `target = "tag:<nombre>"`), eliminando nodos de etiqueta huérfanos cuando su grado llega a 0. En modo local (`center_path: Some(path)`), DEBE aplicar BFS no dirigido hasta `depth` saltos (siguiendo enlaces salientes, backlinks y aristas `tag` cuando `include_tags` es `true`), devolviendo solo el nodo central si `depth == 0` y un snapshot vacío si `center_path` no existe; en todos los snapshots, `GraphNode.degree` DEBE contar el total de aristas incidentes presentes en el snapshot devuelto, ordenando `nodes` por `id` ascendente y `edges` por `(source, target, kind)` ascendente.
- **FR-008**: El módulo `search/` DEBE indexar en memoria RAM únicamente los metadatos de ruta, título, etiquetas (`tags`), propiedades clave-valor (`properties`) y representación liviana de texto plano necesaria para búsqueda y extracción de fragmentos (*snippets*), quedando ESTRICTAMENTE PROHIBIDO almacenar HTML renderizado en el índice.
- **FR-009**: El módulo `search/` DEBE normalizar tanto documentos indexados como consultas de usuario de forma insensible a mayúsculas/minúsculas y a tildes/diacríticos (por ejemplo, equiparando vocales acentuadas y diéresis con su letra base en búsquedas), admitiendo filtros estructurados `#tag` y `prop:valor` (incluyendo valores entrecomillados `prop:"valor con espacios"`) combinables mediante lógica conjuntiva (`AND`) con términos de texto libre. `#tag` DEBE exigir coincidencia exacta normalizada; `prop:valor` DEBE exigir clave exacta normalizada y coincidencia normalizada exacta para `PropertyValue::Bool`/`Number` o de subcadena para `PropertyValue::String` y elementos de `PropertyValue::List`. En consultas compuestas únicamente por filtros (sin texto libre), DEBE asignar un puntaje base positivo determinista y construir el `snippet` desde el inicio del cuerpo preservando texto legible.
- **FR-010**: El módulo `search/` DEBE soportar hidratación inicial masiva al abrir una bóveda (limpiando todo estado previo, incluidos tags y propiedades) y operaciones incrementales por nota individual (insertar, actualizar contenido, eliminar y renombrar ruta) sin reindexar las demás notas de la bóveda. `upsert_note` DEBE preservar los `tags` y `properties` previos de esa ruta hasta que `upsert_note_metadata` los reemplace explícitamente (normalizando tags defensivamente mediante plegado insensible a mayúsculas y tildes preservando `ñ`, sin `#` inicial, sin vacíos ni duplicados); `rename_note` DEBE migrarlos a `new_path`; y `remove_note` DEBE eliminarlos junto con la entrada de la nota.
- **FR-011**: El módulo `search/` DEBE responder consultas devolviendo una colección ordenada de `SearchHit` (ruta relativa, título, fragmento de contexto alrededor del hallazgo y puntaje numérico), asignando mayor peso de relevancia a las coincidencias presentes en el título que a las coincidencias presentes únicamente en el cuerpo, con desempate determinista por ruta relativa.
- **FR-012**: Ninguna operación de hidratación, actualización incremental, recorte de fragmentos Unicode o consulta en `graph/` o `search/` PUEDE producir un cierre abrupto (`panic`), incluso ante consultas vacías, notas sin enlaces, eliminaciones de rutas inexistentes o caracteres especiales.
- **FR-013**: Ambos módulos DEBEN incluir pruebas unitarias exhaustivas de transiciones de estado (creación, edición con remoción de enlaces, renombrado, eliminación, sanación/ruptura de enlaces, relevancia título vs. cuerpo, normalización de tildes) y pruebas automatizadas de rendimiento y consistencia sobre bóvedas sintéticas en RAM de al menos 1.000 notas.

### Key Entities *(include if feature involves data)*

- **Nodo de Nota en Grafo**: Representa la identidad de una nota existente dentro de la bóveda abierta mediante su ruta relativa normalizada, asociada a su conjunto actual de destinos salientes válidos, referencias salientes rotas y conjunto de rutas origen que enlazan hacia ella (backlinks).
- **Referencia Pendiente / Enlace Roto**: Representa una mención saliente desde una nota existente cuyo destino aún no corresponde a ninguna nota activa del grafo; permanece registrada para reportarse en la nota origen y para vincularse automáticamente en cuanto aparezca una nota coincidente.
- **Nodo de Etiqueta en Grafo (`tag:<nombre>`)**: Nodo virtual de tipo `"tag"` conectado bidireccionalmente con las notas que contienen dicha etiqueta; se crea incrementalmente al aparecer en al menos una nota y se elimina automáticamente cuando ninguna nota activa lo referencia.
- **Entrada Liviana de Búsqueda**: Representación compacta en memoria de una nota individual que conserva su ruta relativa, título, etiquetas, pares normalizados de propiedades y texto plano depurado para evaluación léxica normalizada (sin mayúsculas ni tildes) y generación segura de fragmentos de contexto, libre de HTML.
- **`SearchHit` (Resultado Clasificado de Búsqueda)**: Resultado entregado ante una consulta que combina ruta relativa, título visible, fragmento acotado de texto alrededor de la coincidencia y puntaje numérico que refleja prioridad de título y densidad/presencia de coincidencias.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En una bóveda sintética de 1.000 notas con al menos 5.000 enlaces internos y contenido textual promedio de 500 palabras por nota, la hidratación inicial combinada del grafo y del índice de búsqueda en memoria se completa en menos de 250 milisegundos.
- **SC-002**: En una bóveda hidratada de 1.000+ notas, las consultas de backlinks, enlaces rotos y búsqueda de texto devuelven resultados ordenados en menos de 15 milisegundos, y cada actualización incremental de una nota individual (crear, editar, renombrar o eliminar) finaliza en menos de 5 milisegundos sin reindexar el resto de la bóveda.
- **SC-003**: Tras ejecutar secuencias de al menos 200 mutaciones incrementales mixtas (creación, edición, renombrado y eliminación), el 100 % de los backlinks, enlaces rotos y resultados de búsqueda coinciden exactamente con los obtenidos al reconstruir ambos índices desde cero, registrando 0 backlinks fantasma y 100 % de efectividad en sanación automática de enlaces rotos.
- **SC-004**: El 100 % de las consultas de prueba con variaciones de mayúsculas/minúsculas y presencia/ausencia de tildes recuperan las notas equivalentes esperadas, ubicando siempre las coincidencias de título por encima de las coincidencias exclusivas de cuerpo en igualdad de términos buscados.
- **SC-005**: La huella residente en memoria de ambos índices para una bóveda de 1.000 notas se mantiene por debajo de 25 MB de RAM y almacena 0 bytes de HTML renderizado.
- **SC-006**: La verificación estructural y de pruebas confirma 0 referencias cruzadas entre los módulos de grafo y búsqueda, 0 accesos a sistema de archivos o red, y 0 cierres abruptos ante entradas borde o recortes de fragmentos Unicode multibyte.

## Assumptions

- La extracción previa de referencias `[[wikilinks]]` desde el texto Markdown y la conversión a texto plano indexable (o entrega del texto fuente Markdown depurado) son coordinadas por `VaultService` antes de invocar `LinkGraph` y `SearchIndex`, de modo que ni `graph/` ni `search/` necesitan importar `parser/` o `renderer/`.
- Para permitir la sanación automática de enlaces rotos en `graph/` sin acoplarse a `parser/`, cada nodo/actualización entregada a `LinkGraph` provee las claves normalizadas de destino (sin sensibilidad a mayúsculas ni extensión `.md`, siguiendo la misma regla determinista del dominio) para que `graph/` vincule referencias pendientes con nuevas notas creadas o renombradas.
- En consultas de búsqueda con múltiples palabras separadas por espacios, se priorizan documentos que contengan todos los términos buscados (lógica conjuntiva `AND` por defecto para precisión en bóvedas grandes), sumando mayor puntaje por coincidencias en el título que en el cuerpo.
- El fragmento de contexto (*snippet*) en `SearchHit` muestra una ventana acotada y legible alrededor de la primera coincidencia relevante en el cuerpo (por ejemplo, ~120–160 caracteres con elipsis cuando se trunca), o el inicio del cuerpo si la coincidencia ocurrió únicamente en el título.
