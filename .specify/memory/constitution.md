# markman.md Constitution

## System Architecture Overview

### Capas del Sistema

El sistema se organiza de extremo a extremo en capas desacopladas con responsabilidades
estrictamente acotadas:

1. **Capa de Presentación y Cliente IPC (`src/`)**: Interfaz de escritorio liviana en TypeScript
   que gestiona el estado visual, la edición de Markdown en texto plano y la vista previa HTML.
   Consume el backend exclusivamente mediante `src/services/ipc.ts` y los tipos espejo de
   `src/types/contracts.ts` (usando mocks en desarrollo paralelo y transporte Tauri en
   integración), sin acceso directo al sistema de archivos ni lógica de dominio.
2. **Capa Adaptadora IPC (`src-tauri/`)**: Frontera delgada de integración con el runtime de
   Tauri. Expone comandos IPC (máximo 15 líneas efectivas por comando, cero lógica de negocio,
   cero `panic!`), serializa respuestas `Result<T, VaultError>` y traduce las notificaciones de
   cambios externos provenientes de `vault_core` en eventos IPC hacia el frontend.
3. **Capa de Orquestación del Dominio (`crates/vault_core/src/service.rs`)**: `VaultService`
   actúa como fachada única y coordinador autorizado de la librería Rust pura `vault_core`,
   secuenciando las operaciones entre persistencia, análisis puro, renderizado y estructuras
   residentes en memoria.
4. **Núcleo Funcional Puro (`parser/`, `renderer/`)**: Submódulos deterministas sin estado ni
   I/O dentro de `vault_core` dedicados a extraer y resolver `[[wikilinks]]` (`parser/`) y a
   transformar Markdown en HTML estrictamente sanitizado (`renderer/`).
5. **Núcleo Stateful Derivado en Memoria (`graph/`, `search/`)**: Submódulos en RAM que
   mantienen únicamente la topología de enlaces (salientes, backlinks y enlaces rotos en
   `graph/`) y el índice liviano de búsqueda en texto plano (`search/`). Todo su estado DEBE
   ser efímero y 100 % reconstruible desde los archivos `.md` en disco.
6. **Capa de Storage Local y Observación (`storage/`)**: Submódulo responsable de toda
   interacción con el sistema de archivos local: validación canonicalizada contra
   *path-traversal*, lecturas bajo demanda, escrituras atómicas (`temp -> sync -> rename`) y
   monitoreo asíncrono de la bóveda abierta mediante *File Watcher*.

```text
[ UI Frontend (src/) ]
   |  ^  Comandos / Respuestas tipadas y Eventos IPC
   v  |  (src/types/contracts.ts <-> domain.rs via src/services/ipc.ts)
[ Adaptador IPC Tauri (src-tauri/) ]  (<= 15 líneas/cmd, Result<T, VaultError>, 0 lógica)
   |  ^
   v  |  API Rust pura + canal/puerto agnóstico de notificaciones
[ Orquestador: VaultService (crates/vault_core/src/service.rs) ]
   |---> [ Puro: parser/ ]    [ Puro: renderer/ ]    (sin estado, sin I/O)
   |---> [ RAM:  graph/  ]    [ RAM:  search/   ]    (reconstruibles, sin caché HTML)
   +---> [ I/O:  storage/ (Escritura atómica + Guardia de rutas + File Watcher) ]
            |  ^
            v  |  Archivos .md locales (única fuente de verdad)
         [ Sistema de Archivos de la Bóveda ]
```

### Flujo de Datos Bidireccional y File Watcher

Toda interacción en el sistema DEBE seguir uno de los cuatro recorridos canónicos de ida y
vuelta:

- **Apertura e indexación de bóveda (`UI -> IPC -> Core -> Disco -> RAM -> IPC -> UI`)**:
  La UI solicita abrir una carpeta raíz a través de `ipc.ts` → `src-tauri` delega en
  `VaultService` → `storage/` canonicaliza y fija la raíz permitida, escanea los archivos `.md`
  e inicia el *File Watcher* → `VaultService` alimenta `parser/` con cada nota para construir
  en RAM el grafo inicial (`graph/`) y el índice de texto plano (`search/`), descartando el
  cuerpo completo tras indexar → `VaultService` retorna el DTO de resumen de bóveda →
  `src-tauri` lo serializa hacia la UI.
- **Lectura y renderizado bajo demanda (`UI -> IPC -> Core -> Disco -> Puro -> IPC -> UI`)**:
  Al seleccionar una nota, la UI invoca su carga por ruta relativa → `src-tauri` llama a
  `VaultService` → `storage/` verifica que la ruta pertenezca a la bóveda y lee el `.md` desde
  disco → `VaultService` ejecuta `parser/` (resolución de `[[wikilinks]]`), `renderer/`
  (generación y sanitización de HTML únicamente para esa nota activa) y consulta `graph/`
  (backlinks y enlaces rotos asociados) → el DTO resultante o un `VaultError` tipado regresa
  serializado por `src-tauri` hasta `ipc.ts` y la UI.
- **Edición y escritura atómica (`UI -> IPC -> Core -> Disco -> RAM -> IPC -> UI`)**:
  Al guardar cambios, la UI envía el Markdown editado → `src-tauri` invoca `VaultService` →
  `storage/` valida la ruta contra *path-traversal* y ejecuta la escritura atómica
  (`archivo temporal -> sync en disco -> rename`), coordinando la supresión o filtrado de eco
  sobre su propia escritura → confirmada la persistencia en disco, `VaultService` re-ejecuta
  `parser/`, actualiza incrementalmente `graph/` y `search/` en RAM, produce el HTML sanitizado
  actualizado si la vista lo requiere y confirma la operación a la UI con DTOs tipados.
- **Sincronización reactiva por cambios externos (*File Watcher*)**
  (`Disco -> Storage -> Core -> RAM -> Evento IPC -> UI`):
  Cuando un editor externo, Git o el sistema operativo crea, modifica, renombra o elimina un
  archivo `.md` dentro de la bóveda, el *File Watcher* en `storage/` captura el evento nativo,
  descarta rutas fuera de la raíz autorizada o archivos no relevantes y entrega un evento de
  dominio a `VaultService`. `VaultService` relee el archivo afectado desde `storage/` (si sigue
  existiendo), recalcula enlaces en `parser/`, sincroniza incrementalmente `graph/` y `search/`
  en RAM (o purga la entrada si fue eliminado) y emite una notificación agnóstica de dominio
  (definida mediante tipos/traits de `domain.rs`) que `src-tauri` captura y despacha como
  evento IPC hacia `ipc.ts` para refrescar la UI en caliente sin acoplar `vault_core` a Tauri.

### Reglas Estrictas de Dependencia entre Módulos

El grafo de dependencias en tiempo de compilación es acíclico y de cumplimiento obligatorio:

- **Frontera entre paquetes del workspace**:
  - `src/` ÚNICAMENTE DEBE comunicarse con el backend a través de `src/services/ipc.ts` usando
    las definiciones espejo de `src/types/contracts.ts`.
  - `src-tauri/` PUEDE depender de `tauri` y de la interfaz pública de `crates/vault_core`
    (`VaultService` y tipos de `domain.rs`), pero `crates/vault_core` TIENE PROHIBIDO depender
    de `tauri`, de `src-tauri/` o de cualquier librería de interfaz gráfica.
- **Frontera interna en `crates/vault_core/src/` (Matriz Zero-Collision)**:
  - `domain.rs` es la base compartida libre de dependencias hacia el resto del crate: define
    DTOs, `VaultError` y traits/puertos, y NO DEBE importar `service.rs` ni ningún submódulo.
  - `storage/`, `renderer/`, `parser/`, `graph/` y `search/` ÚNICAMENTE PUEDEN importar
    `domain.rs` (además de `std` y crates externos propios de su función); TIENEN
    ESTRICTAMENTE PROHIBIDO importarse entre sí o importar `service.rs`.
  - `service.rs` (`VaultService`) es el único módulo autorizado en todo `vault_core` para
    importar simultáneamente `domain.rs`, `storage/`, `renderer/`, `parser/`, `graph/` y
    `search/`.

```text
Dependencias permitidas dentro de crates/vault_core/src/:

                     +------------------+
                     |    service.rs    |  (VaultService: único coordinador)
                     +------------------+
                      /   /    |    \   \
                     v   v     v     v   v
            storage/ parser/ renderer/ graph/ search/   (PROHIBIDO importarse entre sí)
                     \   \     |     /   /
                      v   v    v    v   v
                     +------------------+
                     |    domain.rs     |  (DTOs, VaultError, traits; 0 deps internas)
                     +------------------+
```

## Core Principles

### I. Separación Estricta Core vs. UI (NO NEGOCIABLE)

- Toda la lógica de negocio, reglas de dominio y procesamiento de notas DEBE residir
  exclusivamente en la librería Rust pura `crates/vault_core`, la cual NO DEBE declarar
  dependencias de Tauri ni de ningún runtime o framework de interfaz gráfica.
- La capa `src-tauri` DEBE actuar únicamente como un adaptador delgado de comandos y eventos
  IPC entre `vault_core` y la interfaz de usuario.
- Cada comando IPC definido en `src-tauri` NO DEBE superar las 15 líneas de código efectivo y
  TIENE PROHIBIDO contener lógica de negocio, transformaciones de dominio o validaciones que
  pertenezcan a `vault_core`.

**Justificación**: Aislar el dominio en un crate puro evita acoplamiento al shell de escritorio,
acelera los ciclos de compilación y pruebas en Rust, y permite que el equipo evolucione el
núcleo y la interfaz liviana sin bloqueos cruzados.

### II. Aislamiento de Módulos — Zero-Collision (NO NEGOCIABLE)

- Dentro de `crates/vault_core/src/`, los módulos `storage/`, `renderer/`, `parser/`, `graph/`
  y `search/` TIENEN ESTRICTAMENTE PROHIBIDO importarse o invocarse directamente entre sí.
- Cada uno de estos cinco módulos ÚNICAMENTE DEBE depender de `crates/vault_core/src/domain.rs`
  (que define los DTOs, errores tipados y traits compartidos) y de crates externos acotados a
  su responsabilidad específica.
- El módulo `crates/vault_core/src/service.rs` (`VaultService`) DEBE ser el único coordinador
  autorizado para componer y orquestar llamadas entre `storage/`, `renderer/`, `parser/`,
  `graph/` y `search/`.

**Justificación**: En un desarrollo paralelo de 5 integrantes, prohibir dependencias laterales
elimina colisiones de merge, impide dependencias circulares y garantiza fronteras de propiedad
claras por módulo.

### III. Arquitectura Híbrida de Tres Capas

- El diseño interno del sistema DEBE respetar estrictamente tres capas con garantías distintas:
  - **Núcleo Funcional Puro (sin estado ni I/O)**: el renderizado de Markdown a HTML
    (`renderer/`) y la extracción/resolución de `[[wikilinks]]` (`parser/`) DEBEN implementarse
    como funciones deterministas puras, sin mutación global ni acceso a sistema de archivos.
  - **Núcleo Stateful en Memoria (RAM)**: el grafo de enlaces —incluyendo backlinks y enlaces
    rotos (`graph/`)— y el índice de búsqueda (`search/`) DEBEN mantenerse en memoria como
    estado derivado y 100 % reconstruible desde los archivos `.md` en disco.
  - **Capa de Storage y Frontera IPC**: el acceso atómico al sistema de archivos, el observador
    de cambios externos (*File Watcher*) en `storage/` y el despacho de comandos/eventos en
    `src-tauri` DEBEN concentrar todos los efectos laterales de entrada/salida.

**Justificación**: Separar funciones puras, estado efímero reconstruible e I/O real simplifica
la concurrencia, facilita pruebas unitarias sin infraestructura pesada y permite reconstruir el
estado ante modificaciones externas en la bóveda.

### IV. Integridad de Datos y Seguridad por Diseño (NO NEGOCIABLE)

- **Escritura atómica**: Toda escritura o modificación de archivos en disco DEBE ejecutarse de
  forma atómica siguiendo la secuencia `archivo temporal -> sync en disco -> rename` dentro del
  directorio destino.
- **Protección contra Path-Traversal**: Toda ruta recibida o derivada DEBE canonicalizarse y
  validarse contra el directorio raíz de la bóveda abierta; ninguna operación PUEDE leer,
  listar, escribir ni eliminar recursos ubicados fuera de dicha raíz (incluyendo escapes por
  `..` o enlaces simbólicos externos).
- **Sanitización obligatoria de HTML**: Todo HTML producido por el renderizador Markdown DEBE
  sanitizarse estrictamente antes de cruzar hacia la interfaz, bloqueando `<script>`,
  `<iframe>`, `<object>`, `<embed>`, atributos de eventos inline y esquemas URI ejecutables.
- **Frontera IPC libre de pánicos**: Ningún comando o manejador IPC en `src-tauri` PUEDE
  ejecutar `panic!`, ni usar `unwrap()` o `expect()` no verificados ante entradas o fallos de
  I/O; todo comando DEBE devolver errores tipados y serializables mediante `VaultError`.

**Justificación**: Las notas locales son datos irremplazables del usuario y el WebView ejecuta
contenido renderizado en un entorno de escritorio con acceso IPC; la atomicidad evita pérdida
de datos y el blindaje de rutas, HTML y errores impide vulnerabilidades XSS/RCE o cierres
inesperados.

### V. Rendimiento y Huella Mínima de RAM

- Los archivos `.md` en el sistema de archivos local DEBEN ser la única fuente de verdad
  persistente de la bóveda.
- En memoria RAM ÚNICAMENTE DEBEN conservarse la estructura del grafo de rutas/enlaces y el
  índice de texto plano indispensable para ejecutar búsquedas rápidas; el cuerpo completo de
  las notas DEBE leerse bajo demanda.
- Queda ESTRICTAMENTE PROHIBIDO pre-generar o almacenar en caché en RAM el HTML renderizado de
  toda la bóveda; el HTML solo DEBE generarse para la nota actualmente visualizada.

**Justificación**: Acotar el estado residente en RAM al grafo e índice liviano mantiene un
consumo de memoria mínimo y constante frente al crecimiento de la bóveda, cumpliendo la promesa
de ligereza nativa de Rust y Tauri.

### VI. Desarrollo Paralelo Guiado por Contratos y Pruebas

- **Contrato congelado y tipado espejo**: Antes de implementar funcionalidades en paralelo, los
  DTOs, traits y variantes de `VaultError` DEBEN congelarse en `crates/vault_core/src/domain.rs`
  y reflejarse de forma idéntica en `src/types/contracts.ts`.
- **Aislamiento del Frontend mediante mocks**: Durante el desarrollo paralelo, la interfaz DEBE
  comunicarse exclusivamente a través de `src/services/ipc.ts`, operando contra mocks fieles a
  `contracts.ts` mientras los comandos reales de `src-tauri` se completan o integran.
- **Pruebas unitarias e integración con disco temporal**: Toda lógica en `crates/vault_core`
  DEBE contar con pruebas unitarias automatizadas. Los flujos de `storage/`, el *File Watcher*
  y la coordinación de `VaultService` DEBEN validarse con pruebas de integración automatizadas
  sobre bóvedas temporales reales creadas con `tempfile`.

**Justificación**: El enfoque *contract-first* con mocks desacopla el ritmo del frontend y del
núcleo en Rust, mientras que las pruebas sobre `tempfile` verifican atomicidad, permisos y
eventos reales del sistema operativo sin contaminar el entorno de desarrollo.

### VII. Exclusiones de Alcance Global (NO NEGOCIABLE)

- Queda ESTRICTAMENTE PROHIBIDO especificar, diseñar, preparar ganchos especulativos o
  implementar cualquiera de los siguientes elementos fuera de alcance:
  - Sistema de plugins o extensiones de terceros.
  - Editor WYSIWYG o modo *Live Preview* en línea sobre el mismo lienzo de edición.
  - Sincronización nativa o integrada en la nube.
  - Colaboración multiusuario en tiempo real.
  - Versión o soporte para dispositivos móviles.

**Justificación**: Congelar fronteras negativas protege al equipo de 5 personas frente a la
sobreingeniería y la desviación de alcance (*scope creep*), asegurando entregas enfocadas en un
gestor de notas Markdown de escritorio sólido, veloz y mantenible.

## Stack Tecnológico y Topología del Repositorio

- **Plataforma objetivo**: Aplicación de escritorio multiplataforma (Linux/Windows) con núcleo
  nativo en Rust (`crates/vault_core`), adaptador IPC liviano en Tauri (`src-tauri`) e interfaz
  web tipada en TypeScript (`src/`).
- **Topología obligatoria de código fuente**:
  - `crates/vault_core/src/domain.rs`: definiciones canónicas de DTOs serializables, traits de
    puertos internos y enum `VaultError`.
  - `crates/vault_core/src/parser/`: funciones puras de análisis de Markdown y extracción o
    resolución de `[[wikilinks]]`.
  - `crates/vault_core/src/renderer/`: funciones puras de conversión Markdown a HTML y
    sanitización de salida.
  - `crates/vault_core/src/graph/`: estructuras en RAM para grafo dirigido de notas, backlinks
    y detección de enlaces rotos.
  - `crates/vault_core/src/search/`: índice en RAM sobre texto plano y consultas de búsqueda.
  - `crates/vault_core/src/storage/`: operaciones atómicas de disco, guardia contra
    path-traversal y observador de archivos externos (*File Watcher*).
  - `crates/vault_core/src/service.rs`: `VaultService`, único orquestador del dominio.
  - `src-tauri/`: registro de estado Tauri, comandos IPC (máximo 15 líneas por comando) y
    puente de eventos del *File Watcher* hacia la UI.
  - `src/types/contracts.ts` y `src/services/ipc.ts`: tipos espejo del contrato IPC y cliente
    de comunicación con soporte de mocks para trabajo paralelo.
- **Restricción de red y privacidad**: `vault_core` opera 100 % offline sobre archivos locales y
  NO DEBE incluir clientes HTTP, telemetría remota ni servicios externos.

## Flujo de Trabajo SDD y Puertas de Calidad

- **Ejecución estricta bajo SDD (Spec-Driven Development)**: Todo cambio funcional del equipo
  de 5 personas DEBE seguir la secuencia documental `spec.md` → `plan.md` → `tasks.md` antes de
  su codificación. Ninguna tarea de implementación PUEDE contradecir el contrato aprobado.
- **Particionado paralelo del equipo**: La asignación de tareas en `tasks.md` DEBE alinearse
  con las fronteras físicas de módulos para permitir que los 5 integrantes trabajen en ramas o
  áreas independientes sin editar los mismos archivos de implementación simultáneamente. Toda
  modificación posterior a un contrato congelado (`domain.rs` / `contracts.ts`) DEBE aprobarse
  en un cambio atómico dedicado antes de actualizar los módulos consumidores.
- **Puertas de calidad obligatorias en cada Pull Request**:
  - Ejecución exitosa de `cargo test` en `crates/vault_core`, incluyendo pruebas unitarias de
    módulos puros/stateful y pruebas de integración con `tempfile`.
  - Verificación de *Zero-Collision*: cero importaciones cruzadas entre `storage/`, `renderer/`,
    `parser/`, `graph/` y `search/`, y cero dependencias de Tauri en `crates/vault_core/Cargo.toml`.
  - Verificación de frontera IPC: comandos en `src-tauri` con ≤ 15 líneas efectivas, cero lógica
    de negocio, retorno tipado con `VaultError` y ausencia de `panic!`, `unwrap()` o `expect()`
    no garantizados.
  - Verificación de seguridad y memoria: cobertura explícita de casos de path-traversal,
    payloads XSS en HTML renderizado, escritura atómica y ausencia de caché global de HTML.
  - Verificación de paridad de tipos entre `domain.rs`, `src/types/contracts.ts` y los mocks en
    `src/services/ipc.ts`.

## Governance

- **Supremacía y carácter vinculante**: Esta constitución prevalece sobre cualquier guía local,
  preferencia técnica individual o decisión en artefactos de feature. Los términos en
  mayúsculas `DEBE` / `DEBEN` (`MUST`) y `NO DEBE` / `PROHIBIDO` (`MUST NOT`) son obligatorios
  y no negociables; cualquier incumplimiento constituye un hallazgo **CRÍTICO** que bloquea la
  aprobación de planes y Pull Requests.
- **Procedimiento de enmienda**: Toda modificación a `.specify/memory/constitution.md` DEBE
  tramitarse en un Pull Request exclusivo que incluya justificación técnica, evaluación de
  impacto sobre `domain.rs`, `contracts.ts` y especificaciones vigentes, plan de migración si
  aplica, y aprobación explícita de al menos 4 de los 5 integrantes del equipo.
- **Política de versionado semántico (`MAJOR.MINOR.PATCH`)**:
  - `MAJOR`: Eliminación, debilitamiento o cambio incompatible de principios arquitectónicos,
    reglas de aislamiento *Zero-Collision*, garantías de seguridad o exclusiones de alcance.
  - `MINOR`: Incorporación de nuevos principios, secciones obligatorias o puertas de calidad.
  - `PATCH`: Mejoras de redacción, correcciones tipográficas o aclaraciones que no alteren las
    reglas normativas vigentes.
- **Revisión continua de cumplimiento**: Cada fase de planificación (`/speckit-plan`), análisis
  de artefactos (`/speckit-analyze`) y revisión de Pull Request DEBE validar explícitamente el
  cumplimiento de los Principios I al VII. Cualquier complejidad adicional dentro del alcance
  permitido DEBE justificarse por escrito demostrando que no vulnera el aislamiento de módulos
  ni el presupuesto mínimo de RAM.

**Version**: 1.1.0 | **Ratified**: 2026-12-08 | **Last Amended**: 2026-12-08
