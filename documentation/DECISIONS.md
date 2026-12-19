# Registro de decisiones

> Índice de ADRs y de decisiones de alcance. Las aclaraciones `NC-x.y` (99, todas resueltas; 35 cerradas por «opción recomendada» esperan ratificación, ver el final de este archivo) viven en el `spec.md` de cada feature, marcadas `[RESUELTO …]`; acá se registran solo las que cambian la arquitectura o el alcance. Se agrega una fila por decisión nueva, nunca se borra: una decisión que cambia se marca «Reemplazada por …».

## ADRs

| ADR | Título | Estado | Archivo |
|---|---|---|---|
| ADR-0002 | Shell Tauri 2 con sidecars Node (reemplaza Electron) | Aceptado | [`documentation/specs/012-shell-tauri-y-sidecar-node/adr-0002-shell-tauri.md`](specs/012-shell-tauri-y-sidecar-node/adr-0002-shell-tauri.md) |
| ADR-0003 | Java como segundo lenguaje de sidecar para drivers | Aceptado | [`documentation/specs/014-sidecar-java/adr-0003-sidecar-java.md`](specs/014-sidecar-java/adr-0003-sidecar-java.md) |
| ADR-0004 | CI/CD en GitHub Actions y distribución en AWS S3 + CloudFront | Aceptado | [`documentation/adr/0004-ci-cd-y-despliegue.md`](adr/0004-ci-cd-y-despliegue.md) |
| ADR-0016 | Enmiendas 1.6.0, 1.6.1 y 1.6.2 de la constitución | Aceptado | [`documentation/adr/0016-enmiendas-constitucion-1-6.md`](adr/0016-enmiendas-constitucion-1-6.md) |
| ADR-0005 | Spike 012 S1: Tauri 2 + Angular 22 + Material sobre WebKitGTK con sidecar Node | Propuesto (Linux x64 medido; Windows, ARM64, Debian y Fedora pendientes) | [`documentation/adr/0005-spike-tauri-angular-webkitgtk.md`](adr/0005-spike-tauri-angular-webkitgtk.md) |
| ADR-0006 | Spike 012 S2: Node 24.21.0 + `better-sqlite3` como `externalBin` (`dbm-node`) | Propuesto (Windows, ARM64 y reinstalación NSIS pendientes) | [`documentation/adr/0006-spike-empaquetado-node-sidecar.md`](adr/0006-spike-empaquetado-node-sidecar.md) |
| ADR-0007 | Spike 012 S4: seguridad del WebView, CSP sin `unsafe-inline` con Material, `node --permission` | Propuesto (cerrado en Linux; WebView2 pendiente) | [`documentation/adr/0007-spike-seguridad-webview.md`](adr/0007-spike-seguridad-webview.md) |
| ADR-0008 | Spike 012 S3: procesos huérfanos (`stdin` + PDEATHSIG + job object + watchdog en `engine`) | Propuesto (Linux cerrado; Windows pendiente) | [`documentation/adr/0008-spike-procesos-huerfanos.md`](adr/0008-spike-procesos-huerfanos.md) |
| ADR-0009 | Spike 012 S5: PDF en Rust con `krilla` como hijo `--render-pdf` | Propuesto (Windows pendiente) | [`documentation/adr/0009-spike-pdf-en-rust.md`](adr/0009-spike-pdf-en-rust.md) |
| ADR-0010 | Spike 012 S6: `keyring` + contraseña maestra Argon2id y updater de Tauri (incluye T016) | Propuesto (Windows, rpm real y PAC pendientes) | [`documentation/adr/0010-spike-almacen-claves-y-updater.md`](adr/0010-spike-almacen-claves-y-updater.md) |
| ADR-0011 | Spike 011 T001: TLS legacy con SQL Server (`go-mssqldb` frente a `tedious`) | Propuesto (falta la corrida contra 2008 R2 real) | [`documentation/adr/0011-spike-tls-sqlserver-2008r2.md`](adr/0011-spike-tls-sqlserver-2008r2.md) |
| ADR-0012 | Spike 011 T003: mínimos reales de drivers Go (MySQL 5.x, MongoDB 4.0, `go-mssqldb`) | Propuesto (mínimos 2008–2016 pendientes) | [`documentation/adr/0012-spike-minimos-drivers-go.md`](adr/0012-spike-minimos-drivers-go.md) |
| ADR-0013 | Spike 011 T024: bombeo SQL Server → PostgreSQL, mixto frente a directo | Propuesto (medido con 2019 como sustituto de 2008) | [`documentation/adr/0013-spike-bombeo-mixto-vs-directo.md`](adr/0013-spike-bombeo-mixto-vs-directo.md) |
| ADR-0014 | Spike 014 T002: runtime `jlink` del sidecar Java (tamaño, arranque, memoria) | Propuesto (Linux x64 medido; resto pendiente) | [`documentation/adr/0014-spike-runtime-jlink.md`](adr/0014-spike-runtime-jlink.md) |
| ADR-0015 | Spike 014 T003: dos `ojdbc` en cargadores aislados (no se descargan) | Propuesto | [`documentation/adr/0015-spike-ojdbc-cargadores-aislados.md`](adr/0015-spike-ojdbc-cargadores-aislados.md) |
| ADR-0017 | Patrones de diseño elegidos por el problema (Art. XVIII) | Aceptado | [`documentation/adr/0017-patrones-de-diseno.md`](adr/0017-patrones-de-diseno.md) |
| ADR-0018 | Metodología SDD para construir y ODD para corregir (Art. XIX) | Aceptado | [`documentation/adr/0018-metodologia-sdd-y-odd.md`](adr/0018-metodologia-sdd-y-odd.md) |
| ADR-0019 | Precedencia lineal entre documentos, fuente de las versiones y del estado, y quién escribe qué (enmienda 1.8.1) | Aceptado | [`documentation/adr/0019-precedencia-y-fuente-de-estado.md`](adr/0019-precedencia-y-fuente-de-estado.md) |
| ADR-0020 | CLI headless `dbmigrator-cli` y aprobación desatendida para producción (feature 016) | Propuesto | [`documentation/adr/0020-cli-headless-y-aprobacion-desatendida.md`](adr/0020-cli-headless-y-aprobacion-desatendida.md) |
| ADR-0021 | Migración incremental solo lectura: modos `watermark` y `log`, sin modo `log` en PostgreSQL (feature 017) | Propuesto | [`documentation/adr/0021-migracion-incremental-solo-lectura.md`](adr/0021-migracion-incremental-solo-lectura.md) |
| ADR-0022 | Comparador sin migrar y estimador de tiempo y volumen (feature 018) | Propuesto | [`documentation/adr/0022-comparador-y-estimador.md`](adr/0022-comparador-y-estimador.md) |
| ADR-0024 | Mapeo a un destino existente: emparejar tablas y columnas de origen y destino (feature 019) | Propuesto | [`documentation/adr/0024-mapeo-a-destino-existente.md`](adr/0024-mapeo-a-destino-existente.md) |

Los ADR por motor (`documentation/adr/drivers/<motor>.md`) se crean en la etapa de cada motor, antes de escribir su código (ver [`documentation/adr/drivers/README.md`](adr/drivers/README.md)).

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
| 2026-12-13 | **Sin MVP**: el sistema se desarrolla completo, por etapas, con todos sus motores y lenguajes | Usuario; `documentation/ROADMAP.md` |
| 2026-12-13 | `make verify` (en Docker) es el comando paraguas; `npm run verify` es su parte TS/Angular | Feature 015 |
| 2026-12-13 | El índice de precedencia pasa a `.specify/memory/supersede.md` | Revisión de organización |
| 2026-12-13 | Las pruebas que llaman a APIs de AWS corren contra **AWS Emulator** (oficial de AWS), no contra una cuenta real; no sirve para probar políticas de IAM | Usuario; feature 015 FR-026 a FR-028 |
| 2026-12-13 | Regla para agentes: nunca enviar el email del usuario en el `User-Agent` ni en otra parte de una petición externa | Usuario; `CLAUDE.md` |
| 2026-12-13 | Ciclo de autocorrección de los agentes: pruebas, logs y Chrome para la UI, hasta cero errores; máximo 5 intentos por falla o 3 repeticiones del mismo error, y después se pide ayuda | Usuario; feature 015 FR-029 a FR-031 |
| 2026-12-13 | `CLAUDE.md` es memoria viva: cada falla repetible deja una lección con formato fijo y sin duplicados; `documentation/handoff.md` registra las fallas de la sesión | Usuario; feature 015 FR-032 |
| 2026-12-13 | El agente principal delega las tareas aisladas en subagentes (nuevo `verify-runner` con Haiku) y recibe solo conclusiones verificables | Usuario; feature 015 FR-033 |
| 2026-12-13 | El flujo por tarea de `CLAUDE.md` (con ciclo de autocorrección, delegación y memoria viva) **refina** el paso 3 del flujo de trabajo de la constitución sin cambiar su orden ni sus controles; pendiente de incorporar en la próxima enmienda (1.6.1). **Reemplazada por la enmienda 1.6.1** | Usuario; feature 015 FR-029 a FR-033 |
| 2026-12-13 | `documentation/handoff.md`, las lecciones de `CLAUDE.md` y las entradas de `PROGRESS.md` y `DECISIONS.md` son registros de trabajo, no documentación del Art. XVII | Feature 015 FR-032 y FR-033 |
| 2026-12-13 | Rigor, no parches: una solución mediocre (criterios definidos) se descarta y se rehace desde la especificación; se conservan pruebas y spec; una reescritura por tarea | Usuario; feature 015 FR-034 |
| 2026-12-13 | **Enmienda 1.6.1 de la constitución** (parche): el flujo por tarea incorpora el ciclo de autocorrección, la regla de rigor, la delegación en subagentes y la memoria viva; el Art. XVII aclara que los registros de trabajo de los agentes no son documentación. Aprobada por el usuario | Usuario; feature 015 FR-029 a FR-034 |
| 2026-12-13 | Flujo de ramas: los agentes suben siempre a `gerardo`; Gerardo fusiona `gerardo` → `develop`; `master` es la rama estable y de ella salen los tags de release. CI corre en PR y en push a las tres ramas; Dependabot apunta a `develop` | Usuario (rama `gerardo`); auditoría 2026-12-13 (resto, opción más simple) |
| 2026-12-13 | La regla de privacidad (nunca el email ni otro dato personal del usuario en `User-Agent`, cabeceras, URL o cuerpo de peticiones externas) rige para los agentes **y** para la app (updater y todo cliente HTTP); nombre genérico `DBMigrator/<versión>` | Usuario; ambigüedad de alcance resuelta por la opción más segura; 015 FR-035, constitución 1.6.2 (Art. V) |
| 2026-12-13 | **Enmienda 1.6.2 de la constitución** (parche de redacción): Art. IX nombra Java/Javadoc; Art. V incorpora la regla de privacidad; Gobernanza aclara la precedencia | Auditoría 2026-12-13; ADR-0016 |
| 2026-12-13 | MongoDB es obligatorio en la Etapa 10 (consecuencia de «sin MVP»); NC-013.7 «según demanda» queda reemplazado | Usuario (sin MVP); `supersede.md`; tareas MongoDB de 013 |
| 2026-12-13 | Reordenamiento de etapas por dependencias reales: 010 Fases 1–2 a la Etapa 1; codificador canónico de 008 (T002/T004/T006) a la Etapa 3; SQL Server de 004/011 a la Etapa 4; la Etapa 8 arranca al cerrar la 4 (necesita el Load Governor de 007); campaña final de 001 a la Etapa 11 | Auditoría 2026-12-13; `documentation/ROADMAP.md` |
| 2026-12-13 | Activación de CI por job según sus propias entradas (`detect` con `has-code`, `has-app`, `has-windows`, `has-aws`); nuevo job `test-aws`; los scripts de `scripts/ci/` rechazan un destino de AWS que no sea el emulador fuera del environment `production` (`aws-guard.sh`) | Auditoría 2026-12-13; 015 T021 |
| 2026-12-13 | Secretos: TruffleHog en CI y gitleaks dentro de `make verify` (FR-018 ajustado); escáneres por lenguaje en `make verify` | Auditoría 2026-12-13; 015 T027 |
| 2026-12-13 | **Desarrollo sin costo**: builds sin firmar hasta el primer release público (ahí se compra el certificado y se abre la cuenta de AWS de `infra/aws/`); SQL Server 2008–2016 con Developer (2014, 2016) y Express (2008, 2008 R2, 2012) en VM con ISOs de evaluación; runners propios con PCs del usuario; nube con créditos gratuitos (Db2 en RDS excluido, se decide antes de la Etapa 8); presupuesto de ~2.000 minutos de Actions: nightly semanal, Windows solo en `develop`/`master`/tags, integración y E2E no corren en push a `gerardo` | Usuario; hilo «Detallar las compras de la Etapa 0»; `documentation/ci-cd.md` |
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
| 2026-12-19 | **Enmienda 1.8.0 de la constitución** (menor): Art. XIX, metodología por tipo de cambio. SDD (ciclo Spec-kit completo) para funcionalidad nueva, cambio de comportamiento o de contrato; ODD, flujo de corrección definido por el proyecto (no es un estándar externo), para defectos: prueba que reproduce, fix mínimo, mismas puertas de calidad, registro breve. Corte a SDD si toca más de un módulo, cambia un contrato o el comportamiento esperado, o suma una dependencia; ante la duda, SDD | Usuario; 015 FR-038; ADR-0018 |
| 2026-12-19 | **Propuesta** (pendiente de Gerardo): L-001 llegó a «Veces: 3»; se propone pasarla a «Reglas críticas» de `CLAUDE.md` («una validación que el entorno no puede correr se declara pendiente en `documentation/handoff.md`, nunca hecha»). Hasta que se apruebe, sigue en la lista de lecciones | Regla de memoria viva, 015 FR-032 |
| 2026-12-19 | **Carpetas del repositorio** (pedido de Gerardo): toda la documentación pasa a `documentation/` (antes `docs/`, `specs/` y los registros de la raíz); quedan en la raíz `CLAUDE.md`, `README.md` (portada de GitHub) y las carpetas de herramientas (`.specify/`, `.claude/`, `.github/`, `docker/`, `infra/`, `scripts/`, `spikes/`). El código vive en `src/frontend/` (Angular) y `src/backend/` (TS, drivers Go y Java, shell Rust en `src/backend/shell/`): 001 FR-007a. La ubicación del shell y de los drivers dentro de `src/backend/` la **confirmó Gerardo** el 2026-12-19. Las rutas de los archivos congelados se traducen con `.specify/memory/supersede.md`. |
| 2026-12-19 | **README vivo** (pedido de Gerardo): los agentes crean y mantienen al día el `README.md` de la raíz (y los de cada módulo) con buenas prácticas y una estructura mínima fija; se actualiza en el mismo commit que cambia lo que describe. 015 FR-039 y T030, regla en `CLAUDE.md`, `doc-writer` y la lista de `code-reviewer`. |
| 2026-12-19 | **Spec-kit instalado y versionado** (pedido de Gerardo): `specify-cli` 1.5.1 de PyPI (canal oficial de Spec-kit) fijado por versión y *hash* en la imagen `dev`, con Python 3.13.18 instalado por `uv` 0.14.0 (Ubuntu 22.04 trae 3.10 y Spec-kit pide 3.11+). Se versionan las skills `/speckit-*` y las plantillas, adaptadas a `documentation/specs/`; `make speckit-init` las regenera sin pisar la constitución, `CLAUDE.md` ni `documentation/`. Alternativa descartada: instalar desde `git+https://github.com/github/spec-kit@vX` (exige git y no permite verificar las dependencias por *hash*). 015 FR-040 y T031. | Gerardo |
| 2026-12-19 | **Enmienda 1.8.1 de la constitución** (parche, aclaración): precedencia lineal (supersede → constitución con enmiendas → anexos → spec → plan → tasks; `ESTADO-VIGENTE.md` no normativo); versiones de herramientas desde `docker/dev/tools.lock`, `supersede.md` y los ADR (`research.md` es histórico); casilla de `tasks.md` como fuente del estado de una tarea; quién escribe documentación y quién registros de trabajo; `doc-writer` antes de `make verify`; paso 0 de sesión (`git fetch origin gerardo`) | Gerardo, análisis de riesgos 2026-12-19; ADR-0019 |
| 2026-12-19 | **Ledger** `dbm_batch_ledger` para lotes `commit_uncertain` (reemplaza la «tabla de control del destino» de §9.10) | Gerardo, análisis de riesgos 2026-12-19; NC-007.12 |
| 2026-12-19 | **Parada de emergencia**: plazo total de 10 s y `EMERGENCY_COMMIT_WAIT_MS=5000` (rango 1000–8000) | Gerardo, análisis de riesgos 2026-12-19; NC-009.6 |
| 2026-12-19 | **Codificación canónica**: decimal exacto sin redondeo; fecha/hora *naive* sin convertir; etiqueta de ancho para `float` y `-0` → `+0`; un tipo desconocido bloquea la Revisión; XML con Canonical XML 1.1 | Gerardo, análisis de riesgos 2026-12-19; NC-008.5, `documentation/CANONICAL_ENCODING.md` |
| 2026-12-19 | **Custodia de la clave maestra por el shell**: el shell la lee del almacén del SO, se la pasa a `core` una vez y la pone en cero; lo demás de los secretos queda en `core` | Gerardo, análisis de riesgos 2026-12-19; NC-012.9, ADR-0010 |
| 2026-12-19 | Go 1.27.5 fijado en `docker/dev/tools.lock` (estaba en 1.26.12, que contradecía la spec: 1.27.x) | Gerardo, análisis de riesgos 2026-12-19 |
| 2026-12-19 | `.gitattributes` versionado: fin de línea por tipo de archivo (LF para lo que corre en Linux/Docker, CRLF solo para scripts nativos de Windows) sin depender de `core.autocrlf` de cada equipo; los binarios no se tocan | Gerardo, análisis de riesgos 2026-12-19 |
| 2026-12-19 | `check-lessons` hace cumplir la promoción de lecciones (una lección con «Veces: 3» o la lista en 40 exige propuesta en este archivo) | Gerardo, análisis de riesgos 2026-12-19 |
| 2026-12-19 | CI: variables `HAS_GHAS`, `HAS_BENCH_RUNNER` y `HAS_HYPERV_RUNNER`; `.gitleaks.toml` reemplaza a `.gitleaksignore`; publicación en S3 con escrituras condicionales y reintento que completa una publicación parcial. Detalle en `documentation/ci-cd.md` | Gerardo, análisis de riesgos 2026-12-19 |
| 2026-12-19 | **Mejoras sumadas a la spec**: features nuevas 016 (CLI headless, programación de corridas, plantillas de plan), 017 (migración incremental solo lectura: carga base, deltas y corte con validación L1/L2 completa) y 018 (comparador de esquemas y datos sin migrar, estimador de tiempo y volumen); Etapa 12 del ROADMAP, que se cierra antes de la 11; §1.4 del texto original «Ampliado» en `supersede.md`; ideas en `IDEAS.md` (I-001 a I-008). Las NC-016.1–016.9, NC-017.1–017.8 y NC-018.1–018.10 se cerraron con la opción más segura y esperan ratificación | Gerardo («Aplica también todas las mejoras a los spec»); ADR-0020 a ADR-0022 |
| 2026-12-19 | **Mapeo a un destino existente** (feature 019, Etapa 12, orden 018 → 019 → 016 → 017): check opcional en el paso de mapeo para emparejar tablas y columnas de origen con las de un destino que ya existe y tiene otros nombres; pares 1:1 elegidos de la introspección real, sugerencia por nombre que el usuario confirma, tipos compatibles sin pérdida, solo `append`/`upsert`/`truncate_and_load`, sin DDL de estructura ni transformaciones | Gerardo, pedido del 2026-12-19; regla de tipos «compatible y sin pérdida» elegida por Gerardo (NC-019.3); ADR-0024 |

## Aclaraciones pendientes de ratificación por Gerardo

Estas 35 aclaraciones se cerraron con «opción recomendada» sin que Gerardo las revisara. Se puede implementar sobre ellas. Un cambio posterior a la ratificación pasa por `/speckit-clarify` y se registra acá. Las que cerró Gerardo en persona (NC-007.12, NC-008.5 y NC-009.6) no están en la lista. Algunas fueron reemplazadas después (ver `.specify/memory/supersede.md`); se listan igual hasta que Gerardo las ratifique o las cierre.

| NC | Resumen |
|---|---|
| NC-001.6 | Regla ESLint propia `dbm/no-literal-text` en lugar de `@angular-eslint/template/i18n` |
| NC-001.7 | CSP sin `unsafe-inline`: *nonce* de Angular y `inlineCritical` apagado; `unsafe-inline` solo para estilos y solo si el spike S4 lo exige |
| NC-001.8 | Lista cerrada de lo que `engine-host` puede importar de `infrastructure` (sin `trace-store`, `vault`, `settings`, `app-db` ni `report`) |
| NC-001.12 | Vitest como *runner* de todo, incluidos los componentes Angular |
| NC-001.13 | Licencia de la app propietaria (uso interno) por defecto; lista de licencias permitidas en dependencias |
| NC-002.9 | Canales IPC nuevos: `results:revalidate`, `results:rerunFailedTables`, `results:dropOldTables`, `results:listRejects` y `trace:rotate` |
| NC-002.10 | v1 con escritor único y una cadena HMAC; diseño v2 con una cadena por escritor y ancla periódica |
| NC-002.11 | Orden `validating` → reporte dentro de `finalization` → `completed` o `completed_with_warnings` |
| NC-003.1 | Confirmación tipada: nombre exacto de la base destino para producción o acción destructiva; 3 s extra si se dan las dos |
| NC-003.3 | Cada worker abre sus conexiones; `engine` pasa las credenciales por un `MessagePort` privado, una vez |
| NC-003.5 | Contraseña maestra olvidada sin recuperación («Restablecer vault» borra secretos y conserva perfiles); reglas de rotación durante un Run |
| NC-004.5 | Solo se declara «soportado» lo que pasa la matriz, probando el mínimo y el máximo de cada rango |
| NC-004.6 | MongoDB fuera de v1 (reemplazado después: obligatorio en la Etapa 10, por decisión de Gerardo) |
| NC-004.9 | MariaDB dentro de `plugins/mysql`, con detección de variante y *capabilities* propias |
| NC-004.10 | `DialectPlugin` como contrato único; plano de control siempre TS, plano de datos en proceso o por `SidecarDataPlane` |
| NC-005.1 | SQL Server 2016 fuera de soporte; la tabla de ciclo de vida pasa a ser dato |
| NC-005.2 | Certificados SHA-1: se fija la huella SHA-256 del certificado del servidor por perfil |
| NC-005.3 | Pruebas de SQL Server legacy en un *runner* Windows propio con Hyper-V y VM armadas con Packer |
| NC-006.1 | Transformaciones: constructor visual sobre el AST restringido; modo avanzado con SQL libre validado y sin subconsultas |
| NC-006.3 | `MigrationOptions` suma `autoResume` (desactivado por defecto) y `respectMaintenanceWindows` (`true`) |
| NC-006.4 | Canal `plan:confirm` con `previewHash` y `confirmationId`; `run:start` los exige |
| NC-006.6 | Objetos programables: solo se despliega lo «traducido y aprobado»; el resto se exporta como DDL |
| NC-007.4 | Nuevo `PhaseCode` `programmable_objects` después de `cutover` (12 códigos de fase) |
| NC-010.1 | Íconos Material Symbols y gráficos Apache ECharts (`ngx-echarts`) |
| NC-010.4 | Catálogos JSON con mensajes ICU (Transloco), compartidos entre Angular y `core` |
| NC-011.3 | Puerto `DriverTransport` y adaptador `infrastructure/driver-ipc`; matriz de §4.2 ampliada |
| NC-011.4 | Protobuf para `engine` ⇄ drivers, con `buf breaking` en CI |
| NC-011.5 | Sin redistribuir Oracle Instant Client (reemplazado después por NC-014.3) |
| NC-013.6 | Pruebas de contrato por servicio en cada PR y una corrida real mensual en nubes que paga una persona |
| NC-013.7 | Orden de versiones de motores ampliados (MongoDB reemplazado después por decisión de Gerardo) |
| NC-014.1 | Runtime Java (`jlink`) dentro del instalador |
| NC-014.2 | Excepción de licencia solo para `GPL-2.0-with-classpath-exception` del runtime Java |
| NC-014.3 | Oracle anterior a 12.1 en Java con `ojdbc8`; 12.1+ en TS Thin; sin `go-ora` |
| NC-014.4 | Excel con Apache POI en el sidecar Java |
| NC-014.5 | Se retira el binario Go nativo; sidecars solo Go y Java |

Además, las 27 aclaraciones de las features 016, 017 y 018 (NC-016.1 a 016.9, NC-017.1 a 017.8 y NC-018.1 a 018.10) esperan ratificación de Gerardo, igual que 10 de las 11 de la feature 019 (NC-019.1 a 019.11; NC-019.3 ya la eligió Gerardo); cada `spec.md` las lista en «Aclaraciones» y sus puntos dudosos en «Contradicciones encontradas».
| 2026-12-19 | **Enmienda 1.9.0 de la constitución** (menor): el Art. XVIII exige **Atomic Design** en la UI (`shared-ui/` con átomos, moléculas, organismos y templates agnósticos, páginas en la feature como únicas que conectan stores, `OnPush`, prueba aislada por componente, reglas de `depcruise` y angular-eslint) y nombra **Repository** (datos propios persistentes) y **Adapter** (toda tecnología externa) cuando son pertinentes. Storybook no se exige (queda como idea I-009) | Usuario; 015 FR-037, FR-041, SC-011, T032; 010 FR-011, T016; ADR-0017 (addendum 1.9.0) |
| 2026-12-19 | **Enmienda 1.10.0 de la constitución** (menor): Art. II, **módulos genéricos y agnósticos en el backend** para los cuatro lenguajes (TS `src/backend/lib/`, Go `internal/lib/`, Java `jvm/lib/` con `module-info`, Rust `shell/crates/`); `lib` no importa capas de la app, `shared`, Tauri ni motores; la importan `application`, `infrastructure`, `plugins`, `engine-host` y `main`; genérico no es especulativo. Aclaraciones del agente: el Adapter de una tecnología vive en la capa que lo usa, nunca en `lib`; `lib` no importa `shared` porque lleva los contratos de la app | Usuario; 015 FR-042, SC-012, T033; ADR-0023 |
