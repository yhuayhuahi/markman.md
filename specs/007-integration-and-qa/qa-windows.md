# QA de integración en Windows

**Fecha** *(pendiente de ejecución manual en Windows)* · **Base probada** `v2-evolution` · **Estado** `[PENDIENTE — T023]`

## `QaRunRecord` (plantilla Windows)

- **`platform`**: `windows-x86_64`
- **`os_version`**: `<por completar en Windows>`
- **`commit`**: `<commit al ejecutar T023>`
- **`date`**: `<YYYY-MM-DD>`
- **`suite_results`**: `<resultado de cargo test --workspace, npm run typecheck, npm run build, npm test>`
- **`manual_steps`**: `Checklist v2 pendiente de ejecución manual (T023)`

## Checklist nativo v2 y puertas de Constitución (pendiente en Windows)

| Paso | Comprobación | Estado |
|---|---|---|
| 1 | Selector nativo (`seleccionarCarpeta`), explorador dividido, Quick Switcher (`Ctrl+O`), Command Palette (`Ctrl+P`) y calendario diario | [ ] Pendiente (T023) |
| 2 | Rotación Live Preview / Lectura / Fuente estilizada, autosave, `.markman/`, propiedades y panel Outline | [ ] Pendiente (T023) |
| 3 | Bloques ` ``` `/`~~~`, callouts, matemáticas, grafo interactivo con filtro de etiquetas, búsqueda (`#tag`, `prop:valor`), wikilinks/backlinks, renombrado/borrado y cambio externo `< 1 s` con conflicto | [ ] Pendiente (T023) |
| 4 | Puertas automatizadas de Constitución v2.0.0 (`cargo test -p vault_core --test constitution_gates`) | [ ] Pendiente de re-ejecución en Windows |

## Recorrido de escritorio (histórico 001–004)

Se ejecutó `markman_app.exe` en modo release con `tauri/custom-protocol` y el frontend compilado. Los cambios se hicieron sobre una carpeta local de QA con archivos Markdown reales, desde la interfaz y desde PowerShell.

| Comprobación | Resultado observado |
|---|---|
| Selector nativo y árbol | La carpeta abrió con `entrada.md` y `destino.md`. |
| Vistas | Se observó la edición Markdown, la lectura renderizada y la vista dividida. |
| Wikilinks y backlinks | El enlace de Entrada abrió Destino. El backlink de Destino abrió Entrada. |
| Autosave | El editor mostró «Guardado» y se comprobó la cadena `qa007autosave` en el archivo local. |
| Búsqueda | `recurso-buscable` devolvió Destino con `destino.md` y un fragmento. |
| Watcher | Una escritura externa sobre Entrada se reflejó en el editor. La creación externa de `externa.md` apareció en el árbol y añadió un backlink a Entrada. |
| Bóveda grande | El selector cargó un segundo directorio de 1.000 notas y la aplicación mostró el nuevo árbol con el editor vacío. |

La prueba automatizada del servicio cubre creación, renombrado, borrado y rechazo de una revisión obsoleta. El recorrido visual no ejercitó esas acciones de gestión ni la resolución interactiva de conflictos. Linux sigue pendiente.

## Paridad tras 200 mutaciones

**Pasó.** Se ejecutaron 50 ciclos de creación, guardado, renombrado y borrado sobre `tempfile`. Después de cada operación se abrió un segundo servicio desde el contenido actual del disco y se compararon los documentos y sus relaciones, más seis consultas de búsqueda. La secuencia incluye la reparación y reaparición de enlaces rotos, backlinks y una consulta sin tildes. La suite de servicio pasó sus cinco pruebas en Windows.

```powershell
cargo test --locked -p vault_core --test vault_service
```

## Rendimiento del núcleo

Cinco ejecuciones por prueba en release. La fixture en memoria tiene 1.000 notas, cinco enlaces por nota y 500 palabras de cuerpo por nota.

| Métrica | Mediana | Rango | Objetivo de 004 |
|---|---:|---:|---:|
| Hidratación del grafo y búsqueda | 22,31 ms | 21,48–28,12 ms | < 250 ms |
| Consultas de backlinks, enlaces rotos y búsqueda | 0,778 ms | 0,750–0,866 ms | < 15 ms |
| Actualización incremental de la nota de prueba | 0,119 ms | 0,117–0,134 ms | < 5 ms |
| Heap vivo retenido por ambos índices | 9,25 MB | 9,25–9,25 MB | < 25 MB |

La cifra de heap procede del delta de bytes solicitados al asignador, tras soltar los datos temporales de hidratación. No incluye metadatos del asignador ni mide páginas residentes del sistema operativo. Los tiempos aíslan el núcleo y excluyen disco, UI y runtime de escritorio.

```powershell
1..5 | ForEach-Object { cargo test --release --locked -p vault_core --test index_performance -- --nocapture }
1..5 | ForEach-Object { cargo test --release --locked -p vault_core --test index_memory -- --nocapture }
```

## Rendimiento de escritorio

Medianas con rangos entre paréntesis. Cada serie tiene cinco observaciones.

| Aplicación y estado | Primera ventana, ms | Conjunto de trabajo, MiB | Compromiso privado, MiB |
|---|---:|---:|---:|
| markman.md, sin bóveda | 79 (79–159) | 378,11 (374,47–382,31) | 153,44 (151,12–155,14) |
| markman.md, 1.000 notas cargadas | — | 571,59 (571,59–580,24) | 256,69 (256,69–266,57) |
| VS Code, sin carpeta | 502 (458–658) | 1.723,02 (1.599,50–1.834,17) | 1.398,27 (1.222,15–1.474,00) |
| VS Code, misma carpeta como argumento | 686 (487–2.801) | 1.609,38 (761,27–1.799,96) | 1.264,03 (346,38–1.444,10) |

En la serie de VS Code se observaron entre cuatro y diez procesos descendientes. Algunas ejecuciones incluyeron `copilot-runtime` y `conhost` pese al argumento `--disable-extensions`. La variación impide atribuir la diferencia al motor Electron o a cargar la carpeta por sí sola.

### Muestras individuales

En cada celda, los valores se presentan en el orden en que se recogieron.

| Serie | Primera ventana (ms) | Conjunto de trabajo (MiB) | Compromiso privado (MiB) |
|---|---|---|---|
| markman.md sin bóveda | 159 / 122 / 79 / 79 / 79 | 378,11 / 375,64 / 374,47 / 382,31 / 378,59 | 154,66 / 151,84 / 151,12 / 155,14 / 153,44 |
| markman.md cargado | — | 580,24 / 571,72 / 571,59 / 571,59 / 571,59 | 266,57 / 257,04 / 256,69 / 256,69 / 256,69 |
| VS Code sin carpeta | 658 / 505 / 483 / 458 / 502 | 1.767,78 / 1.834,17 / 1.723,02 / 1.638,63 / 1.599,50 | 1.448,09 / 1.474,00 / 1.398,27 / 1.275,14 / 1.222,15 |
| VS Code con carpeta | 686 / 487 / 518 / 738 / 2.801 | 1.639,93 / 1.799,96 / 1.609,38 / 761,27 / 766,30 | 1.288,91 / 1.444,10 / 1.264,03 / 346,62 / 346,38 |

**Método.** markman.md 0.1.0 (release, Tauri/WebView2) y VS Code 1.150.0 (distribución Electron) en la misma máquina. VS Code usó perfiles temporales separados por escenario y extensiones desactivadas. En reposo se midieron cinco arranques por aplicación sin abrir notas. Para la carga se usaron cinco arranques de VS Code con la carpeta indicada por CLI y cinco muestras de una sesión de markman.md con la carpeta abierta desde el selector. En ambos productos la carpeta contenía los mismos 1.000 archivos, 500 palabras de cuerpo y cinco enlaces cíclicos por archivo. Ninguna nota se seleccionó para tomar las muestras de markman.md.

El arranque mide desde el lanzamiento hasta el primer `MainWindowHandle` válido con un sondeo de 25 ms. Es un indicador de aparición de ventana, no de disponibilidad interactiva ni de carga completa de la carpeta. Se dejó el estado de caché del sistema sin intervenir. En la serie por arranques se midió memoria cuatro segundos después de detectar la ventana. Las muestras de la bóveda ya abierta en markman.md se espaciaron 750 ms. El árbol se resolvió por PID y PPID de Windows e incluyó WebView2 o los hijos de Electron, según el caso. El conjunto de trabajo suma páginas residentes por proceso y puede contar páginas compartidas más de una vez. El compromiso privado mide memoria privada comprometida, que puede no estar residente.

**Límites de comparación.** VS Code abre una carpeta de archivos y markman.md además la hidrata como bóveda con índice y grafo. Los resultados describen esta máquina y estas cargas. Las series con carpeta no son equivalentes entre sí en arranque, porque markman.md abre la carpeta después de arrancar. La repetición de cinco aperturas nuevas de markman.md y la instrumentación hasta la primera interacción efectiva quedan pendientes.

### Reproducción

1. Compilar el frontend con Node 26.2.0 y ejecutar `cargo build --release --locked -p markman_app --features tauri/custom-protocol`. Si la compilación se hace en un checkout temporal, copiar también su `dist`.
2. Crear la misma carpeta de datos para ambas aplicaciones.

## Límite de coordinación frente a herramientas externas

`markman.md` detecta conflictos mediante concurrencia optimista (`expected_revision` sobre `NoteDocument.revision`) y persiste cada guardado de forma atómica (`temporal + rename`). Si una herramienta externa no cooperativa escribe sobre el mismo archivo exactamente durante la microventana entre la comprobación de revisión y el reemplazo atómico en el sistema de archivos, Windows/NTFS serializará una de las dos operaciones sin bloqueo exclusivo cooperativo; el watcher notificará el estado resultante en el siguiente ciclo para que el usuario recargue o sobreescriba con seguridad.

```powershell
$vault = Join-Path (Get-Location) 'benchmark-vault'
New-Item -ItemType Directory -Path $vault -Force | Out-Null
$body = 'canción árbol palabra texto nota ' * 100
foreach ($i in 0..999) {
    $links = (1..5 | ForEach-Object { "[[n$(($i + $_) % 1000)]]" }) -join ' '
    Set-Content -Encoding utf8NoBOM -LiteralPath (Join-Path $vault "n$i.md") -Value @("# n$i", '', $body, '', $links)
}
```

3. Lanzar cada aplicación cinco veces, registrar el primer identificador de ventana y muestrear el árbol de procesos. En VS Code usar `--new-window --disable-extensions --skip-welcome --skip-release-notes --user-data-dir <perfil>` y añadir la carpeta como argumento para las mediciones con carga. En markman.md, seleccionar la carpeta y tomar cinco muestras del proceso y sus descendientes.
