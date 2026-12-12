# Data Model: 003-markdown-and-links

Tipos internos de cada módulo; `domain.rs` no cambia.

## WikiLinkRef
| Campo | Tipo | Regla |
|---|---|---|
| `target` | `String` | recortado, no vacío, sin `[`, `]` ni salto de línea |
| `section` | `Option<String>` | texto tras `#`; vacío = `None` |
| `alias` | `Option<String>` | texto tras `\|`; vacío = `None` |

## Catalog
Índice efímero de las rutas recibidas en una llamada: ruta normalizada completa y nombre de archivo → ruta canónica.
