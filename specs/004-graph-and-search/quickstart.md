# Quickstart & Validation Guide: 004-graph-and-search

## Requisitos previos

- Toolchain Rust instalado localmente (sin necesidad de acceso a red).
- Trabajar desde la raíz del repositorio: `/home/tooboe/Documentos/AcademicProjects/markman.md`.

## Escenarios de validación

### 1. Pruebas unitarias de `graph/` y `search/`
Verifica backlinks, sanación de enlaces rotos, grafo unificado global/local (`GraphQuery`), purga de nodos `tag` huérfanos, búsqueda insensible a mayúsculas/tildes, filtros `#tag` y `prop:valor`, y paridad frente a reconstrucción desde cero tras ≥200 mutaciones mixtas:

```bash
cargo test -p vault_core --lib --offline -- graph
cargo test -p vault_core --lib --offline -- search
```

**Resultado esperado**: Todas las pruebas en `graph::tests` y `search::tests` pasan con 0 fallos y 0 `panic!`.

### 2. Paridad de resolución de wikilinks (`parser/` vs `graph/`)
Confirma que `graph/` respeta exactamente las mismas reglas de resolución que `parser/` sin importarlo (Principio II *Zero-Collision*):

```bash
cargo test -p vault_core --test link_resolution_parity --offline
```

**Resultado esperado**: 100 % de casos de paridad en verde.

### 3. Benchmark de rendimiento y huella de memoria (1.000 notas)
Valida SC-001 (< 250 ms hidratación), SC-002 (< 15 ms consulta, < 5 ms actualización incremental) y SC-005 (< 25 MB RAM, 0 HTML):

```bash
cargo test -p vault_core --release --test index_memory --offline -- --nocapture
```

**Resultado esperado**: Hidratación < 250 ms, consultas < 15 ms, mutaciones incrementales < 5 ms y huella de memoria < 25 MB.

### 4. Suite completa y verificación de lint / *Zero-Collision*
Ejecuta toda la suite de `vault_core` y Clippy estricto:

```bash
cargo test -p vault_core --offline
cargo clippy -p vault_core --all-targets --offline -- -D warnings
```

Verificación estática de aislamiento *Zero-Collision* (debe devolver 0 coincidencias):

```bash
grep -rnE "crate::(storage|parser|renderer|service|search)" crates/vault_core/src/graph/
grep -rnE "crate::(storage|parser|renderer|service|graph)" crates/vault_core/src/search/
```

**Resultado esperado**: 0 errores, 0 warnings de Clippy y 0 importaciones prohibidas.

## Referencias

- Especificación funcional: [spec.md](./spec.md)
- Modelo de datos y transiciones: [data-model.md](./data-model.md)
- Contratos públicos: [contracts/graph-and-search-api.md](./contracts/graph-and-search-api.md)
