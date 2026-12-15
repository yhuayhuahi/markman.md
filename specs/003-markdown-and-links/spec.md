# Feature Specification: Núcleo Funcional Puro de Markdown Seguro y Wikilinks (003-markdown-and-links)

**Feature Branch**: `003-markdown-and-links`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Nombre de la feature: 003-markdown-and-links. Carpetas exclusivas: `crates/vault_core/src/renderer/` y `crates/vault_core/src/parser/`. Objetivo: Implementar el Núcleo Funcional Puro y determinista (sin estado ni acceso a disco) responsable de convertir Markdown a HTML seguro y extraer/resolver referencias `[[wikilinks]]`."

## Clarifications

### Session 2026-12-15

- Q: ¿Cómo debe manejar `parser/` un bloque frontmatter YAML malformado, sin cierre `---` o con valores fuera de los tipos básicos (`bool`, número, texto o lista de textos)? → A: Reconocer frontmatter solo si inicia en la línea 1 con `---` y cierra con `---` (o `...`); si falta cierre, tratarlo como Markdown normal (sin omitirlo en HTML). Si el YAML es inválido, devolver mapa vacío. Dentro de un YAML válido, omitir claves con `null`, convertir listas heterogéneas a `List(Vec<String>)` y serializar objetos anidados como texto compacto (`String`).
- Q: ¿Qué reglas de sintaxis, normalización y ordenamiento deben aplicarse al extraer etiquetas `#tag` del frontmatter y del cuerpo? → A: Aceptar etiquetas con letras Unicode, dígitos, `_`, `-` y `/` (jerárquicas), requiriendo al menos una letra (excluyendo `#123` puro), precedidas por inicio de línea o espacio/puntuación (fuera de palabras, URLs y código). En frontmatter leer `tags` (y alias `tag`) como lista o cadena separada por comas/espacios. Normalizar a minúsculas sin `#` inicial, deduplicar y ordenar lexicográficamente ascendente.
- Q: ¿Qué lenguajes debe soportar el resaltado léxico seguro (`tok-*`) en bloques de código (` ``` ` y `~~~`) y cómo debe tratar lenguajes desconocidos o bloques `mermaid`? → A: Resaltador léxico propio y liviano en Rust para los lenguajes principales (`rust`/`rs`, `ts`/`typescript`/`js`/`javascript`, `python`/`py`, `json`, `toml`, `yaml`/`yml`, `bash`/`sh`, `sql`, `html`/`xml`, `css`, `c`/`cpp`/`go`/`java`), emitiendo `data-lang` + `class="language-<lang>"` y `<span class="tok-*">` (`tok-keyword`, `tok-string`, `tok-comment`, `tok-number`, `tok-type`, `tok-fn`, `tok-operator`). Para lenguajes desconocidos o sin etiqueta, emitir texto escapado plano manteniendo `data-lang` si existe. Para `mermaid`, emitir `data-diagram="mermaid"` con el código fuente escapado sin spans `tok-*`.
- Q: ¿Cómo debe emitir `renderer/` las fórmulas matemáticas (`$...$` en línea y `$$...$$` en bloque) en el HTML sanitizado sin confundir precios como `$10`? → A: Emitir `<span class="mm-math mm-math-inline" data-math="inline">...</span>` para `$...$` y `<div class="mm-math mm-math-block" data-math="block">...</div>` para `$$...$$` con el contenido LaTeX escapado (sin procesar Markdown interno). Ignorar `$` dentro de código; para `$...$` en línea exigir que no haya espacio inmediato tras el `$` de apertura ni antes del `$` de cierre y que el `$` de cierre no vaya seguido de un dígito.
- Q: ¿Qué estructura HTML y comportamiento ante títulos personalizados o tipos desconocidos debe usar `renderer/` para los callouts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`)? → A: Reconocer los 5 tipos (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`) de forma insensible a mayúsculas al inicio de un `blockquote`; admitir título personalizado en la misma línea (`> [!NOTE] Título` o etiqueta por defecto si se omite) y emitir `<div class="mm-callout mm-callout-<tipo>" data-callout="<tipo>"><div class="mm-callout-title">...</div><div class="mm-callout-body">...</div></div>`. Si el marcador no corresponde a esos 5 tipos, renderizar como `<blockquote>` estándar.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Extracción y Resolución Determinista de Wikilinks (Priority: P1)

Como **autor de notas** que organiza una bóveda interconectada, quiero enlazar mis notas con formatos simples (`[[nota]]`, `[[carpeta/nota]]`, `[[nota|alias]]`, `[[nota#seccion]]` y `[[nota#seccion|alias]]`), para que solo mis enlaces reales (no los ejemplos dentro de código) se resuelvan siempre contra la misma nota o se marquen como rotos.

**Why this priority**: La extracción y resolución exacta de enlaces internos es la base matemática tanto del grafo de conocimiento (backlinks y enlaces rotos) como de la navegación entre notas; cualquier falso positivo en bloques de código o fallo de normalización degradaría múltiples capacidades del producto.

**Independent Test**: Puede verificarse de manera totalmente aislada en memoria ejecutando pruebas unitarias puras sobre `WikiLinkParser` con documentos Markdown que combinen todas las variantes de enlaces, fragmentos de código y un catálogo conocido de rutas de bóveda, comprobando enlaces extraídos, destinos resueltos y enlaces rotos sin acceso a disco ni dependencia del renderizador.

**Acceptance Scenarios**:

1. **Given** un texto Markdown que incluye `[[nota]]`, `[[proyectos/arquitectura]]`, `[[glosario|Término Clave]]` y `[[guia#instalacion|Paso 1]]`, **When** se ejecuta la extracción de enlaces internos, **Then** el analizador devuelve cada referencia en orden de aparición preservando su objetivo bruto, sección opcional y alias opcional.
2. **Given** un texto Markdown que contiene patrones `[[ejemplo]]` dentro de código en línea (`` `[[ejemplo]]` ``) o dentro de bloques de código delimitados (` ``` ` o `~~~`), **When** se extraen los enlaces internos, **Then** ninguno de esos patrones dentro de código es reportado como enlace.
3. **Given** una referencia extraída (con variaciones de mayúsculas, espacios extremos o con/sin sufijo `.md`) y un conjunto de rutas existentes en la bóveda, **When** se solicita su resolución, **Then** el analizador devuelve la ruta relativa canónica exacta si existe coincidencia o marca explícitamente el destino como enlace roto.

---

### User Story 2 - Conversión Determinista de Markdown Extendido a HTML Seguro (Priority: P2)

Como **redactor de notas técnicas**, quiero escribir Markdown enriquecido (encabezados, tablas, listas de tareas, bloques de código con lenguaje, tachado, citas y enlaces), para leerlo como HTML limpio y predecible sin que contenido pegado de fuentes externas pueda ejecutar nada.

**Why this priority**: Proporciona la visualización fiel del contenido de cada nota mientras garantiza seguridad obligatoria frente a ataques de inyección HTML/XSS provenientes de fragmentos copiados de fuentes externas.

**Independent Test**: Puede probarse de forma autónoma invocando `MarkdownRenderer` en memoria sobre documentos con toda la sintaxis Markdown extendida y baterías de carga maliciosa (`<script>`, `<iframe>`, atributos `onerror`/`onclick`, URLs `javascript:`), comprobando que la salida conserva el formato semántico legítimo y neutraliza el 100 % del código ejecutable sin estado ni acceso a archivos.

**Acceptance Scenarios**:

1. **Given** un documento Markdown con encabezados, tablas alineadas, listas de tareas marcadas y desmarcadas, texto tachado y bloques de código con identificador de lenguaje, **When** se transforma a HTML, **Then** el resultado incluye las estructuras semánticas correspondientes (incluyendo el atributo o marcador del lenguaje en bloques de código y el estado de casillas de verificación) de forma 100 % determinista ante ejecuciones repetidas.
2. **Given** un documento Markdown que incrusta etiquetas `<script>`, `<iframe>`, `<object>`, `<embed>`, manejadores de eventos inline (`onerror`, `onclick`, `onload`) o enlaces con esquema `javascript:`, **When** se transforma a HTML, **Then** todas las etiquetas, atributos y esquemas peligrosos son eliminados o neutralizados en el HTML entregado.

---

### User Story 3 - Renderizado Clicable de Wikilinks Válidos y Enlaces Rotos (Priority: P3)

Como **lector que navega la vista previa**, quiero que cada `[[wikilink]]` sea un enlace clicable con su alias o nombre limpio y que los rotos se distingan a simple vista, para saltar entre notas y detectar las que faltan crear.

**Why this priority**: Cierra la experiencia de lectura interactiva permitiendo saltar entre notas conectadas desde la vista previa y detectar visualmente notas pendientes de creación sin acoplar el módulo de renderizado con el analizador de enlaces.

**Independent Test**: Puede probarse de manera independiente pasando a `MarkdownRenderer` textos con `[[wikilinks]]` válidos y rotos junto con su información de resolución provista a través del contrato de dominio, verificando en el HTML resultante el texto visible, los atributos de datos (`data-*`) de destino/sección y el marcador visual de enlace roto, sin importar directamente `parser/`.

**Acceptance Scenarios**:

1. **Given** un texto Markdown con `[[carpeta/nota|Ver Resumen]]` y `[[guia#inicio]]` cuyos destinos existen según el contexto de resolución recibido, **When** se renderiza a HTML, **Then** cada referencia fuera de bloques de código se convierte en un elemento HTML clicable de navegación interna que muestra el alias (o destino legible), expone en atributos de datos la ruta resuelta y la sección opcional, y se marca como enlace válido.
2. **Given** un texto Markdown con `[[nota-inexistente|Borrador Futuro]]` marcado como no resuelto en el contexto recibido, **When** se renderiza a HTML, **Then** el elemento clicable resultante incluye la clase o atributo de estado de enlace roto diferenciable visualmente y conserva la referencia solicitada sin romper el resto del documento.

---

### User Story 4 - Frontmatter YAML, Etiquetas (`#tag`), Bloques de Código (` ``` ` y `~~~`), HTML Seguro, Callouts y Matemáticas (Priority: P2)

Como **autor técnico en `markman.md` v2.0**, quiero que mis notas soporten propiedades YAML (`--- ... ---`), etiquetas `#tag`, bloques de código con cercas `` ``` `` y `~~~` resaltados de forma segura, etiquetas HTML útiles (`<details>`, `<summary>`, `<kbd>`, `<mark>`), callouts (`> [!NOTE]`), diagramas `mermaid` y fórmulas matemáticas (`$...$` / `$$...$$`), manteniendo sanitización XSS estricta.

**Why this priority**: Eleva la fidelidad del motor Markdown al nivel competitivo de Obsidian sin comprometer el determinismo, el rendimiento en Rust ni la seguridad frente a XSS.

**Independent Test**: Puede verificarse con pruebas unitarias puras en memoria sobre `parser/` y `renderer/` comprobando extracción de `properties` y `tags` (sin falsos positivos en código/URLs), omisión del frontmatter en el HTML final, cercas `` ``` `` y `~~~` con `data-lang` y clases `tok-*`, preservación de `data-diagram="mermaid"`, callouts semánticos, bloques/inline de matemáticas y lista blanca HTML segura con bloqueo absoluto de XSS.

**Acceptance Scenarios**:

1. **Given** una nota con bloque frontmatter YAML (`--- ... ---`) al inicio del archivo y `#etiquetas` en el cuerpo (más `#falsa` dentro de código y `#ancla` dentro de una URL), **When** se procesa con `parser/` y `renderer/`, **Then** `parser/` extrae el mapa `properties` y fusiona `tags` del frontmatter y cuerpo sin duplicados ni falsos positivos, y `renderer/` omite el bloque frontmatter del HTML final.
2. **Given** un documento con bloques de código delimitados tanto por `` ```lang `` como por `~~~lang` (incluyendo `` ```mermaid `` y `~~~mermaid`), **When** se renderiza a HTML, **Then** cada bloque emite `data-lang` y marcado semántico seguro con clases `tok-*` (sin scripts inline), y los bloques `mermaid` emiten `data-diagram="mermaid"` con el código fuente escapado listo para render en UI.
3. **Given** un documento con HTML seguro (`<details>`, `<summary>`, `<kbd>`, `<mark>`, `<sub>`, `<sup>`, `<br>`), callouts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`) y matemáticas (`$...$` y `$$...$$`), mezclado con vectores XSS (`<script>`, `onerror=`, `javascript:`), **When** se renderiza a HTML, **Then** todas las estructuras seguras se preservan con sus clases/atributos permitidos y el 100 % de los vectores XSS se neutralizan.

### Edge Cases

- **Aislamiento estricto entre `renderer/` y `parser/`**: Aunque ambos conforman el núcleo funcional puro en esta feature, no pueden importarse entre sí; el renderizador consume únicamente tipos compartidos del contrato de dominio entregados por el coordinador.
- **Expresiones `[[...]]` malformadas, vacías o anidadas**: Secuencias como `[[]]`, `[[   ]]`, `[[sin cerrar`, `[[#solo-seccion-sin-nota]]` (cuando no referencia nota destino válida) o saltos de línea dentro de `[[...]]` no provocan fallos ni pánicos: no se extraen como enlaces válidos a otras notas y se renderizan como texto literal escapado de forma segura.
- **Ambigüedad de nombres cortos en subcarpetas**: Cuando el usuario escribe `[[resumen]]` sin carpeta y existen tanto `proyectos/resumen.md` como `notas/resumen.md`, la resolución aplica una regla determinista e invariable (priorizando coincidencia exacta en la raíz de la bóveda si existe `resumen.md` y, en su defecto, la primera ruta normalizada en orden alfabético ascendente), garantizando que el mismo estado de bóveda produzca siempre el mismo destino.
- **Normalización de mayúsculas, espacios y extensión `.md`**: `[[   Carpeta/Mi Nota.MD | Alias ]]` y `[[carpeta/mi nota]]` resuelven ambos de forma idéntica contra `Carpeta/Mi Nota.md`, preservando la ruta canónica real almacenada en el catálogo de la bóveda.
- **Inyección XSS dentro de destinos o alias de `[[wikilinks]]`**: Entradas como `[[nota|<script>alert(1)</script>]]` o `[["><img src=x onerror=alert(1)>]]` son escapadas y sanitizadas de modo que ningún fragmento del destino, sección o alias pueda inyectar atributos ni etiquetas HTML ejecutables.
- **Cero efectos laterales y documentos extremos**: Documentos vacíos, documentos con solo espacios, bloques de código sin cierre al final del archivo o miles de enlaces consecutivos devuelven siempre una salida válida de manera determinista y sin acceso a sistema de archivos, reloj del sistema ni estado global mutable.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Todo el código de esta feature DEBE residir exclusivamente en `crates/vault_core/src/renderer/` y `crates/vault_core/src/parser/`, implementando respectivamente los contratos `MarkdownRenderer` y `WikiLinkParser` de `crates/vault_core/src/domain.rs`.
- **FR-002**: Cumpliendo la regla constitucional *Zero-Collision*, `renderer/` y `parser/` TIENEN ESTRICTAMENTE PROHIBIDO importarse mutuamente o importar `storage/`, `graph/`, `search/`, `service.rs` o paquetes de escritorio; cualquier información de enlaces resueltos requerida durante el renderizado DEBE recibirse mediante tipos definidos en `domain.rs`.
- **FR-003**: Todas las funciones de `renderer/` y `parser/` DEBEN operar como funciones puras y deterministas (sin estado global mutable, sin caché interna de HTML de bóveda y sin operaciones de entrada/salida en disco o red).
- **FR-004**: El módulo `parser/` DEBE extraer en orden de aparición todas las referencias `[[wikilinks]]` válidas de un documento Markdown soportando explícitamente los formatos `[[nota]]`, `[[carpeta/nota]]`, `[[nota|alias]]`, `[[nota#seccion]]` y `[[nota#seccion|alias]]`.
- **FR-005**: El módulo `parser/` DEBE ignorar por completo cualquier patrón `[[...]]` situado dentro de bloques de código delimitados (` ``` ` o `~~~`) o dentro de fragmentos de código en línea (delimitados por acentos graves `` ` ``).
- **FR-006**: El módulo `parser/` DEBE resolver cada referencia extraída contra un conjunto proporcionado de rutas existentes en la bóveda normalizando espacios iniciales/finales, diferencias de mayúsculas/minúsculas (ASCII/Unicode estándar) y presencia u omisión de la extensión `.md`, retornando de forma determinista la ruta canónica exacta existente o el estado explícito de enlace roto.
- **FR-007**: Ante coincidencias múltiples para un enlace sin ruta de carpeta (nombre de archivo repetido en distintas subcarpetas), `parser/` DEBE aplicar una política de desempate 100 % determinista (coincidencia en raíz primero; luego orden lexicográfico ascendente de la ruta relativa normalizada).
- **FR-008**: El módulo `renderer/` DEBE transformar texto Markdown a HTML semántico soportando sintaxis estándar y extendida: encabezados (`H1`–`H6`), tablas, bloques de código delimitados por backticks (`` ```lang ``) y tildes (`~~~lang`) con atributo `data-lang`, `class="language-<lang>"` y resaltado léxico liviano en Rust con `<span class="tok-*">` (`tok-keyword`, `tok-string`, `tok-comment`, `tok-number`, `tok-type`, `tok-fn`, `tok-operator`) para lenguajes principales (`rust`/`rs`, `ts`/`typescript`/`js`/`javascript`, `python`/`py`, `json`, `toml`, `yaml`/`yml`, `bash`/`sh`, `sql`, `html`/`xml`, `css`, `c`/`cpp`/`go`/`java`) y texto escapado plano para lenguajes desconocidos o sin etiqueta, diagramas `mermaid` con `data-diagram="mermaid"` y código fuente escapado sin spans `tok-*`, listas ordenadas/no ordenadas, listas de tareas (casillas), texto tachado, énfasis, citas, callouts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`, insensibles a mayúsculas, con título personalizado opcional y salida `<div class="mm-callout mm-callout-<tipo>" data-callout="<tipo>"><div class="mm-callout-title">...</div><div class="mm-callout-body">...</div></div>`, degradando otros tipos a `<blockquote>`), delimitadores matemáticos (`$...$` como `<span class="mm-math mm-math-inline" data-math="inline">` y `$$...$$` como `<div class="mm-math mm-math-block" data-math="block">` con contenido LaTeX escapado, ignorando código y exigiendo en línea sin espacio adyacente interno ni dígito tras el `$` de cierre), líneas horizontales, imágenes y enlaces estándar.
- **FR-008a**: El módulo `parser/` DEBE reconocer un bloque frontmatter YAML solo cuando inicia en la línea 1 con `---` y cierra con `---` (o `...`) —si falta cierre se trata como Markdown normal y no se omite del HTML—; si el YAML es inválido devuelve mapa vacío, y dentro de un YAML válido extrae `properties` omitiendo claves `null`, convirtiendo listas heterogéneas a `List(Vec<String>)` y serializando objetos anidados como texto compacto (`String`). Además, DEBE recolectar etiquetas `#tag` válidas desde `tags`/`tag` del frontmatter (lista o cadena separada por comas/espacios) y desde el cuerpo (letras Unicode, dígitos, `_`, `-`, `/` jerárquicas con al menos una letra, excluyendo `#123` puro, bloques de código, código en línea y URLs), normalizadas a minúsculas sin `#` inicial, deduplicadas y ordenadas lexicográficamente ascendente; el módulo `renderer/` DEBE omitir únicamente el bloque frontmatter delimitado y cerrado de la salida HTML.
- **FR-009**: El módulo `renderer/` DEBE transformar las referencias `[[wikilinks]]` situadas fuera de bloques/fragmentos de código en elementos HTML clicables destinados a navegación interna, exponiendo atributos de datos (`data-*`) con el destino resuelto o solicitado, la sección opcional y un indicador explícito (clase y/o atributo de datos) que diferencie enlaces válidos de enlaces rotos.
- **FR-010**: Cuando un `[[wikilink]]` incluya un alias (`|alias`), el elemento HTML renderizado DEBE mostrar dicho alias como texto visible escapado; cuando no incluya alias, DEBE mostrar una etiqueta legible derivada del destino (y sección cuando corresponda).
- **FR-011**: Todo HTML producido por `renderer/` DEBE pasar obligatoriamente por una etapa final de sanitización basada en lista blanca (`ammonia`) que permita etiquetas seguras de maquetación (`<details>`, `<summary>`, `<kbd>`, `<mark>`, `<sub>`, `<sup>`, `<br>`, `<div>`/`<span>` con clases permitidas `tok-*`, `mm-callout*`, `mm-math*`, y `<code>` con `language-*`) y atributos `data-*` seguros (`data-lang`, `data-diagram`, `data-callout`, `data-math`, `data-target`, `data-section`, `data-broken`), mientras elimina o neutraliza etiquetas ejecutables o de incrustación (`<script>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<base>`, `<form>`, `<meta>`, `<style>`), todos los atributos manejadores de eventos (`on*` como `onerror`, `onclick`, `onload`) y esquemas URI peligrosos (`javascript:`, `vbscript:`, `data:` ejecutables).
- **FR-012**: Ninguna entrada Markdown —incluyendo sintaxis incompleta, anidamiento extremo, HTML crudo malformado o caracteres Unicode arbitrarios— PUEDE provocar un cierre abrupto (`panic`) en `parser/` ni en `renderer/`.
- **FR-013**: Ambos módulos DEBEN contar con una suite exhaustiva de pruebas unitarias puras en memoria que validen sintaxis Markdown extendida (incluyendo bloques de código ` ``` ` y `~~~` con `tok-*`, `mermaid`, callouts, matemáticas y HTML seguro), extracción de frontmatter YAML y `#tags`, extracción y resolución en todas las variantes y casos borde de `[[wikilinks]]`, exclusión en código/frontmatter, determinismo y bloqueo de vectores XSS.

### Key Entities *(include if feature involves data)*

- **Referencia Wikilink Extraída**: Representa una mención estructurada obtenida del texto fuente Markdown fuera de zonas de código; distingue el destino solicitado (nombre de nota o ruta relativa), el fragmento de encabezado/sección opcional (`#seccion`) y el texto alternativo visible opcional (`|alias`).
- **Resultado de Resolución de Enlace**: Representa el desenlace determinista de contrastar una referencia extraída contra el catálogo de rutas activas de la bóveda; indica si el enlace apunta a una ruta relativa canónica existente o si constituye un enlace roto pendiente de destino.
- **Elemento HTML de Navegación Interna**: Representación segura en el HTML de vista previa para un `[[wikilink]]`, dotada de texto visible escapado, atributos de datos estructurados con el destino/sección y clasificación visual explícita de estado válido o roto.
- **Documento HTML Sanitizado**: Salida final de transformación de una nota individual, compuesta únicamente por etiquetas, clases y atributos de datos incluidos en la política de seguridad permitida, libre de cualquier capacidad de ejecución activa de scripts.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de las variantes soportadas de enlaces internos (`[[nota]]`, `[[carpeta/nota]]`, `[[nota|alias]]`, `[[nota#seccion]]` y `[[nota#seccion|alias]]`), propiedades de frontmatter YAML cerrado y etiquetas `#tag` se extraen y resuelven con exactitud en la suite de validación, con 0 falsos positivos provenientes de bloques de código, código en línea, URLs o frontmatter cerrado.
- **SC-002**: El 100 % de los vectores de prueba de inyección de scripts y contenido incrustado malicioso (`<script>`, `<iframe>`, atributos de eventos inline y esquemas URI ejecutables, tanto en cuerpo Markdown, HTML seguro, callouts, matemáticas como dentro de alias de wikilinks) quedan neutralizados en el HTML generado sin dejar código ejecutable activo.
- **SC-003**: La transformación repetida de un mismo documento Markdown con el mismo catálogo de rutas produce una salida HTML, propiedades YAML, `#tags` y lista de enlaces resueltos 100 % idénticas bit a bit en todas las ejecuciones, con 0 accesos al sistema de archivos o a la red.
- **SC-004**: Una nota extensa de uso intensivo (equivalente a 10.000 palabras con tablas, bloques de código resaltados, diagramas `mermaid`, fórmulas matemáticas, callouts y al menos 100 enlaces internos) se analiza y convierte a HTML seguro en menos de 50 milisegundos, manteniendo fluidez instantánea al cambiar o previsualizar notas.
- **SC-005**: El 100 % de los enlaces internos renderizados fuera de bloques de código exponen metadatos estructurados navegables y distinguen sin ambigüedad enlaces válidos frente a enlaces rotos para su representación diferenciada en la interfaz.
- **SC-006**: La auditoría estructural de los módulos de análisis y renderizado confirma 0 referencias cruzadas entre ambos módulos, 0 dependencias hacia otros módulos hermanos o del entorno de escritorio, y 0 cierres abruptos ante entradas malformadas o extremas.

## Assumptions

- Para mantener aislamiento *Zero-Collision* absoluto entre `parser/` y `renderer/`, el contrato en `domain.rs` permite pasar al renderizador un contexto liviano de enlaces conocidos o resultados de resolución precalculados (o cuando se invoca `previsualizar_md` sin contexto de bóveda abierta, tratar o marcar los destinos de forma consistente según el contexto disponible), coordinado exclusivamente por `VaultService`.
- Las casillas de listas de tareas en el HTML generado para el modo *Lectura* se renderizan como controles visuales de solo lectura (`disabled`), mientras que la edición interactiva en línea ocurre en el editor de `005-ui-editor-views` (*Live Preview* / *Fuente estilizado*).
- Los enlaces web externos estándar en Markdown (`[texto](https://...)` o `mailto:...`) se conservan con esquemas seguros permitidos (`http`, `https`, `mailto`), mientras que cualquier esquema no incluido en la lista blanca segura es eliminado por el sanitizador.
- Para bloques de código con identificador de lenguaje (tanto ```` ```rust ```` como `~~~rust`), el HTML sanitizado preserva `data-lang` / `language-<id>` y aplica resaltado léxico seguro en Rust con clases `tok-*` (sin scripts dinámicos inseguros).
- Un `[[wikilink]]` se considera sintácticamente válido únicamente cuando abre con `[[` y cierra con `]]` dentro de la misma línea lógica sin contener saltos de línea ni tener un objetivo vacío antes de `#` o `|`.
- **Contrato congelado (decisión de planificación, 2026-12-12)**: `WikiLinkParser::extract_wikilinks` devuelve solo el destino de cada enlace. La sección y el alias que exige el escenario 1 de la Historia 1 se exponen con un método propio de `parser/` (`extract_references`), sin modificar `domain.rs`.
- **Lógica espejo (decisión de planificación, 2026-12-12)**: como `MarkdownRenderer` solo recibe las rutas existentes y no puede importar `parser/`, la sintaxis y la resolución de wikilinks viven en un archivo `syntax.rs` idéntico en `parser/` y `renderer/`. Una prueba en `crates/vault_core/tests/` falla si las copias divergen; es la única excepción a FR-001, junto con las dependencias en `Cargo.toml`. Sustituye al «contexto de resolución precalculado» mencionado arriba.
