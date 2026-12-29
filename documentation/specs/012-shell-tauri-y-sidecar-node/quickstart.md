# Quickstart: validar la feature 012

1. Ejecutar los spikes S1–S6 y guardar la salida real en `documentation/PROGRESS.md`; no avanzar a la Fase 1 sin S1, S3 y S4 en verde en Linux x64 (ya están: ADR-0005, 0007 y 0008, aceptados el 2026-12-29). Lo de las otras plataformas no frena el arranque, pero nada se marca hecho ahí sin medirlo.
2. `npm run dev`: abre la ventana de Tauri, el sidecar `core` responde y `engine` emite latidos cada 2 s.
3. Matar el proceso del shell (`kill -9` / «Finalizar tarea»): en ≤ 5 s no debe quedar ningún `core`, `engine`, driver ni maquetador PDF.
3b. Reemplazar `engine.js` por una copia modificada: la app se niega a lanzarlo con un mensaje de integridad (FR-014).
3c. Forzar un fallo del maquetador PDF durante un Run: el shell y el Run siguen vivos (FR-015).
4. Matar `core`: el shell lo reinicia y la UI lo informa. Matar `engine`: `core` lo detecta y aplica §15.4.
5. Desde la consola del WebView intentar: invocar un comando no registrado, navegar a otro sitio, abrir una ventana, leer `process`/`require`. Todo debe fallar.
6. Buscar una credencial de prueba (canario) en `argv`, entorno, `stderr`, logs y trazas de todos los procesos: no debe aparecer.
7. Instalar sobre una versión anterior: los sidecars se reemplazan y `protocolVersion` incompatible se rechaza con mensaje claro.
