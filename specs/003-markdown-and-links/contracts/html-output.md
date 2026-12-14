# Contrato del HTML generado (consumido por 005)

Enlace válido:

```html
<a href="#" class="wikilink" data-target="projects/alpha.md" data-section="inicio">alias</a>
```

Enlace roto:

```html
<a href="#" class="wikilink wikilink-broken" data-target="nota-inexistente" data-broken="true">nota-inexistente</a>
```

- `data-target`: ruta canónica si existe; si no, el destino tal como se escribió.
- `data-section`: solo si el enlace tiene `#seccion`.
- `ammonia` añade `rel="noopener noreferrer"` a los enlaces.
- La UI debe hacer `preventDefault()` en todos los `<a>`, también los externos.
- Bloques de código: `<code class="language-rust">`.
- Tareas: `<input disabled type="checkbox">` (`checked` si está marcada).
- Alineación de tablas: `style="text-align: left|center|right"`.
- Los encabezados no llevan `id`; para saltar a una sección, la UI compara el texto del encabezado.
