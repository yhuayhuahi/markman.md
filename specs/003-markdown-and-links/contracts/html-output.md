# Contrato del HTML generado (v2.0 — consumido por `005-frontend-ui`)

Toda salida de `MarkdownRenderer::render_html(markdown, existing_paths)` pasa por `ammonia` con lista blanca estricta.

## 1. Wikilinks

Enlace válido:
```html
<a href="#" class="wikilink" data-target="projects/alpha.md" data-section="inicio" rel="noopener noreferrer">alias</a>
```

Enlace roto:
```html
<a href="#" class="wikilink wikilink-broken" data-target="nota-inexistente" data-broken="true" rel="noopener noreferrer">nota-inexistente</a>
```

- `data-target`: ruta canónica si existe; si no, el destino tal como se escribió.
- `data-section`: presente solo si el enlace incluye `#seccion`.
- `ammonia` añade `rel="noopener noreferrer"` a todos los `<a>`.
- La UI debe ejecutar `preventDefault()` en todos los `<a>`, incluidos los externos.

## 2. Frontmatter YAML

- Un bloque YAML delimitado y cerrado en la línea 1 (`---` ... `---` o `---` ... `...`) se omite completamente del HTML renderizado.
- Un `---` sin delimitador de cierre se trata como Markdown normal (regla horizontal / texto) y no se elimina.

## 3. Bloques de código y diagramas `mermaid`

Bloque de código con lenguaje soportado (`` ```rust `` o `~~~rust`):
```html
<pre data-lang="rust"><code class="language-rust" data-lang="rust"><span class="tok-keyword">fn</span> <span class="tok-fn">main</span>() {}</code></pre>
```

- Lenguajes con resaltado léxico: `rust`/`rs`, `ts`/`typescript`/`js`/`javascript`, `python`/`py`, `json`, `toml`, `yaml`/`yml`, `bash`/`sh`, `sql`, `html`/`xml`, `css`, `c`/`cpp`/`go`/`java`.
- Clases de token permitidas en `<span>`: `tok-keyword`, `tok-string`, `tok-comment`, `tok-number`, `tok-type`, `tok-fn`, `tok-operator`.
- Lenguaje desconocido: conserva `data-lang="<lang>"` y `class="language-<lang>"` con texto plano escapado (sin `<span class="tok-*">`).
- Bloque sin lenguaje: `<pre><code>...</code></pre>` con texto plano escapado.

Bloque `mermaid` (`` ```mermaid `` o `~~~mermaid`):
```html
<pre data-lang="mermaid" data-diagram="mermaid"><code class="language-mermaid" data-lang="mermaid" data-diagram="mermaid">graph TD
  A --&gt; B</code></pre>
```
- No emite `<span class="tok-*">`; conserva la definición escapada lista para renderizado de diagramas en `005-frontend-ui`.

## 4. Expresiones matemáticas (LaTeX)

En línea (`$E = mc^2$`):
```html
<span class="mm-math mm-math-inline" data-math="inline">E = mc^2</span>
```

En bloque (`$$\sum_{i=1}^n i$$`):
```html
<div class="mm-math mm-math-block" data-math="block">\sum_{i=1}^n i</div>
```

- El contenido interno se escapa como texto plano (sin procesado Markdown interno, p. ej. `_` o `*` no generan `<em>`).
- Reglas de delimitación en línea: sin espacio inmediato tras `$` inicial ni antes de `$` final, y `$` final no seguido de dígito (previene falsos positivos como `$10 y $20`).
- Los `$` dentro de código en línea o bloques de código se ignoran.

## 5. Callouts

Entrada:
```markdown
> [!WARNING] Cuidado
> Cuerpo con **negrita** y [[nota]].
```

Salida:
```html
<div class="mm-callout mm-callout-warning" data-callout="warning"><div class="mm-callout-title">Cuidado</div><div class="mm-callout-body"><p>Cuerpo con <strong>negrita</strong> y <a href="#" class="wikilink" data-target="nota.md" rel="noopener noreferrer">nota</a>.</p></div></div>
```

- Tipos válidos (insensible a mayúsculas en entrada, minúsculas en salida): `note`, `tip`, `important`, `warning`, `caution`.
- Si se omite el título personalizado en la línea del marcador, `<div class="mm-callout-title">` usa el nombre por defecto capitalizado (`Note`, `Tip`, `Important`, `Warning`, `Caution`).
- Cualquier marcador `[!...]` desconocido se renderiza como `<blockquote>` estándar.

## 6. Otros elementos GFM y sanitización

- Tareas: `<input disabled type="checkbox">` (`checked` si está marcada).
- Alineación de tablas: `style="text-align: left|center|right"`.
- Los encabezados no llevan `id`; para saltar a una sección, la UI compara el texto del encabezado.
- **Lista blanca estricta de `ammonia`**: se permiten únicamente los elementos estándar seguros de Markdown + etiquetas seguras de maquetación (`<details>`, `<summary>`, `<kbd>`, `<mark>`, `<sub>`, `<sup>`, `<br>`), `input` (checkbox deshabilitado), `code` con clases `language-*`, `div`/`span` restringidos a las clases `tok-*`, `mm-math*`, `mm-callout*`, y atributos `data-target`, `data-section`, `data-broken`, `data-lang`, `data-diagram`, `data-math`, `data-callout`. Todo `<script>`, `<iframe>`, `onerror`, `onclick`, `javascript:` o atributo no autorizado es eliminado.
