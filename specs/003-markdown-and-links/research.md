# Research: 003-markdown-and-links (v2.0)

## 1. Analizador Markdown
- **Decision**: Mantener `pulldown-cmark` (`0.13.6`, solo feature `html`).
- **Rationale**: Rust puro, iterador de eventos con rangos de byte (`into_offset_iter`) que permite excluir bloques de código y HTML crudo de forma lineal; soporta tablas, listas de tareas y tachado sin dependencias adicionales.
- **Alternatives**: `comrak` (más pesado y con soporte de wikilinks incompatible con las reglas propias de la spec).

## 2. Sanitizador HTML
- **Decision**: Mantener `ammonia` (`4.2.6`) con política de lista blanca estricta ampliada únicamente para los atributos y clases v2.0 (`data-lang`, `data-diagram`, `data-math`, `data-callout`, `<span class="tok-*">`, `<span class="mm-math mm-math-inline">`, `<div class="mm-math mm-math-block">`, `<div class="mm-callout mm-callout-*">`, `<div class="mm-callout-title">`, `<div class="mm-callout-body">`).
- **Rationale**: Basado en `html5ever`, garantiza mitigación XSS incluso al introducir bloques enriquecidos (resaltado, matemáticas, callouts y diagramas). Cualquier atributo o clase fuera de la lista blanca (incluyendo `onclick`, `javascript:`, `style` arbitrario o clases no autorizadas) es eliminado automáticamente.
- **Alternatives**: Filtrado manual con expresiones regulares (frágil ante mutaciones HTML y vectores XSS).

## 3. Detección y resolución de wikilinks
- **Decision**: Mantener el escáner propio en `syntax.rs` (espejo idéntico en `parser/syntax.rs` y `renderer/syntax.rs`, validado por `tests/wikilink_parity.rs`), excluyendo frontmatter cerrado, código y HTML crudo. Antes de renderizar, cada enlace se sustituye por un marcador en el Private Use Area (`\u{E000}...\u{E001}`).
- **Rationale**: Evita romper tablas con `[[a|b]]`, mantiene complejidad lineal y respeta Zero-Collision sin que `parser/` y `renderer/` se importen mutuamente.
- **Alternatives**: `ENABLE_WIKILINKS` de `pulldown-cmark` (reglas distintas).

## 4. Frontmatter YAML (`extract_properties` y strip en renderizado)
- **Decision**: Implementar un analizador YAML ligero en Rust puro dentro de `parser/frontmatter.rs`, y compartir la detección de delimitadores (`strip_frontmatter`) en `syntax.rs` (espejo en `parser/` y `renderer/`).
- **Rationale**:
  - Cero nuevas dependencias en `Cargo.toml` (compilación 100 % offline y tiempo de compilación mínimo).
  - Control exacto de las reglas clarificadas (`FR-008a`): solo se reconoce si comienza en la línea 1 con `---` y cierra con `---` o `...`; un bloque sin cierre se trata como Markdown normal; YAML inválido devuelve `BTreeMap::new()` sin `panic!`; claves `null` se omiten; listas heterogéneas se coaccionan a `PropertyValue::List(Vec<String>)`; objetos anidados se serializan como `PropertyValue::String` compacto.
  - Garantiza paridad entre lo que `parser/` interpreta como frontmatter y lo que `renderer/` oculta del HTML.
- **Alternatives**: Añadir `serde_yaml` / `serde_yml` (crate deprecado o nueva dependencia de red/compilación que además requiere post-procesado manual para coerción de tipos a `PropertyValue`).

## 5. Extracción de etiquetas `#tag` (`extract_tags`)
- **Decision**: Escáner lineal en `parser/tags.rs` que reutiliza los rangos excluidos (código en línea, bloques de código, HTML crudo) de `syntax.rs` y combina los tags del cuerpo con los declarados en `tags` / `tag` del frontmatter.
- **Rationale**: Garantiza que `#tag` dentro de código, URLs (`https://...#ancla`), palabras (`foo#bar`) o números puros (`#123`) nunca se extraigan, mientras soporta etiquetas Unicode y jerárquicas (`#proyecto/rust_2`), normalizadas a minúsculas sin `#`, deduplicadas y ordenadas lexicográficamente.
- **Alternatives**: Expresión regular global (incapaz de respetar los límites exactos de código/HTML de CommonMark sin re-parsear).

## 6. Resaltado de sintaxis de código y bloques `mermaid`
- **Decision**: Lexer propio ligero en Rust puro (`renderer/highlight.rs`) para lenguajes principales (`rust`/`rs`, `ts`/`typescript`/`js`/`javascript`, `python`/`py`, `json`, `toml`, `yaml`/`yml`, `bash`/`sh`, `sql`, `html`/`xml`, `css`, `c`/`cpp`/`go`/`java`), emitiendo `<span class="tok-*">` (`tok-keyword`, `tok-string`, `tok-comment`, `tok-number`, `tok-type`, `tok-fn`, `tok-operator`) y escapando el código fuente; detección especial de `mermaid` (en `` ```mermaid `` y `~~~mermaid`) que emite `data-diagram="mermaid"` sin `tok-*`.
- **Rationale**: Cero dependencias pesadas, rendimiento sub-milisegundo (cumple con holgura `< 50 ms` para 10.000 palabras) y salida HTML determinista consumible directamente por los temas JSON de `005-frontend-ui`.
- **Alternatives**: `syntect` (añade megabytes de gramáticas y dependencias externas) o resaltado solo en frontend JS (incumple `FR-008` de emisión en el núcleo puro Rust).

## 7. Expresiones matemáticas (`$...$` y `$$...$$`) y Callouts (`> [!TIPO]`)
- **Decision**:
  - **Matemáticas**: Escáner previo/integrado sobre texto fuera de código/HTML que sustituye bloques `$$...$$` y expresiones en línea `$...$` válidas (sin espacio inmediato tras `$` inicial ni antes de `$` final, y sin dígito tras `$` final para evitar `$10 y $20`) por marcadores protegidos que se expanden a `<div class="mm-math mm-math-block" data-math="block">` y `<span class="mm-math mm-math-inline" data-math="inline">` con contenido LaTeX escapado y sin procesado Markdown interno.
  - **Callouts**: Transformación en el flujo de eventos de `pulldown-cmark` al detectar un `Tag::BlockQuote` cuyo primer párrafo comienza con `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` o `[!CAUTION]` (insensible a mayúsculas), con título opcional en la misma línea. Emite `<div class="mm-callout mm-callout-<tipo>" data-callout="<tipo>"><div class="mm-callout-title">...</div><div class="mm-callout-body">...</div></div>`. Marcadores desconocidos caen en `<blockquote>` estándar.
- **Rationale**: Mantiene un único paso determinista en `renderer/`, evita procesar Markdown dentro de LaTeX y permite estilizado temático completo en `005-frontend-ui` sin comprometer la sanitización de `ammonia`.
- **Alternatives**: `ENABLE_MATH` de `pulldown-cmark` (no restringe heurísticas monetarias `$10 y $20` ni produce la estructura `mm-math` con atributos `data-math` de forma uniforme).
