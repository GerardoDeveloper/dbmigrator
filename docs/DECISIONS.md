# Registro de decisiones

> Índice de ADRs y de decisiones de alcance. Las aclaraciones `NC-x.y` (99, todas resueltas) viven en el `spec.md` de cada feature, marcadas `[RESUELTO …]`; acá se registran solo las que cambian la arquitectura o el alcance. Se agrega una fila por decisión nueva, nunca se borra: una decisión que cambia se marca «Reemplazada por …».

## ADRs

| ADR | Título | Estado | Archivo |
|---|---|---|---|
| ADR-0002 | Shell Tauri 2 con sidecars Node (reemplaza Electron) | Aceptado | [`specs/012-shell-tauri-y-sidecar-node/adr-0002-shell-tauri.md`](../specs/012-shell-tauri-y-sidecar-node/adr-0002-shell-tauri.md) |
| ADR-0003 | Java como segundo lenguaje de sidecar para drivers | Aceptado | [`specs/014-sidecar-java/adr-0003-sidecar-java.md`](../specs/014-sidecar-java/adr-0003-sidecar-java.md) |
| ADR-0004 | CI/CD en GitHub Actions y distribución en AWS S3 + CloudFront | Aceptado | [`docs/adr/0004-ci-cd-y-despliegue.md`](adr/0004-ci-cd-y-despliegue.md) |
| ADR-0016 | Enmiendas 1.6.0, 1.6.1 y 1.6.2 de la constitución | Aceptado | [`docs/adr/0016-enmiendas-constitucion-1-6.md`](adr/0016-enmiendas-constitucion-1-6.md) |
| ADR-0005 | Spike 012 S1: Tauri 2 + Angular 22 + Material sobre WebKitGTK con sidecar Node | Propuesto (Linux x64 medido; Windows, ARM64, Debian y Fedora pendientes) | [`docs/adr/0005-spike-tauri-angular-webkitgtk.md`](adr/0005-spike-tauri-angular-webkitgtk.md) |
| ADR-0006 | Spike 012 S2: Node 24.21.0 + `better-sqlite3` como `externalBin` (`dbm-node`) | Propuesto (Windows, ARM64 y reinstalación NSIS pendientes) | [`docs/adr/0006-spike-empaquetado-node-sidecar.md`](adr/0006-spike-empaquetado-node-sidecar.md) |
| ADR-0007 | Spike 012 S4: seguridad del WebView, CSP sin `unsafe-inline` con Material, `node --permission` | Propuesto (cerrado en Linux; WebView2 pendiente) | [`docs/adr/0007-spike-seguridad-webview.md`](adr/0007-spike-seguridad-webview.md) |
| ADR-0008 | Spike 012 S3: procesos huérfanos (`stdin` + PDEATHSIG + job object + watchdog en `engine`) | Propuesto (Linux cerrado; Windows pendiente) | [`docs/adr/0008-spike-procesos-huerfanos.md`](adr/0008-spike-procesos-huerfanos.md) |
| ADR-0009 | Spike 012 S5: PDF en Rust con `krilla` como hijo `--render-pdf` | Propuesto (Windows pendiente) | [`docs/adr/0009-spike-pdf-en-rust.md`](adr/0009-spike-pdf-en-rust.md) |
| ADR-0010 | Spike 012 S6: `keyring` + contraseña maestra Argon2id y updater de Tauri (incluye T016) | Propuesto (Windows, rpm real y PAC pendientes) | [`docs/adr/0010-spike-almacen-claves-y-updater.md`](adr/0010-spike-almacen-claves-y-updater.md) |
| ADR-0011 | Spike 011 T001: TLS legacy con SQL Server (`go-mssqldb` frente a `tedious`) | Propuesto (falta la corrida contra 2008 R2 real) | [`docs/adr/0011-spike-tls-sqlserver-2008r2.md`](adr/0011-spike-tls-sqlserver-2008r2.md) |
| ADR-0012 | Spike 011 T003: mínimos reales de drivers Go (MySQL 5.x, MongoDB 4.0, `go-mssqldb`) | Propuesto (mínimos 2008–2016 pendientes) | [`docs/adr/0012-spike-minimos-drivers-go.md`](adr/0012-spike-minimos-drivers-go.md) |
| ADR-0013 | Spike 011 T024: bombeo SQL Server → PostgreSQL, mixto frente a directo | Propuesto (medido con 2019 como sustituto de 2008) | [`docs/adr/0013-spike-bombeo-mixto-vs-directo.md`](adr/0013-spike-bombeo-mixto-vs-directo.md) |
| ADR-0014 | Spike 014 T002: runtime `jlink` del sidecar Java (tamaño, arranque, memoria) | Propuesto (Linux x64 medido; resto pendiente) | [`docs/adr/0014-spike-runtime-jlink.md`](adr/0014-spike-runtime-jlink.md) |
| ADR-0015 | Spike 014 T003: dos `ojdbc` en cargadores aislados (no se descargan) | Propuesto | [`docs/adr/0015-spike-ojdbc-cargadores-aislados.md`](adr/0015-spike-ojdbc-cargadores-aislados.md) |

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
| 2026-12-13 | Flujo de ramas: los agentes suben siempre a `gerardo`; Gerardo fusiona `gerardo` → `develop`; `master` es la rama estable y de ella salen los tags de release. CI corre en PR y en push a las tres ramas; Dependabot apunta a `develop` | Usuario (rama `gerardo`); auditoría 2026-12-13 (resto, opción más simple) |
| 2026-12-13 | La regla de privacidad (nunca el email ni otro dato personal del usuario en `User-Agent`, cabeceras, URL o cuerpo de peticiones externas) rige para los agentes **y** para la app (updater y todo cliente HTTP); nombre genérico `DBMigrator/<versión>` | Usuario; ambigüedad de alcance resuelta por la opción más segura; 015 FR-035, constitución 1.6.2 (Art. V) |
| 2026-12-13 | **Enmienda 1.6.2 de la constitución** (parche de redacción): Art. IX nombra Java/Javadoc; Art. V incorpora la regla de privacidad; Gobernanza aclara la precedencia | Auditoría 2026-12-13; ADR-0016 |
| 2026-12-13 | MongoDB es obligatorio en la Etapa 10 (consecuencia de «sin MVP»); NC-013.7 «según demanda» queda reemplazado | Usuario (sin MVP); `supersede.md`; tareas MongoDB de 013 |
| 2026-12-13 | Reordenamiento de etapas por dependencias reales: 010 Fases 1–2 a la Etapa 1; codificador canónico de 008 (T002/T004/T006) a la Etapa 3; SQL Server de 004/011 a la Etapa 4; la Etapa 8 arranca al cerrar la 4 (necesita el Load Governor de 007); campaña final de 001 a la Etapa 11 | Auditoría 2026-12-13; `ROADMAP.md` |
| 2026-12-13 | Activación de CI por job según sus propias entradas (`detect` con `has-code`, `has-app`, `has-windows`, `has-aws`); nuevo job `test-aws`; los scripts de `scripts/ci/` rechazan un destino de AWS que no sea el emulador fuera del environment `production` (`aws-guard.sh`) | Auditoría 2026-12-13; 015 T021 |
| 2026-12-13 | Secretos: TruffleHog en CI y gitleaks dentro de `make verify` (FR-018 ajustado); escáneres por lenguaje en `make verify` | Auditoría 2026-12-13; 015 T027 |
| 2026-12-13 | **Desarrollo sin costo**: builds sin firmar hasta el primer release público (ahí se compra el certificado y se abre la cuenta de AWS de `infra/aws/`); SQL Server 2008–2016 con Developer (2014, 2016) y Express (2008, 2008 R2, 2012) en VM con ISOs de evaluación; runners propios con PCs del usuario; nube con créditos gratuitos (Db2 en RDS excluido, se decide antes de la Etapa 8); presupuesto de ~2.000 minutos de Actions: nightly semanal, Windows solo en `develop`/`master`/tags, integración y E2E no corren en push a `gerardo` | Usuario; hilo «Detallar las compras de la Etapa 0»; `docs/ci-cd.md` |
| 2026-12-13 | **Validación local**: la app y todas las pruebas corren en la PC del usuario sin pagar nada (`make verify`, integración, `test-aws`, E2E, `make dev`, instaladores sin firmar, `test-legacy-sqlserver` con Hyper-V). GitHub se usa para versionar (rama `gerardo`); Actions es un espejo y no hace falta para validar | Usuario; 015 FR-036, T028 |
| 2026-12-13 | ADR de las enmiendas 1.6.x renumerado de ADR-0005 a **ADR-0016** (chocaba con el ADR-0005 del spike S1) | Auditoría |
| 2026-12-13 | Spikes de la Etapa 0 (012 S1–S6, 011 T001/T003/T024, 014 T002/T003): resultados en ADR-0005 a ADR-0015, todos «Propuesto» hasta que Gerardo los acepte y lleguen las corridas de Windows, ARM64 y SQL Server 2008 R2. ADR-0002 se mantiene (012 S7: no se dispara su condición de revisión) | Etapa 0 |
| 2026-12-13 | Contenedor `dev` sobre Ubuntu 22.04 (piso de glibc de los binarios Linux, ADR-0005) con toolchains fijados por versión y SHA-256 por arquitectura en `docker/dev/tools.lock`; Go se baja como módulo `golang.org/toolchain` | 015 T001 |
| 2026-12-13 | El job `test-aws` de CI se activa solo cuando el RPM de AWS Emulator está fijado (sin el marcador `pendiente.invalid`); fijar el RPM lo hace una persona porque este entorno no llega a `downloads.aws.com` | 015 T021, `ci.yml` |
| 2026-12-13 | `infra/aws/.terraform.lock.hcl` versionado (proveedor `hashicorp/aws` 6.75.0, hashes `h1` de linux_amd64, linux_arm64, windows_amd64 y darwin_arm64, tomados de releases.hashicorp.com y verificados contra `SHA256SUMS`) | Etapa 0 |
| 2026-12-13 | Pendiente de decidir por Gerardo: formato Linux principal del updater (ADR-0005 propone `deb`/`rpm`; ADR-0010, AppImage), `Channel` en vez de eventos globales core→UI (toca FR-013 de la 012), cargador de `ojdbc` con vida de proceso (toca 014 T007) y la brecha de PAC/proxy con autenticación del updater (FR-017 de la 012) | Spikes de la Etapa 0 |
| 2026-12-13 | Excepciones a FR-014 en el contenedor `dev`: los paquetes de `apt` no se fijan por versión (los acota el digest de la base); el compilador de Rust se fija a través del SHA-256 del manifiesto de su canal, que lista el hash de cada componente | Revisión de `code-reviewer`, 015 T001 |
| 2026-12-13 | CI busca secretos con gitleaks (imagen fijada por digest) en lugar de TruffleHog: el repositorio usa objetos SHA-256 y TruffleHog no puede abrirlo. Las claves falsas sembradas en pruebas van en `.gitleaksignore` | CI de la Etapa 0 (job «Búsqueda de secretos» en rojo) |
| 2026-12-13 | El job de revisión de dependencias de CI corre solo si el repo es público: en un repo privado la API exige GitHub Advanced Security (403) y el proyecto es de costo cero; cubren el hueco los escáneres por lenguaje de la 015 | CI del PR 1 |
| 2026-12-14 | **Enmienda 1.7.0 de la constitución** (menor): Art. XVIII, patrones de diseño (creacionales, estructurales, de comportamiento, y Repository/CQRS/Unit of Work/Pipeline) elegidos por el problema: el agente elige el más acorde a la solución e implementación, o ninguno, y lo nombra con su porqué; formas prohibidas (Singleton global, Service Locator, E/S en `domain`, reintento en Decorator/Proxy, Factory con `switch` por motor, herencia profunda). Art. XIII: los patrones del catálogo ya no requieren ADR; sí los que agregan capa, almacén o infraestructura | Usuario; 015 FR-037, SC-010, T029; ADR-0017 |
| 2026-12-18 | **Enmienda 1.7.1 de la constitución** (parche): el Art. XVIII nombra Strategy como el patrón a usar cuando un algoritmo o política tiene dos o más variantes intercambiables (composición, selección en el *composition root*, por registro o por *capabilities*, nunca por `if` de motor; *contract tests* compartidos); no se usa con una sola variante | Usuario; 015 FR-037; ADR-0017 (addendum) |
