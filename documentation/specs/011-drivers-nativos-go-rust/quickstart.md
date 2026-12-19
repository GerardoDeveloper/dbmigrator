# Quickstart: validar la feature 011

1. Spikes (`tasks.md` T001, T003 y T024): ejecutar y guardar la salida real en `documentation/PROGRESS.md`. El spike T001 solo valida que `go-mssqldb` conecta a SQL Server 2008 R2 con TLS 1.0 en las 4 plataformas; el sidecar Go de SQL Server **es necesario igual** (NC-011.1: un solo driver y autenticación integrada para todas las versiones). Si T001 falla en alguna plataforma, se registra la limitación con evidencia (SC-002).
2. `make verify` debe incluir `check:docs`; agregar una función TS, Go o Rust sin documentación y comprobar que falla; documentarla y comprobar que pasa. Para Java, lo mismo con Javadoc cuando exista el sidecar de la 014.
3. Levantar el sidecar Go de pruebas y ejecutar `npm run test:conformance -- --driver go` y `--driver ts`: mismos casos, mismo resultado.
4. Verificar que ningún secreto aparece en `argv`, entorno ni `stderr` del sidecar (test de la suite).
5. Matar el sidecar a mitad de una escritura de prueba: el resultado debe ser `commit_uncertain`, sin reintento.
