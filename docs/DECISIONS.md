# Registro de decisiones

> Índice de ADRs y de decisiones de alcance. Las aclaraciones `NC-x.y` (99, todas resueltas) viven en el `spec.md` de cada feature, marcadas `[RESUELTO …]`; acá se registran solo las que cambian la arquitectura o el alcance. Se agrega una fila por decisión nueva, nunca se borra: una decisión que cambia se marca «Reemplazada por …».

## ADRs

| ADR | Título | Estado | Archivo |
|---|---|---|---|
| ADR-0002 | Shell Tauri 2 con sidecars Node (reemplaza Electron) | Aceptado | [`specs/012-shell-tauri-y-sidecar-node/adr-0002-shell-tauri.md`](../specs/012-shell-tauri-y-sidecar-node/adr-0002-shell-tauri.md) |
| ADR-0003 | Java como segundo lenguaje de sidecar para drivers | Aceptado | [`specs/014-sidecar-java/adr-0003-sidecar-java.md`](../specs/014-sidecar-java/adr-0003-sidecar-java.md) |
| ADR-0004 | CI/CD en GitHub Actions y distribución en AWS S3 + CloudFront | Aceptado | [`docs/adr/0004-ci-cd-y-despliegue.md`](adr/0004-ci-cd-y-despliegue.md) |

Los ADR por motor (`docs/adr/drivers/<motor>.md`) se crean en la etapa de cada motor, antes de escribir su código.

## Decisiones de alcance y de proceso

| Fecha | Decisión | Fuente |
|---|---|---|
| 2026-12-12 | Electron se reemplaza por Tauri 2 + sidecars Node | ADR-0002, feature 012 |
| 2026-12-12 | SQL Server, en todas sus versiones, va en el sidecar Go | NC-011.1 |
| 2026-12-12 | Motores ampliados: nube, Db2, Informix, SAP ASE, Teradata, HANA, Firebird, Access, dBase/FoxPro, Excel | Feature 013, NC-013.7 |
| 2026-12-13 | Java 25 LTS como segundo sidecar; Rust solo en el shell y el PDF | ADR-0003, NC-014.1 a NC-014.5 |
| 2026-12-13 | Oracle 12.1+ en TS Thin; anterior a 12.1 en Java con `ojdbc8` | NC-014.3 |
| 2026-12-13 | Calidad, pruebas adversariales, Docker y OWASP como reglas constitucionales (XIII–XVII) | Feature 015, constitución 1.6.0 |
| 2026-12-13 | Idioma de la UI, los comentarios y la documentación: español de Argentina (`es-AR`, con voseo) | Usuario |
| 2026-12-13 | **Sin MVP**: el sistema se desarrolla completo, por etapas, con todos sus motores y lenguajes | Usuario; `ROADMAP.md` |
| 2026-12-13 | `make verify` (en Docker) es el comando paraguas; `npm run verify` es su parte TS/Angular | Feature 015 |
| 2026-12-13 | El índice de precedencia pasa a `.specify/memory/supersede.md` | Revisión de organización |
| 2026-12-13 | Las pruebas que llaman a APIs de AWS corren contra **AWS Emulator** (oficial de AWS), no contra una cuenta real; no sirve para probar políticas de IAM | Usuario; feature 015 FR-026 a FR-028 |
| 2026-12-13 | Regla para agentes: nunca enviar el email del usuario en el `User-Agent` ni en otra parte de una petición externa | Usuario; `CLAUDE.md` |
| 2026-12-13 | Ciclo de autocorrección de los agentes: pruebas, logs y Chrome para la UI, hasta cero errores; máximo 5 intentos por falla o 3 repeticiones del mismo error, y después se pide ayuda | Usuario; feature 015 FR-029 a FR-031 |
| 2026-12-13 | `CLAUDE.md` es memoria viva: cada falla repetible deja una lección con formato fijo y sin duplicados; `handoff.md` registra las fallas de la sesión | Usuario; feature 015 FR-032 |
| 2026-12-13 | El agente principal delega las tareas aisladas en subagentes (nuevo `verify-runner` con Haiku) y recibe solo conclusiones verificables | Usuario; feature 015 FR-033 |
| 2026-12-13 | El flujo por tarea de `CLAUDE.md` (con ciclo de autocorrección, delegación y memoria viva) **refina** el paso 3 del flujo de trabajo de la constitución sin cambiar su orden ni sus controles; pendiente de incorporar en la próxima enmienda (1.6.1). **Reemplazada por la enmienda 1.6.1** | Usuario; feature 015 FR-029 a FR-033 |
| 2026-12-13 | `handoff.md`, las lecciones de `CLAUDE.md` y las entradas de `PROGRESS.md` y `DECISIONS.md` son registros de trabajo, no documentación del Art. XVII | Feature 015 FR-032 y FR-033 |
| 2026-12-13 | Rigor, no parches: una solución mediocre (criterios definidos) se descarta y se rehace desde la especificación; se conservan pruebas y spec; una reescritura por tarea | Usuario; feature 015 FR-034 |
| 2026-12-13 | **Enmienda 1.6.1 de la constitución** (parche): el flujo por tarea incorpora el ciclo de autocorrección, la regla de rigor, la delegación en subagentes y la memoria viva; el Art. XVII aclara que los registros de trabajo de los agentes no son documentación. Aprobada por el usuario | Usuario; feature 015 FR-029 a FR-034 |
