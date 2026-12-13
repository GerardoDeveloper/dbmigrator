# Especificación de Feature: Calidad de código, pruebas adversariales, Docker, OWASP y documentación

**Rama de feature**: `015-calidad-pruebas-docker`
**Creada**: 2026-12-13
**Estado**: Aprobada por el usuario como requisito transversal — **añadida tras la conversión**; rige para **todas** las features y **todos** los lenguajes (TypeScript, Angular, Go, Java, Rust). Constitución 1.6.2 (artículos XIII a XVII desde 1.6.0; flujo por tarea desde 1.6.1; privacidad del usuario en el Art. V desde 1.6.2; ver `docs/adr/0016-enmiendas-constitucion-1-6.md`).
**Entrada**: pedido del usuario del 2026-12-13 (buenas prácticas, arquitectura simple, idioma del código y de los comentarios, pruebas unitarias/integración/E2E que intentan romper el código, todo en Docker, documentación para cualquier nivel escrita por modelos económicos, OWASP, emulación de servidores de producción endurecidos).

> Evidencia de lo que puede y no puede correr en Docker: `research.md`.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — Un desarrollador nuevo arranca en minutos (P1)
Como desarrollador (junior, semi senior o senior) quiero clonar el repositorio y, con Docker como único requisito, compilar, probar y abrir la app.

**Escenarios**:
1. **Dado** un equipo con solo Docker y Git, **cuando** ejecuto `docker compose run --rm dev make verify`, **entonces** se instalan los toolchains fijados (Node, Rust, Go, Java) dentro del contenedor y pasan lint, tipos, tests unitarios y de integración.
2. **Dado** el mismo equipo, **cuando** sigo `docs/onboarding.md`, **entonces** entiendo la arquitectura y hago mi primer cambio sin preguntar a nadie.

### Historia 2 — Las pruebas intentan romper el código (P1)
Como responsable de calidad quiero que un agente distinto del que escribió el código escriba pruebas con el objetivo de **romperlo**, para que el agente desarrollador corrija lo que encuentren.

**Escenarios**:
1. **Dado** una función nueva, **cuando** el agente de pruebas trabaja, **entonces** cubre las categorías de FR-011 (no solo el camino feliz) y reporta los fallos al agente desarrollador.
2. **Dado** un test que falla, **cuando** el desarrollador lo corrige, **entonces** cambia el código, no el test; debilitar o borrar un test requiere la aprobación del agente revisor con justificación escrita.

### Historia 3 — Migraciones contra servidores como los de producción (P1)
Como operador quiero que las pruebas de migración se hagan contra servidores configurados como en producción (TLS obligatorio, usuarios con permisos mínimos, límites, auditoría, redes segmentadas, fallas de red) para descubrir errores que no aparecen contra una base de pruebas abierta.

### Historia 4 — Documentación que entiende cualquiera (P2)
Como desarrollador de cualquier nivel quiero documentación clara, concisa y con ejemplos, en español de Argentina.

### Casos límite
- Un motor sin imagen de contenedor posible (Db2 for z/OS, IBM i): se prueba con contratos emulados y en el entorno real del cliente; queda declarado en la matriz.
- Funciones exclusivas de Windows (SSPI, Credential Manager, instalador NSIS, WebView2): requieren una VM o *runner* Windows (ver `research.md`).
- Una API de AWS que AWS Emulator todavía no implementa (responde `501 Not Implemented`) o que reproduce con baja fidelidad: la prueba se marca como excepción en `docs/docker-excepciones.md` y se cubre con la corrida real mensual (NC-013.6) o con la prueba de humo del release; nunca se reemplaza por otro emulador sin un ADR (FR-027).

## Requisitos *(obligatorio)*

> Los requisitos FR-026 en adelante se numeran por fecha de alta (pedidos del usuario del 2026-12-13) y se ubican junto al tema que amplían, no en orden numérico. En particular, FR-034 (rigor) figura antes que FR-033 (delegación) porque refina el ciclo de autocorrección de FR-029 a FR-032, y FR-035 (privacidad) va después de FR-033.

### Calidad de código (Art. XIII)
- **FR-001**: Todo el código, en todos los lenguajes, sigue POO donde el lenguaje la usa (TypeScript, Angular, Java), **principios SOLID**, **Clean Code**, KISS, YAGNI y DRY; composición antes que herencia; inyección de dependencias por constructor; sin estado global mutable. En Go y Rust se aplican los equivalentes idiomáticos (interfaces pequeñas, composición, *traits*), sin forzar jerarquías de clases.
- **FR-002**: Límites medibles en todos los lenguajes: funciones ≤ 40 líneas, ≤ 3 parámetros (o un objeto de parámetros), complejidad ciclomática ≤ 10, archivos ≤ 300 líneas, anidamiento ≤ 3 niveles. Se verifican con el linter de cada lenguaje (ESLint/angular-eslint, golangci-lint, Checkstyle/PMD/Error Prone, Clippy) y bloquean el CI.
- **FR-003**: **Arquitectura mantenible, estable y simple**: la hexagonal de §4 es la única; no se agregan capas, patrones ni abstracciones sin un problema concreto que resolver y un ADR. Ante dos diseños que cumplen, se elige el más simple de entender.
- **FR-004**: **Revisión de código obligatoria** antes de fusionar: la hace un agente revisor distinto del autor (`.claude/agents/code-reviewer.md`) con la lista de `docs/code-review-checklist.md` (diseño, SOLID, nombres, errores, seguridad OWASP, pruebas, documentación, rendimiento). Sin aprobación del revisor y CI verde, no se fusiona.

### Idioma (Art. XIII)
- **FR-005**: **Código en inglés**: identificadores, nombres de archivos, mensajes de *commit* y mensajes de log técnicos.
- **FR-006**: **Comentarios y documentación en español de Argentina (`es-AR`, con voseo)**: comentarios del código, TSDoc/GoDoc/Javadoc/rustdoc, `README`, guías y ADR. Reemplaza la resolución de NC-011.2 (que decía inglés). La interfaz y los reportes usan el mismo idioma (`es-AR`, NC-010.2).
- **FR-007**: Los comentarios son **simples, claros, descriptivos y cortos**: explican el **porqué** y el contrato, no repiten lo que el código ya dice; oraciones completas y cortas; sin jerga innecesaria; un término técnico se usa igual en todo el proyecto (glosario en `docs/glosario.md`).

### Pruebas (Art. XIV)
- **FR-008**: Cada lenguaje tiene las tres capas: **unitarias**, **de integración** (con bases reales en contenedores) y **E2E** (la app completa). Herramientas: Vitest y Angular Testing Library (TS/Angular), `go test` (Go), JUnit 5 (Java), `cargo test` (Rust), WebDriver con `tauri-driver` (E2E).
- **FR-009**: **Separación de roles**: el agente que escribe las pruebas adversariales (`.claude/agents/test-breaker.md`) **no** es el que escribió el código. Trabaja primero desde la especificación y el contrato (caja negra) y después mirando el código (caja blanca) para buscar ramas sin cubrir.
- **FR-010**: **Objetivo de las pruebas: romper el código.** El ciclo es: el agente de pruebas escribe pruebas → las que fallan se informan con su reproducción mínima → el agente desarrollador corrige el código → se repite hasta que el agente de pruebas no encuentra fallos nuevos en una ronda completa.
- **FR-011**: Para **cada** función, método o componente, las pruebas cubren como mínimo, cuando aplique: camino feliz; valores límite (0, 1, máximo, máximo+1, vacío); entradas inválidas y de tipo incorrecto; nulos y faltantes; Unicode difícil (combinantes, emoji, RTL, `NUL`, BOM); tamaños extremos; precisión numérica y temporal (NaN, ±Infinity, -0, años 0001 y 9999, husos y cambios de horario); errores de dependencias (red caída, *timeout*, respuesta corrupta, disco lleno); concurrencia y orden (carreras, reintentos, cancelación a mitad); idempotencia (repetir la operación); seguridad (inyección SQL, rutas `../`, secretos en logs, tamaños maliciosos); y recuperación tras caída.
- **FR-012**: Técnicas obligatorias además de los casos de FR-011: **pruebas basadas en propiedades** (fast-check, `rapid`, jqwik, proptest), **fuzzing** de todo parser y deserializador (fast-check, fuzzing nativo de Go, Jazzer, cargo-fuzz) y **mutation testing** con puntaje mínimo por capa (Stryker, gremlins, PIT, cargo-mutants). El puntaje de mutación no puede bajar entre versiones.
- **FR-013**: Una prueba que falla nunca se borra, saltea ni debilita para que pase; si el revisor acepta que la prueba estaba mal, la corrección se documenta en el PR.

### Ciclo de autocorrección de los agentes (Art. XIV)
- **FR-029**: Después de cada cambio, el agente que lo hizo corre un **ciclo de autocorrección** antes de pasarlo a `test-breaker` y otra vez sobre los hallazgos de `test-breaker`: correr las pruebas que cubren el cambio y luego `make verify` en Docker; si algo falla, leer la salida completa y los logs (contenedores, `stderr` de los sidecars, reportes) y corregir el código; repetir hasta que todo pase. Se invoca con `/autocorregir` (`.claude/commands/autocorregir.md`) y está descrito en `CLAUDE.md`.
- **FR-030**: Si el cambio toca la UI, el ciclo incluye **probarla en el navegador**: `make dev-web` sirve el renderer Angular con el IPC simulado; el agente la abre en Chrome (Claude in Chrome en el equipo, o Playwright con Chromium en el perfil `test-e2e`), recorre el flujo afectado y exige cero errores y cero advertencias nuevas en la consola, peticiones sin fallos, una captura revisada y `axe-core` sin fallos bloqueantes. Como Chrome no es el WebView de la app (WebKitGTK/WebView2), el ciclo cierra con el E2E de `tauri-driver`.
- **FR-031**: **Límite y salida**: como máximo 5 intentos por falla, y corte inmediato si el mismo error se repite 3 veces sin cambios. Al cortar, el agente registra lo que probó y la salida real en `handoff.md` y `docs/PROGRESS.md` y pide ayuda a una persona. El ciclo nunca habilita: debilitar o saltear pruebas (FR-013), apagar reglas, cambiar la especificación, usar claves de firma o aprobar releases (NC-011.6), llamar a AWS real (FR-026) ni conectarse a producción. `.claude/settings.json` permite los comandos del ciclo y bloquea los de publicación y firma.

- **FR-032**: **Memoria viva**: `CLAUDE.md` tiene una sección «Lecciones aprendidas». Cada falla corregida o que corta el ciclo de FR-031 se registra en la tabla «Qué falló y por qué» de `handoff.md` y, si su causa se puede repetir, como lección en `CLAUDE.md` con formato fijo de una línea (área, síntoma, causa, regla, origen, veces). Antes de agregar, el agente busca una lección con la misma causa y la actualiza en lugar de duplicarla. Máximo 40 lecciones; una lección con 3 repeticiones o el límite alcanzado se promueve a regla vía `docs/DECISIONS.md`. Ninguna lección afloja la constitución ni la especificación, ni contiene secretos o datos personales.

- **FR-034**: **Rigor, no parches**: una solución **mediocre** se descarta entera y se rehace desde la especificación con lo aprendido. Es mediocre si llega al límite de FR-031 por diseño; si necesita un parche (caso especial puntual, error tragado, espera que esconde una carrera, cast para callar al compilador, regla apagada, duplicación); si acumula 3 correcciones o más, o `test-breaker` le encuentra fallas en 3 categorías de FR-011 o más en una ronda; si `code-reviewer` la marca «rehacer»; o si su autor no puede explicar por qué funciona. No lo es un detalle con corrección local. Al rehacer: primero la lección (FR-032); se descarta el código de producción del componente, nunca las pruebas ni la especificación; el contador del ciclo vuelve a cero; una sola reescritura por tarea, y si la segunda también es mediocre se pide ayuda a una persona.

### Delegación en subagentes
- **FR-033**: El agente principal orquesta y delega las tareas aisladas en subagentes para mantener limpio su contexto: búsquedas y lecturas amplias (`Explore`), pruebas y logs (`verify-runner`, Haiku, nuevo), pruebas adversariales (`test-breaker`), revisión (`code-reviewer`), documentación (`doc-writer`, Haiku, o `doc-writer-arquitectura`, Sonnet, para arquitectura y ADR) y spikes. Cada pedido indica objetivo, alcance y formato de respuesta (conclusión, `archivo:línea`, extracto real de hasta 30 líneas); hasta 3 subagentes en paralelo; un subagente no delega. No se delegan decisiones, aprobaciones humanas ni nada de firmas o releases. Un resultado sin salida real no cuenta, y solo el principal escribe `handoff.md` y las lecciones de `CLAUDE.md` (FR-032).

### Privacidad del usuario (Art. V)
- **FR-035**: **Nunca** se envía el email ni otro dato personal del usuario en el `User-Agent`, en ninguna cabecera, URL o cuerpo de una petición a un servicio externo. Rige para los **agentes** (búsquedas web, `curl`, `gh`, MCP) y para la **app** (updater, comprobación de versión y cualquier cliente HTTP, incluidos los drivers y sidecars). Si un servicio pide un contacto en el `User-Agent`, se usa el nombre genérico de cliente `DBMigrator/<versión>` o se le pregunta al usuario. Verificación: (a) una regla de `check:forbidden` rechaza un literal de email dentro de un `User-Agent`, de una cabecera HTTP o de una URL en el código y los scripts; (b) un punto de la lista de revisión (`code-review-checklist.md`) y de la plantilla de PR; (c) los agentes de `.claude/agents/` repiten la regla en su texto, porque no heredan con seguridad el contexto de `CLAUDE.md`. Limitación declarada: la regla (a) detecta literales, no datos armados en ejecución; ahí valen la revisión y una prueba que inspecciona las cabeceras salientes del cliente HTTP de la app.

### Validación local sin costo (decisión del usuario, 2026-12-13)
- **FR-036**: **Desarrollo y validación local sin costo**: todo se valida en el PC del desarrollador con herramientas gratuitas. Corren localmente `make verify`, `make test-unit`, `make test-integration` y `make test-hardened` (bases de datos en `docker/compose.yaml`), `make test-aws` (contra AWS Emulator) y `make test-e2e`. Hay un camino documentado para correr la app de escritorio (`make dev`: `tauri dev` con los sidecars `core` y `engine`; `make dev-web`: Angular con IPC simulado) y para generar instaladores sin firmar (`make build-linux`, `make build-windows`). Las pruebas que necesitan Windows o SQL Server 2008–2016 corren en el PC del usuario con Hyper-V (`make test-legacy-sqlserver`): las VM se crean por script con SQL Server Developer (gratuita) para 2014 y 2016, Express para 2008, 2008 R2 y 2012, e ISOs de evaluación de Windows Server, sin suscripción de Visual Studio. Ninguna validación requiere una cuenta paga, una licencia ni GitHub Actions; CI repite los mismos targets de `make`. Lo que no puede correr localmente y sin costo (por ejemplo Db2 en RDS, la corrida real mensual de NC-013.6 o Teradata si no hay imagen gratuita) se lista en `docs/docker-excepciones.md` con su sustituto local.

### Todo en Docker (Art. XV)
- **FR-014**: Un **contenedor de desarrollo** (`.devcontainer/` + `docker/dev/Dockerfile`) con todos los toolchains fijados por versión y *hash*. Desarrollar, compilar, probar y generar la documentación no requiere instalar nada en el equipo salvo Docker.
- **FR-015**: `docker compose` con perfiles: `dev`, `test-unit`, `test-integration` (bases de datos), `test-hardened` (FR-019 a FR-022), `test-e2e` (app Linux con `xvfb` + `tauri-driver`), `docs` y `build-linux`. Para Windows, compilación cruzada del instalador NSIS con `cargo-xwin` dentro de Docker (experimental según Tauri; la firma se hace fuera).
- **FR-016**: La app de escritorio puede **correr** en Docker para desarrollo y pruebas (Linux, con salida gráfica por X11/Wayland o noVNC). Los usuarios finales la instalan de forma nativa.
- **FR-017**: Lo que **no puede** correr en Docker queda listado en `docs/docker-excepciones.md` con su alternativa (VM creada por script o entorno del cliente). Ver `research.md`. Nada se excluye sin entrada en esa lista.

### Seguridad (Art. XVI)
- **FR-018**: El proyecto cumple: **OWASP ASVS 5.0, nivel 2**, en los capítulos que aplican a una app de escritorio con procesos locales (validación y codificación, criptografía, manejo de secretos, errores y logs, configuración, dependencias, comunicaciones); **OWASP Top 10:2025** (con atención a A03 cadena de suministro y A10 manejo de condiciones excepcionales); **CWE Top 25**; y **CIS Benchmarks** para la configuración de los servidores de prueba. `docs/SECURITY.md` mapea cada control a su prueba. Herramientas en CI: SAST (Semgrep o CodeQL), análisis de dependencias por lenguaje (OSV-Scanner, `govulncheck`, `cargo audit`/`cargo deny`, OWASP Dependency-Check), búsqueda de secretos (gitleaks dentro de `make verify`, sobre el árbol de trabajo y el historial reciente; TruffleHog en CI, sobre el diff del PR, porque `ci.yml` ya lo usa), escaneo de imágenes (Trivy) y SBOM CycloneDX. Los escáneres por lenguaje (`govulncheck`, `cargo audit`/`cargo deny`, OWASP Dependency-Check) corren también dentro de `make verify`, no solo en CI.

### Emulación de producción (Art. XIV)
- **FR-019**: Todas las pruebas de migración origen → destino corren por defecto en el perfil **endurecido** (`test-hardened`). Un perfil relajado existe solo para depurar y nunca cuenta como prueba aprobada.
- **FR-020**: Cada servidor de prueba endurecido (`docker/hardened/<motor>/`) aplica, cuando el motor lo permite: TLS **obligatorio** con CA privada y validación de nombre de host (y variantes de TLS viejo para los perfiles legacy); usuarios con **permisos mínimos** (sin superusuario, solo los privilegios que necesita cada estrategia); política de contraseñas; configuración base de CIS Benchmark; **auditoría** activada; límites de conexiones, de memoria y de CPU del contenedor; *timeouts* de sentencia, de *lock* y de inactividad; *collation*, codificación y huso horario **no** predeterminados; *triggers*, *constraints*, seguridad por filas y columnas cifradas en el destino donde existan.
- **FR-021**: Red como en producción: redes Docker internas (el motor no expone puertos al equipo), acceso por **bastión SSH** cuando el perfil lo pide, fallas inyectadas con Toxiproxy (latencia, cortes, ancho de banda, paquetes perdidos), réplicas de lectura, y un dominio de pruebas (Samba AD) para Kerberos/NTLM.
- **FR-022**: Datos adversariales generados por script: Unicode difícil, longitudes máximas, nulos en todas las columnas que los admiten, valores numéricos y fechas extremos, LOB grandes, tablas sin PK, nombres de objetos con espacios, palabras reservadas y mayúsculas mixtas.

### Servicios de AWS en las pruebas (Art. XIV y XV)
- **FR-026**: Toda prueba que llama a una API de AWS (S3, CloudFront, IAM, STS, RDS y las que se sumen) corre contra **AWS Emulator** (`aws/aws-emulator`, el emulador local oficial de AWS, disponible desde noviembre de 2026), nunca contra una cuenta real. Alcance: los scripts de publicación y *rollback* (`scripts/ci/publish-aws.sh`, `smoke-release.sh`), la infraestructura de `infra/aws/` (`terraform apply` con los *endpoints* apuntados al emulador) y los perfiles de servicio `aws-rds` y `aws-aurora` de la 013 (API de control y flujo del token IAM). Las únicas llamadas a AWS real son la publicación aprobada por una persona y la corrida mensual de NC-013.6.
- **FR-027**: Forma de uso: servicio `aws-emulator` en `docker/compose.yaml`, activo en los perfiles `test-integration` y `test-hardened`. AWS no publica una imagen: se construye desde `docker/aws-emulator/Dockerfile` con el paquete RPM oficial (canal LTS) **fijado por versión y *hash*** (FR-014), en las variantes x86_64 y aarch64. El contenedor corre sin privilegios, con límite de 2 GiB de memoria, en la red interna de Docker (el puerto 9297 se publica solo en `127.0.0.1` cuando hace falta), con telemetría apagada (`EMULATOR_TELEMETRY=off`) y con el CA autofirmado que genera el emulador pasado a los SDK por `AWS_CA_BUNDLE` (nunca se desactiva la verificación TLS). Los SDK se apuntan con `AWS_ENDPOINT_URL`. El estado vive en memoria: cada prueba crea sus recursos y no depende de corridas anteriores.
- **FR-028**: Límite declarado: AWS Emulator **no sirve para probar seguridad** (puede aceptar pedidos que AWS rechazaría y no evalúa las políticas de IAM como AWS). Los controles de `docs/ci-cd.md` que dependen de IAM (por ejemplo, que el rol de publicación no pueda borrar objetos) se verifican con análisis estático de la política (Terraform/`checkov` o equivalente) y en la cuenta real, no con el emulador. `docs/SECURITY.md` lo indica en cada control afectado.

### Documentación (Art. XVII)
- **FR-023**: Estructura: `README.md` (qué es y cómo arrancar en 5 minutos), `docs/onboarding.md`, `docs/arquitectura.md` (con diagramas), un `README.md` por módulo, `docs/glosario.md`, índice de ADR, guías de pruebas, de seguridad y de Docker, y solución de problemas. Cada documento dice al principio a quién va dirigido y qué conocimientos supone.
- **FR-024**: Estilo: claro, detallado donde hace falta, conciso, con ejemplos ejecutables, en español de Argentina (`es-AR`); entendible para un desarrollador junior sin aburrir a un senior.
- **FR-025**: **Modelo que escribe la documentación**: siempre un modelo económico, **Claude Haiku** (documentación de rutina: módulos, funciones, guías) o **Claude Sonnet** (documentos que exigen razonar sobre varias partes: arquitectura, ADR); **nunca Opus ni Fable**. Se implementa con los agentes `.claude/agents/doc-writer.md` (Haiku) y `.claude/agents/doc-writer-arquitectura.md` (Sonnet) y la regla correspondiente en `CLAUDE.md`. Ningún control automático puede verificar qué modelo escribió un texto: la regla se cumple por proceso y se declara en el PR.

### Entidades clave
- **HardenedProfile**: motor, versión, controles de FR-020 aplicados, controles no disponibles (con motivo).
- **AdversarialFinding**: prueba, entrada mínima que reproduce el fallo, resultado esperado, resultado obtenido, estado.

## Criterios de éxito *(obligatorio)*
- **SC-001**: Con solo Docker y Git, un desarrollador nuevo ejecuta `make verify` en verde en menos de 30 minutos (descargas incluidas).
- **SC-002**: Cada lenguaje supera su umbral de *mutation score* y ninguna versión lo baja.
- **SC-003**: El 100 % de las pruebas de migración aprobadas corrieron en el perfil endurecido.
- **SC-004**: `docs/SECURITY.md` tiene una prueba asociada a cada control de ASVS nivel 2 que aplica.
- **SC-005**: Cada función y módulo tiene documentación en español; `check:docs` pasa en todos los lenguajes.
- **SC-006**: Ninguna prueba de CI usa credenciales de una cuenta real de AWS; todas las pruebas que tocan APIs de AWS pasan contra AWS Emulator o figuran como excepción en `docs/docker-excepciones.md`.
- **SC-007**: Cada entrada de `docs/PROGRESS.md` indica los intentos del ciclo de autocorrección y, si el cambio tocó la UI, que la consola de Chrome quedó sin errores.
- **SC-008**: Ninguna petición saliente de la app ni de los agentes lleva el email ni otro dato personal del usuario; `check:forbidden` falla ante un literal de email en un `User-Agent`, cabecera o URL (FR-035).
- **SC-009**: Con solo Docker (Linux) o Docker Desktop con Hyper-V (Windows 11 Pro), un desarrollador valida la app y todas las pruebas sin cuentas ni pagos, sin depender de GitHub Actions (FR-036).

## Aclaraciones
Ninguna abierta: los pedidos del usuario se aplican tal cual (incluidos los del 2026-12-13 de usar AWS Emulator en las pruebas, FR-026 a FR-028, el ciclo de autocorrección de los agentes, FR-029 a FR-031, la memoria viva en `CLAUDE.md`, FR-032, la delegación en subagentes, FR-033, la regla de rigor, FR-034, y la regla de privacidad del usuario, FR-035). Excepción declarada (no aclaración): lo que no puede correr en Docker (FR-017).
