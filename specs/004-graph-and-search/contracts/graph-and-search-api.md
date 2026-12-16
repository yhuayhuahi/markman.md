# API Contracts: `LinkGraph` & `SearchIndex` (004-graph-and-search)

**Source of Truth**: `crates/vault_core/src/domain.rs` (congelado; no modificar).

## 1. `LinkGraph` Contract (`MemoryLinkGraph`)

```rust
pub trait LinkGraph {
    fn hydrate(&mut self, notes_links: Vec<(String, Vec<String>)>, existing_paths: &[String]);
    fn upsert_note(&mut self, path: &str, targets: &[String], existing_paths: &[String]);
    fn remove_note(&mut self, path: &str);
    fn rename_note(&mut self, old_path: &str, new_path: &str);
    fn backlinks_for(&self, path: &str) -> Vec<String>;
    fn broken_links_for(&self, path: &str) -> Vec<String>;
    fn upsert_note_tags(&mut self, path: &str, tags: &[String]);
    fn snapshot(&self, query: &GraphQuery) -> VaultGraphSnapshot;
}
```

### Garantías conductuales

- `hydrate`: limpia 100 % del estado anterior (notas, enlaces, backlinks y etiquetas) antes de poblar la nueva bóveda.
- `upsert_note`: actualiza solo los enlaces salientes de `path` (eliminando aristas obsoletas) y preserva las etiquetas previamente registradas para `path`.
- `upsert_note_tags`: normaliza cada etiqueta (trim, elimina `#` iniciales, minúsculas, descarta vacías y duplicadas), reemplaza las etiquetas de `path` y elimina inmediatamente cualquier nodo `tag` que quede con grado 0.
- `rename_note`: migra enlaces salientes y etiquetas de `old_path` a `new_path`; las referencias entrantes hacia `old_path` pasan a rotos y las pendientes coincidentes con `new_path` sanan automáticamente. Si `old_path` no existe, es no-op sin `panic!`.
- `remove_note`: elimina `path`, sus enlaces salientes y sus etiquetas (purgando tags huérfanos). Si `path` no existe, es no-op sin `panic!`.
- `backlinks_for` / `broken_links_for`: devuelven listas sin duplicados, ordenadas alfabéticamente de forma determinista y sin incluir auto-enlaces en `backlinks_for`.
- `snapshot(&GraphQuery)`:
  - `center_path: None`: grafo global de todas las notas activas (y tags activos con grado ≥ 1 si `include_tags == true`).
  - `center_path: Some(path)`: si `path` no es una nota activa devuelve `VaultGraphSnapshot::default()`; si existe, ejecuta BFS no dirigido hasta `depth` saltos sobre enlaces resueltos (y aristas `tag` si `include_tags == true`). Con `depth == 0` incluye solo el nodo central.
  - Omite enlaces rotos (destinos inexistentes) y auto-enlaces (`source == target`).
  - Nodos `Note`: `id = path`, `label = basename sin .md`. Nodos `Tag`: `id = "tag:<nombre>"`, `label = "#<nombre>"`. Aristas `Tag`: `source = note_path`, `target = "tag:<nombre>"`.
  - `GraphNode.degree` cuenta aristas incidentes dentro del snapshot devuelto.
  - `nodes` ordenados por `id` ascendente; `edges` ordenadas por `(source, target, kind)` con `Tag < Wikilink`.

---

## 2. `SearchIndex` Contract (`MemorySearchIndex`)

```rust
pub trait SearchIndex {
    fn hydrate(&mut self, notes: Vec<(String, String, String)>);
    fn upsert_note(&mut self, path: &str, title: &str, plain_content: &str);
    fn remove_note(&mut self, path: &str);
    fn rename_note(&mut self, old_path: &str, new_path: &str, new_title: &str);
    fn search(&self, query: &str) -> Vec<SearchHit>;
    fn upsert_note_metadata(
        &mut self,
        path: &str,
        tags: &[String],
        properties: &BTreeMap<String, PropertyValue>,
    );
}
```

### Garantías conductuales

- `hydrate`: limpia 100 % de las entradas léxicas y metadatos previos antes de indexar.
- `upsert_note`: inserta o actualiza texto plano y título de `path` preservando los metadatos (`tags` y `properties`) ya asociados a `path`. Nunca almacena HTML.
- `upsert_note_metadata`: normaliza y reemplaza `tags` (sin `#`, minúsculas, sin tildes, únicos, no vacíos) y `properties` de `path` (independiente de si `upsert_note` se llamó antes o después).
- `rename_note`: migra tanto la entrada textual (actualizando `new_title`) como los metadatos de `old_path` a `new_path`. Si `old_path` no existe, es no-op sin `panic!`.
- `remove_note`: elimina tanto la entrada textual como los metadatos de `path`.
- `search(query)`:
  - Vacía o solo espacios → `Vec::new()`.
  - Admite `#tag`, `prop:valor`, `prop:"valor con espacios"` y términos de texto libre combinados con `AND`, insensibles a mayúsculas y tildes (conservando `ñ`).
  - `SearchHit` ordenados por `score` descendente y empate por `path` ascendente.
  - Consultas solo de filtros devuelven `score > 0.0` determinista y `snippet` desde el inicio del cuerpo con corte UTF-8 seguro.
  - Cero `panic!` ante comillas sin cerrar, símbolos aislados (`#`, `:`, `""`) o caracteres multibyte/emojis.
