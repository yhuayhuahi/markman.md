# Research & Technical Decisions: Almacenamiento y Observador de la Bóveda (v2.0)

**Feature**: `002-vault-storage-watcher`  
**Date**: 2026-12-15  
**Spec**: [spec.md](./spec.md)

## Decision 1: Promoción de `serde_json` a dependencia de producción en `crates/vault_core/Cargo.toml`

- **Decision**: Mover `serde_json = "1"` de `[dev-dependencies]` a `[dependencies]` en `crates/vault_core/Cargo.toml`.
- **Rationale**: `002-vault-storage-watcher` debe serializar y deserializar `.markman/config.json` y `.markman/themes/*.json` directamente desde `crates/vault_core/src/storage/`. `serde_json` ya está resuelto en `Cargo.lock` y disponible en la caché offline, por lo que no introduce dependencias nuevas al workspace ni rompe compilación sin red (`cargo test --offline`).
- **Alternatives considered**:
  - Implementar un parser JSON manual en `storage/`: rechazado por fragilidad, complejidad innecesaria y riesgo de errores de escape UTF-8.
  - Delegar la serialización JSON a `src-tauri/`: rechazado por violar el Principio I (toda persistencia y lógica de dominio pertenece a `vault_core`).

## Decision 2: Reutilización de escritura atómica para `.markman/config.json`

- **Decision**: Reutilizar la función `write_atomically` existente en `crates/vault_core/src/storage/mod.rs` (archivo temporal hermano `.markman-<pid>-<seq>.tmp` → `write_all` → `sync_all` → `rename` → `dir.sync_all()`) para persistir `.markman/config.json`, creando `.markman/` bajo demanda en `save_config`.
- **Rationale**: Garantiza cumplimiento idéntico del Principio IV (Integridad de Datos) y FR-015 tanto para notas `.md` como para la configuración local, evitando corrupción de `config.json` ante cierres abruptos o fallos de energía.
- **Alternatives considered**:
  - `fs::write` directo sobre `.markman/config.json`: rechazado por violar explícitamente el Principio IV y FR-015.

## Decision 3: Confinamiento de `.markman/` y validación estricta de `VaultConfig`

- **Decision**: Implementar helpers dedicados de confinamiento y validación en `crates/vault_core/src/storage/paths.rs` y `crates/vault_core/src/storage/config.rs`:
  1. **Confinamiento de rutas `.markman/`**: Antes de leer o escribir `.markman/`, `.markman/config.json` o `.markman/themes/`, verificar mediante `resolve` / `canonicalize` que ningún componente existente (incluido el propio `.markman/` o `themes/`) sea un enlace simbólico cuyo destino real escape de `vault.root` (en cuyo caso retornar `VaultError::PathTraversal`).
  2. **Validación de `VaultConfig` en `save_config`**:
     - Exigir bóveda abierta (`VaultError::VaultNotOpen`).
     - Validar `daily_notes_folder` y `templates_folder` como rutas relativas de carpeta válidas: rechazar `..`, prefijo `/` o unidad Windows (`C:`) con `VaultError::PathTraversal`; rechazar cadenas vacías, segmentos vacíos o inválidos (caracteres de control, `<>:"|?*`, dispositivos reservados, nombres ocultos que empiecen por `.`, o terminados en espacio/punto) con `VaultError::InvalidName`.
     - Validar `font_size` dentro de `10..=36` (inclusive) y `font_family.trim()` / `theme_id.trim()` no vacíos; si fallan, retornar `VaultError::InvalidName`.
- **Rationale**: Alinea exactamente con las clarificaciones de la sesión 2026-12-15, FR-015, FR-016 y el Principio IV, impidiendo que la configuración de carpetas de notas diarias o plantillas introduzca vectores de *path-traversal* para módulos posteriores (`005`/`006`).
- **Alternatives considered**:
  - Saneamiento silencioso (auto-corregir `font_size` o limpiar `..`): rechazado porque ocultaría errores del consumidor IPC y debilitaría la frontera de seguridad.

## Decision 4: Tolerancia a archivos ausentes/corruptos en `read_config` y `list_themes`

- **Decision**:
  - `read_config(&self)`: requiere bóveda abierta (`VaultNotOpen`). Si `.markman/` o `.markman/config.json` no existen, retorna `Ok(VaultConfig::default())` sin crear archivos. Si `.markman/config.json` existe pero está corrupto o no es JSON válido, retorna `Ok(VaultConfig::default())` **sin modificar ni eliminar** el archivo en disco. Si es JSON válido parcial, `#[serde(default)]` completa automáticamente los campos faltantes.
  - `list_themes(&self)`: requiere bóveda abierta (`VaultNotOpen`). Carga primero el mapa base de presets integrados y luego inspecciona `<vault>/.markman/themes/*.json` (si existe el directorio). Cada archivo `.json` individual se valida: si es un symlink que escapa de `<vault>/.markman/`, si no es legible como JSON válido de `ThemeDefinition` o si tiene `id.trim().is_empty()`, se omite silenciosamente sin abortar la lista. Los temas locales válidos con `id` coincidente sobrescriben al preset correspondiente. La salida final se devuelve ordenada determinísticamente por `id` ascendente (`BTreeMap<String, ThemeDefinition>`).
- **Rationale**: Preserva datos del usuario ante ediciones manuales fallidas (principio de seguridad de datos) y garantiza que la UI siempre reciba temas utilizables y orden determinista.
- **Alternatives considered**:
  - Retornar error global cuando un único tema en `.markman/themes/` está corrupto: rechazado porque bloquearía la pestaña de configuraciones por un archivo externo malformado.

## Decision 5: Presets integrados neutros inspirados en Gemini / Obsidian y tokens Markdown

- **Decision**: Incluir dos presets integrados en `crates/vault_core/src/storage/config.rs` (o submódulo `themes.rs`):
  - `one-dark-pro` (`ThemeMode::Dark`, nombre `"Neutral Dark"`, default de `VaultConfig`).
  - `paper-light` (`ThemeMode::Light`, nombre `"Neutral Light"`).
  - Ambos utilizan paletas neutras de inspiración Gemini/Obsidian (superficies limpias de bajo ruido visual y acento azul/índigo equilibrado) y definen un conjunto consistente de tokens base de UI (`--bg-primary`, `--bg-secondary`, `--bg-elevated`, `--text-primary`, `--text-secondary`, `--text-muted`, `--accent`, `--border`, `--code-bg`, `--broken-link`) más tokens dedicados para variantes de texto Markdown (`--md-strong-color`, `--md-em-color`, `--md-heading-color`, `--md-code-color`, `--md-blockquote-color`, `--md-link-color`).
  - En ambos presets neutros, `--md-strong-color`, `--md-em-color` y `--md-heading-color` utilizan `"inherit"` para no alterar el color del texto (aplicando únicamente peso tipográfico, cursiva o escala), dejando abierta la personalización completa de colores en temas externos dentro de `.markman/themes/*.json`.
- **Rationale**: Responde exactamente a la preferencia estética del usuario (Session 2026-12-15) y mantiene el `id` `"one-dark-pro"` coherente con `VaultConfig::default()` congelado en `domain.rs`.
- **Alternatives considered**:
  - Colorear negritas/cursivas/títulos por defecto en el preset base: rechazado explícitamente por el usuario para mantener un tema base neutro.

## Decision 6: Aislamiento de `.markman/` en el escaneo y en el *File Watcher*

- **Decision**:
  - Mantener en `scan::snapshot` la exclusión de toda entrada cuyo nombre comience por `.` (lo cual ya excluye `.markman/` y archivos temporales `.markman-*.tmp` tanto de `scan_tree()` como del `Snapshot` del watcher).
  - Añadir un filtro temprano en el callback de `notify` en `watcher.rs` que descarte eventos cuando todas sus rutas estén ubicadas dentro de `<vault>/.markman/`, evitando despertar el hilo de reescaneo completo ante llamadas a `save_config` o cambios en `.markman/themes/`.
- **Rationale**: Cumple FR-012 y FR-017 con impacto nulo en el rendimiento de la bóveda al guardar preferencias de interfaz.
- **Alternatives considered**:
  - Confiar únicamente en que `diff(&known, &current)` produzca vector vacío: funcionalmente correcto, pero innecesariamente costoso en bóvedas grandes (1.000+ notas) cada vez que se ajusta un control en la pestaña de configuración.
