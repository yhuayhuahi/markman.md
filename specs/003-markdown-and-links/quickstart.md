# Quickstart: 003-markdown-and-links (v2.0)

## Requisitos previos

- Rust toolchain (`edition = "2024"`) con `cargo` disponible en modo offline (`--offline` si no hay red).
- Sin servicios externos ni I/O de disco requeridos (núcleo funcional puro).

## Comandos de validación

```bash
# 1. Suite completa de vault_core (incluye parser, renderer y test de paridad wikilink_parity)
cargo test -p vault_core --offline

# 2. Pruebas enfocadas en parser (wikilinks, frontmatter YAML, #tags)
cargo test -p vault_core parser --offline

# 3. Pruebas enfocadas en renderer (HTML, código, mermaid, matemáticas, callouts, XSS)
cargo test -p vault_core renderer --offline

# 4. Prueba de rendimiento (< 50 ms para 10.000 palabras + 100 enlaces en release)
cargo test -p vault_core --release --lib --offline -- renderer

# 5. Paridad estricta entre parser/syntax.rs y renderer/syntax.rs
cargo test -p vault_core --test wikilink_parity --offline

# 6. Linter estricto (0 warnings)
cargo clippy -p vault_core --all-targets --offline -- -D warnings
```

## Resultados esperados

- **0 fallos** en todas las pruebas unitarias, de paridad y de rendimiento.
- **0 avisos** en `cargo clippy -- -D warnings`.
- Verificación del contrato HTML completo según [contracts/html-output.md](./contracts/html-output.md) y modelo de datos en [data-model.md](./data-model.md):
  - Frontmatter YAML extraído en `BTreeMap<String, PropertyValue>` y omitido del HTML si está cerrado.
  - `#tags` normalizados, deduplicados y ordenados desde cuerpo y frontmatter.
  - Bloques de código resaltados con `<span class="tok-*">`, `mermaid` con `data-diagram="mermaid"`, matemáticas con `mm-math-*`, callouts con `mm-callout-*`, y sanitización XSS intacta.
