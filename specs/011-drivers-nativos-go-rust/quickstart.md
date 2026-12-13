# Quickstart: validar la feature 011

1. Spikes (`tasks.md` T001–T003): ejecutar y guardar la salida real en `docs/PROGRESS.md`. Si el spike T001 muestra que el driver TS ya conecta a SQL Server 2008 R2 con TLS 1.0 en las 4 plataformas, el sidecar de SQL Server **no** es necesario (marco, paso «regla de partida»).
2. `make verify` debe incluir `check:docs`; agregar una función TS, Go o Rust sin documentación y comprobar que falla; documentarla y comprobar que pasa.
3. Levantar el sidecar Go de pruebas y ejecutar `npm run test:conformance -- --driver go` y `--driver ts`: mismos casos, mismo resultado.
4. Verificar que ningún secreto aparece en `argv`, entorno ni `stderr` del sidecar (test de la suite).
5. Matar el sidecar a mitad de una escritura de prueba: el resultado debe ser `commit_uncertain`, sin reintento.
