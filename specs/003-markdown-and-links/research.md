# Research: 003-markdown-and-links

## Analizador Markdown
- **Decision**: `pulldown-cmark`.
- **Rationale**: Rust puro, iterador de eventos con posiciones de byte (permite excluir código), tablas, tareas y tachado.
- **Alternatives**: `comrak` (más pesado); su soporte de wikilinks no cubre las reglas de la spec.

## Sanitizador
- **Decision**: `ammonia`, lista blanca.
- **Rationale**: basado en html5ever; más fiable que filtrar con expresiones regulares.

## Detección de wikilinks
- **Decision**: escáner propio sobre el fuente, excluyendo rangos de código y HTML crudo que reporta `pulldown-cmark`. Antes de renderizar, cada enlace se sustituye por un marcador.
- **Rationale**: así `[[a|b]]` no rompe las celdas de una tabla y el escáner es lineal.
- **Alternatives**: `ENABLE_WIKILINKS` de `pulldown-cmark` (reglas distintas y no comparte la lógica del parser).

## Resolución
- Se normalizan espacios, mayúsculas, `\` y `.md`.
- Con carpeta: coincidencia de ruta completa. Sin carpeta: raíz primero, luego la ruta normalizada menor en orden lexicográfico.
