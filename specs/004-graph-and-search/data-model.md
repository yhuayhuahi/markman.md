# Data Model: Grafo de Enlaces e Índice de Búsqueda en Memoria (004-graph-and-search)

**Date**: 2026-12-15  
**Feature**: `004-graph-and-search`

## 1. `MemoryLinkGraph` (`crates/vault_core/src/graph/mod.rs`)

### Entidades en memoria

| Campo | Tipo | Propósito |
|-------|------|-----------|
| `paths` | `HashSet<String>` | Conjunto de rutas relativas normalizadas de todas las notas activas de la bóveda. |
| `by_key` | `HashMap<String, BTreeSet<String>>` | Índice de resolución por ruta normalizada sin `.md` (insensible a mayúsculas). |
| `by_name` | `HashMap<String, BTreeSet<(String, String)>>` | Índice de resolución por nombre base (`stem`) para wikilinks cortos, desempate determinista por ruta normalizada ascendente. |
| `outgoing` | `HashMap<String, Vec<Target>>` | Referencias salientes (`raw`, `key`) de cada nota, resueltas o rotas. |
| `referrers` | `HashMap<String, BTreeSet<String>>` | Índice inverso clave destino → notas que la referencian (permite backlinks O(1) y sanación automática). |
| `note_tags` | `HashMap<String, BTreeSet<String>>` | Ruta de nota → conjunto normalizado y deduplicado de etiquetas (minúsculas, sin `#` inicial, no vacías). |
| `tag_notes` | `HashMap<String, BTreeSet<String>>` | Etiqueta normalizada → rutas de notas que la contienen. Sin entradas vacías (invariante anti-huérfanos). |

### Proyección `VaultGraphSnapshot`

- **Nodo de Nota (`GraphNodeKind::Note`)**:
  - `id`: ruta relativa normalizada (p. ej. `"proyectos/Alfa.md"`).
  - `label`: nombre base sin sufijo `.md` preservando mayúsculas originales (p. ej. `"Alfa"`).
  - `kind`: `GraphNodeKind::Note`.
  - `degree`: número de incidencias de aristas presentes en el snapshot devuelto.
- **Nodo de Etiqueta (`GraphNodeKind::Tag`)**:
  - `id`: `"tag:<nombre>"` (p. ej. `"tag:arquitectura"`).
  - `label`: `"#<nombre>"` (p. ej. `"#arquitectura"`).
  - `kind`: `GraphNodeKind::Tag`.
  - `degree`: número de aristas `tag` incidentes en el snapshot devuelto (siempre `>= 1` en modo global; `>= 1` en modo local cuando se alcanza por BFS).
- **Arista (`GraphEdge`)**:
  - `GraphEdgeKind::Wikilink`: `source = ruta_origen`, `target = ruta_destino_resuelta` (solo si el destino existe en `paths` y `source != target`; los enlaces rotos y auto-enlaces se omiten del snapshot para mantener consistencia con `backlinks_for` y `depth == 0`).
  - `GraphEdgeKind::Tag`: `source = ruta_nota`, `target = "tag:<nombre>"` (solo si `query.include_tags == true` y `ruta_nota` existe en `paths`).
- **Orden determinista**:
  - `nodes`: orden ascendente por `node.id`.
  - `edges`: deduplicadas y ordenadas ascendentemente por `(edge.source, edge.target, kind_rank)` donde `Tag < Wikilink`.

### Transiciones de estado (`LinkGraph`)

| Operación | Efecto sobre enlaces | Efecto sobre etiquetas |
|-----------|----------------------|------------------------|
| `hydrate(notes_links, existing_paths)` | Limpia todo estado previo y carga notas/enlaces. | Limpia `note_tags` y `tag_notes` por completo. |
| `upsert_note(path, targets, existing_paths)` | Registra `existing_paths` y `path`; reemplaza `outgoing`/`referrers` de `path` sin backlinks fantasma. | Preserva `note_tags` y `tag_notes` previos de `path`. |
| `upsert_note_tags(path, tags)` | Sin cambios en enlaces wikilink. | Normaliza `tags` (minúsculas, sin `#`, sin vacíos/duplicados), reemplaza los tags de `path` y purga de `tag_notes` cualquier tag cuyo conjunto quede vacío. |
| `rename_note(old_path, new_path)` | Migra `paths`, `by_key`, `by_name`, `outgoing` y `referrers`; rompe referencias entrantes antiguas y sana las coincidentes con `new_path`. | Migra `note_tags[old_path]` a `new_path` y actualiza cada entrada en `tag_notes`. |
| `remove_note(path)` | Elimina `path` y sus salientes; referencias entrantes pasan a ser enlaces rotos automáticamente. | Remueve `note_tags[path]` y purga de `tag_notes` cualquier tag que llegue a grado 0. |

---

## 2. `MemorySearchIndex` (`crates/vault_core/src/search/mod.rs`)

### Entidades en memoria

| Campo / Estructura | Tipo | Propósito |
|--------------------|------|-----------|
| `notes` | `BTreeMap<String, Entry>` | Mapa ordenado por ruta relativa para desempate determinista en búsquedas. |
| `Entry` | `{ title, body, folded_title, folded_body }` | Texto plano y versión normalizada (minúsculas, sin tildes, conservando `ñ`). `0 bytes` de HTML. |
| `metadata` | `HashMap<String, NoteMetadata>` | Metadatos normalizados por ruta, desacoplados del ciclo de vida de `Entry` para orden-independencia. |
| `NoteMetadata` | `{ tags: BTreeSet<String>, properties: BTreeMap<String, FoldedProperty> }` | Etiquetas normalizadas (con `fold`, sin `#`) y propiedades con claves/valores normalizados. |
| `FoldedProperty` | `Bool(bool) \| Number(f64, String) \| String(String) \| List(Vec<String>)` | Representación liviana pre-normalizada de `PropertyValue` para evaluación rápida en consultas. |

### Reglas de validación y coincidencia (`SearchIndex::search`)

1. **Normalización (`fold`)**: ASCII a minúsculas; `ñ`/`Ñ` se preservan como `'ñ'`; otros caracteres Unicode se descomponen en NFD filtrando marcas combinantes y se pasan a minúsculas.
2. **Tokenización de consulta (`ParsedQuery`)**:
   - `#<tag>`: si tras recortar `#` y espacios queda no vacío, agrega `fold(tag)` a `tag_filters`.
   - `<clave>:<valor>` o `<clave>:"<valor con espacios>"`: si clave y valor son no vacíos, agrega `(fold(clave), fold(valor))` a `prop_filters`. Comillas sin cerrar se consumen hasta fin de cadena sin `panic!`.
   - Resto: si tras `fold` queda no vacío, se agrega a `text_terms`.
   - Consulta sin filtros ni términos → `Vec::new()`.
3. **Evaluación conjuntiva (`AND`)**:
   - Todos los `tag_filters` deben existir exactamente en `metadata.tags`.
   - Todos los `prop_filters` `(k, v)` deben existir en `metadata.properties[k]` cumpliendo:
     - `Bool(b)`: `v == "true"` si `b` o `v == "false"` si `!b`.
     - `Number(n, folded_str)`: `v == *folded_str` o `v.parse::<f64>().ok().is_some_and(|p| p == *n)`.
     - `String(s)`: `s.contains(v)`.
     - `List(items)`: algún `item` cumple `item.contains(v)`.
   - Si hay `text_terms`: cada término debe aparecer en `folded_title` o `folded_body`; puntaje = suma de `10.0` (si título) + `1.0 + count * 0.1` (si cuerpo, tope 10 ocurrencias por término).
   - Si no hay `text_terms` (consulta solo de filtros): puntaje base determinista `1.0` y `snippet` desde el inicio del cuerpo (`excerpt(&entry.body, 0)`).
4. **Orden de salida**: `score` descendente (`f32::total_cmp`), empate por `path` ascendente (orden natural de `BTreeMap` preservado por `sort_by` estable).

### Transiciones de estado (`SearchIndex`)

| Operación | Efecto sobre `notes` | Efecto sobre `metadata` |
|-----------|----------------------|-------------------------|
| `hydrate(notes)` | Reemplaza todas las entradas. | Limpia todo el mapa `metadata`. |
| `upsert_note(path, title, plain_content)` | Inserta o reemplaza `Entry`. | Preserva `metadata[path]` intacto. |
| `upsert_note_metadata(path, tags, properties)` | Sin cambios en `notes`. | Normaliza y reemplaza `metadata[path]` (elimina la clave si ambos quedan vacíos). |
| `rename_note(old_path, new_path, new_title)` | Mueve `Entry` a `new_path` y actualiza `title`/`folded_title`. | Migra `metadata[old_path]` a `new_path` si existe. |
| `remove_note(path)` | Elimina `Entry`. | Elimina `metadata[path]`. |
