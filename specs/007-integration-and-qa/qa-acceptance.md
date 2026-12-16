# Aceptación de escritorio de la fase 007

**Fecha** 2026-12-15 · **Código probado** `807fb48` · **Bóvedas** directorios descartables con Markdown real

## Windows

El recorrido usó el binario release con WebView2 e IPC nativo, compilado con Rust 1.100.1 y el frontend de Node 26.2.0. Complementa el [recorrido y benchmark inicial](./qa-windows.md).

| Caso | Evidencia |
|---|---|
| Renombrar la nota activa | El árbol y la pestaña mostraron `entrada-renombrada`. Se verificó que `entrada.md` dejó de existir y que el archivo bajo la nueva ruta conservó el Markdown. |
| Conservar mis cambios | El aviso mostró el borrador mientras el disco tenía la versión externa. Al elegir la acción, desapareció el aviso y el borrador quedó escrito en disco. |
| Recargar versión externa | Se generó un segundo conflicto. La versión externa quedó en el editor y en disco, y el borrador de esa prueba no se persistió. |
| Borrar la nota activa | La confirmación se abrió para la nota activa `borrar-qa.md`. El usuario informó que la eliminó. Se verificó que el archivo ya no existía en disco y que las otras dos notas se conservaron. |

## Linux

Ubuntu 24.04.1 LTS x86_64 sobre WSL2, kernel `5.15.167.4-microsoft-standard-WSL2`, GTK 3.24.41 y WebKitGTK 2.52.6. El binario Linux de depuración usó recursos frontend embebidos, `tauri/custom-protocol`, WebKitWebDriver, Xvfb y renderizado por software. El selector GTK recibió entrada en la ventana nativa. La automatización de las acciones de la app usó la interfaz web real y comprobó sus efectos en el disco de Linux. No se sustituyó el transporte de la aplicación.

| Caso | Evidencia |
|---|---|
| Abrir y editar | El selector GTK abrió la bóveda y el árbol mostró las notas. Pasaron los tres modos de vista y el autosave se verificó en el archivo. |
| Relaciones y búsqueda | Se navegó al destino del wikilink y de vuelta mediante el backlink. La búsqueda devolvió el archivo esperado. |
| Renombrar y borrar | El renombrado de la nota activa actualizó la selección y la ruta en disco. El borrado mostró la confirmación y eliminó el archivo del disco y del árbol. |
| Resolver conflictos | En ambos casos, el borrador siguió visible y el disco conservó la escritura externa hasta que se eligió una acción. «Conservar mis cambios» guardó el borrador. «Recargar versión externa» mostró la versión externa y conservó ese contenido en disco. |
| Watcher | La creación desde fuera de la aplicación apareció en el árbol. |

## Verificación automatizada

- **Windows** · `npm test` con Node 26.2.0 pasó con 37 pruebas. `npm run build` y `cargo build --release --locked -p markman_app --features tauri/custom-protocol` pasaron.
- **Linux** · `cargo build --offline --locked -p markman_app --features tauri/custom-protocol` y `cargo test --offline --locked --workspace --features tauri/custom-protocol` pasaron con Rust 1.100.1. Pasaron 55 pruebas, incluidas tres del adaptador. Quedaron omitidas dos pruebas de rendimiento en debug.

La aceptación Linux corresponde al binario ejecutado en WSL2 y Xvfb. Quedan fuera de este recorrido el empaquetado para una distribución independiente, la medición hasta una primera interacción efectiva y la verificación cronometrada de entrega del watcher en menos de un segundo.
