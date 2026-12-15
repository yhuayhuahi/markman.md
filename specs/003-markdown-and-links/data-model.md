# Data Model: 003-markdown-and-links (v2.0)

`crates/vault_core/src/domain.rs` permanece congelado (v2.0 ya incorporó `PropertyValue`, `extract_properties` y `extract_tags`). Este documento detalla las entidades de dominio consumidas y los tipos internos puros de `parser/` y `renderer/`.

## Entidades de `domain.rs` (congeladas)

### `PropertyValue`
Enum serializable que representa un valor de metadato en frontmatter YAML:
- `String(String)` — texto escalar u objeto anidado serializado en formato compacto.
- `Number(f64)` — entero o decimal finito.
- `Bool(bool)` — `true` / `false`.
- `List(Vec<String>)` — lista homogénea o heterogénea coaccionada a cadenas.

### `WikiLinkParser` (trait)
- `extract_wikilinks(&self, markdown: &str) -> Vec<String>`
- `resolve_wikilink(&self, target: &str, existing_paths: &[String]) -> Option<String>`
- `extract_properties(&self, markdown: &str) -> BTreeMap<String, PropertyValue>`
- `extract_tags(&self, markdown: &str) -> Vec<String>`

### `MarkdownRenderer` (trait)
- `render_html(&self, markdown: &str, existing_paths: &[String]) -> String`

---

## Tipos internos (`parser/` y `renderer/`)

### `WikiLinkRef` (`parser/syntax.rs` y espejo `renderer/syntax.rs`)
| Campo | Tipo | Regla de validación |
|---|---|---|
| `target` | `String` | Recortado, no vacío, sin `[`, `]` ni salto de línea; no puede reducirse solo a `.md` |
| `section` | `Option<String>` | Texto tras `#`; vacío equivale a `None` |
| `alias` | `Option<String>` | Texto tras `\|`; vacío equivale a `None` |

### `Catalog` (`parser/syntax.rs` y espejo `renderer/syntax.rs`)
Índice efímero (sin estado global) construido por llamada a partir de `existing_paths: &[String]`:
- Mapeo de ruta normalizada completa (NFC/minúsculas, `/` como separador, sin `.md`) → ruta canónica.
- Mapeo de nombre de archivo normalizado → ruta canónica ganadora (raíz primero; luego ruta normalizada menor lexicográficamente).

### `FrontmatterSplit` (`parser/syntax.rs` y espejo `renderer/syntax.rs`)
Resultado puro de `strip_frontmatter(markdown: &str)`:
| Campo | Tipo | Regla |
|---|---|---|
| `frontmatter` | `Option<&str>` | Contenido interno entre `---` en línea 1 y cierre `---` o `...`; `None` si no hay apertura en línea 1 o falta cierre |
| `body` | `&str` | Resto del documento tras el delimitador de cierre (o el documento completo si `frontmatter` es `None`) |
| `body_offset` | `usize` | Desplazamiento en bytes donde inicia `body` |

### `MathSpan` (`renderer/extensions.rs`)
| Campo | Tipo | Regla |
|---|---|---|
| `range` | `Range<usize>` | Rango en bytes sobre el cuerpo Markdown fuera de código/HTML |
| `kind` | `MathKind` | `Inline` (`$...$`) o `Block` (`$$...$$`) |
| `content` | `String` | Contenido LaTeX recortado (sin procesado Markdown interno) |

### `CalloutKind` (`renderer/extensions.rs`)
Enum cerrado con 5 variantes válidas (insensible a mayúsculas en entrada, minúsculas en salida):
- `Note` (`note`, título por defecto `"Note"`)
- `Tip` (`tip`, título por defecto `"Tip"`)
- `Important` (`important`, título por defecto `"Important"`)
- `Warning` (`warning`, título por defecto `"Warning"`)
- `Caution` (`caution`, título por defecto `"Caution"`)

### `TokenClass` (`renderer/highlight.rs`)
Clasificación léxica emitida como `<span class="tok-*">`:
- `tok-keyword`, `tok-string`, `tok-comment`, `tok-number`, `tok-type`, `tok-fn`, `tok-operator`.
- Lenguajes soportados: `rust`/`rs`, `ts`/`typescript`/`js`/`javascript`, `python`/`py`, `json`, `toml`, `yaml`/`yml`, `bash`/`sh`, `sql`, `html`/`xml`, `css`, `c`/`cpp`/`go`/`java`.
- Bloque especial `mermaid` (`` ```mermaid `` y `~~~mermaid`): omitido del resaltador léxico, marcado con `data-diagram="mermaid"`.
