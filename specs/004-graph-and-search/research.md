# Research & Design Decisions: 004-graph-and-search

**Date**: 2026-12-15  
**Feature**: `004-graph-and-search`

## 1. Índice bidireccional de etiquetas y purga de huérfanos en `MemoryLinkGraph`

- **Decision**: Mantener dos mapas ligeros en `MemoryLinkGraph`: `note_tags: HashMap<String, BTreeSet<String>>` (ruta de nota → conjunto normalizado de tags sin `#`) y `tag_notes: HashMap<String, BTreeSet<String>>` (tag normalizado → rutas que lo referencian). Al actualizar o eliminar los tags de una nota, se remueve la nota de los conjuntos anteriores en `tag_notes` y, si un conjunto queda vacío, se elimina inmediatamente la clave del tag.
- **Rationale**: Garantiza complejidad `O(t)` por actualización incremental (donde `t` es el número de tags de la nota, típicamente < 10), cero nodos `tag` huérfanos por invariante estructural, y permite preservar tags en `upsert_note`, migrarlos en `rename_note` y purgarlos en `remove_note` / `hydrate` sin recalcular la bóveda.
- **Alternatives considered**:
  - Reconstruir `tag_notes` desde cero en cada `snapshot()`: más simple pero escala peor en consultas frecuentes y no mantiene el invariante incremental en `O(t)`.

## 2. Recorrido BFS local, orden determinista y cálculo de `degree` en `LinkGraph::snapshot`

- **Decision**: Construir el conjunto de aristas activas resueltas (`wikilink` hacia notas existentes en `self.paths`, más `tag` desde notas existentes hacia `tag:<nombre>` si `query.include_tags` es `true`) deduplicado en `BTreeSet`.
  - En modo global (`center_path: None`), se incluyen todas las notas activas en `self.paths` y, si `include_tags`, todos los tags referenciados por al menos una nota activa.
  - En modo local (`center_path: Some(center)`), si `!self.paths.contains(center)` se devuelve `VaultGraphSnapshot::default()`; en caso contrario se ejecuta un BFS no dirigido desde `center` hasta `query.depth` saltos sobre la adyacencia de las aristas activas (con `depth == 0` se incluye únicamente el nodo central). Se retienen únicamente los nodos visitados y las aristas cuyos dos extremos pertenezcan al conjunto visitado.
  - `GraphNode.degree` se calcula sumando las incidencias de cada arista incluida en el snapshot devuelto (cada arista `u -> v` suma 1 a `u` y 1 a `v`).
  - Los nodos se ordenan por `id` ascendente y las aristas por `(source, target, kind_rank)` con `GraphEdgeKind::Tag < GraphEdgeKind::Wikilink` (orden alfabético `"tag"` < `"wikilink"`).
- **Rationale**: El BFS no dirigido con conjunto `visited` garantiza terminación en `O(V + E)` ante ciclos y auto-enlaces, satisface `depth == 0` y `center_path` inexistente sin `panic!`, y mantiene consistencia exacta entre los nodos/aristas renderizados y sus grados.
- **Alternatives considered**:
  - Recorrido solo saliente: omitiría backlinks entrantes hacia la nota central, rompiendo el caso de uso de grafo local.
  - Calcular `degree` global sobre un snapshot local: generaría discrepancia visual entre el tamaño del nodo y las aristas visibles en el grafo local.

## 3. Separación de `metadata` y `notes` en `MemorySearchIndex`

- **Decision**: Almacenar los metadatos normalizados (`NoteMetadata { tags: BTreeSet<String>, properties: BTreeMap<String, FoldedProperty> }`) en un mapa separado `metadata: HashMap<String, NoteMetadata>` dentro de `MemorySearchIndex`, independiente de `notes: BTreeMap<String, Entry>`.
- **Rationale**: Resuelve de forma limpia e independiente del orden la regla de ciclo de vida: `upsert_note` actualiza únicamente `notes` preservando `metadata`; `upsert_note_metadata` reemplaza `metadata` incluso si llega antes o después de `upsert_note`; `rename_note` migra la entrada en ambos mapas; `remove_note` borra de ambos mapas; y `hydrate` limpia ambos mapas antes de poblar las notas.
- **Alternatives considered**:
  - Embeber `tags` y `properties` directamente dentro de `Entry`: obligaría a copiar metadatos antiguos manualmente en `upsert_note` y perdería metadatos si `upsert_note_metadata` llegara antes de `upsert_note`.

## 4. Parser tolerante de consultas mixtas (`#tag`, `prop:valor`, comillas y texto libre)

- **Decision**: Implementar un tokenizador lineal de una sola pasada sobre la cadena `query` que:
  1. Separa tokens por espacios respetando comillas dobles en valores de propiedad (`prop:"valor con espacios"`). Si una comilla no se cierra, consume el resto de la cadena sin `panic!`.
  2. Clasifica cada token:
     - `#<nombre>` (con nombre no vacío tras quitar `#` iniciales) → filtro de etiqueta (normalizado con `fold`).
     - `<clave>:<valor>` (con clave y valor no vacíos; si `<valor>` está entrecomillado se retiran las comillas externas) → filtro de propiedad `(fold(clave), fold(valor))`.
     - Resto → término de texto libre (`fold(token)`), descartando vacíos.
  3. Evalúa todos los filtros y términos con lógica conjuntiva (`AND`).
     - `#tag`: coincidencia exacta en `meta.tags`.
     - `prop:valor`: clave exacta en `meta.properties`; `Bool` compara contra `"true"`/`"false"`; `Number` compara por igualdad numérica (`f64`) o representación textual normalizada; `String` usa `contains` normalizado; `List` comprueba si algún elemento cumple `contains` normalizado.
  4. Para consultas compuestas solo por filtros (sin términos de texto libre), asigna puntaje base determinista (`1.0`) y genera el `snippet` desde el inicio del cuerpo (`excerpt(&entry.body, 0)`).
- **Rationale**: Cero dependencias nuevas (no requiere regex ni parsers pesados), cero posibilidades de `panic!`, soporta tildes y `ñ` reutilizando la función `fold` existente, y mantiene la evaluación en microsegundos por nota.
- **Alternatives considered**:
  - Usar `regex` para parsear consultas: añadiría una dependencia innecesaria a `Cargo.toml` y mayor costo de compilación/RAM.
  - Exigir coincidencia exacta en `String` y `List`: dificultaría búsquedas parciales en propiedades textuales como `autor:ana` o `proyecto:markman`.
