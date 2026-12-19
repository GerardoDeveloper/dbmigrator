# CLAUDE.md — DBMigrator

Contexto persistente para Claude Code. Resumen de las reglas de las secciones 4.2, 4.3, 9.3, 10, 16, 19, 20, 25, 27 y 28 del spec original (requisito §0.8). El texto completo está en `.specify/memory/constitution.md` y `.specify/memory/anexos/`.

## Al iniciar cada sesión
1. Leer `documentation/handoff.md` (dónde quedó la sesión anterior), `documentation/ESTADO-VIGENTE.md` (una página con lo que rige hoy), `.specify/memory/constitution.md`, `documentation/ROADMAP.md`, `documentation/PROGRESS.md` y `documentation/DECISIONS.md`.
2. Leer la sección «Lecciones aprendidas» al final de este archivo antes de tocar código.
3. Al terminar la sesión, actualizar `documentation/handoff.md` con el estado nuevo (reescribir, no acumular historia).
4. Trabajar por feature en `documentation/specs/NNN-*/` siguiendo `tasks.md` en orden; no avanzar de fase sin cumplir sus criterios de aceptación.

## Reglas críticas (resumen)
- **Prioridades**: integridad > seguridad > no afectar producción > trazabilidad > rendimiento > comodidad de UI.
- **Carpetas** (001 FR-007a): toda la documentación (specs, ADR, registros de trabajo) vive en `documentation/`; en la raíz solo quedan este `CLAUDE.md`, `README.md` y la configuración de herramientas. Todo el código de la app vive en `src/`, en dos carpetas: `src/frontend/` (UI Angular, la capa `renderer`) y `src/backend/` (todo lo demás: capas TS en `src/backend/<capa>/`, drivers en `src/backend/drivers/{proto,go,jvm}/` y el shell Tauri/Rust con el PDF en `src/backend/shell/`). Las rutas viejas del texto congelado (`src/renderer`, `src-tauri`, `drivers/`, `docs/`, `specs/`) se traducen con `.specify/memory/supersede.md`. Una feature nueva de Spec-kit se crea en `documentation/specs/NNN-*/`, no en `specs/`.
- **Capas** (matriz de §4.2): `domain` no importa nada; `application` solo `domain`/`shared`; `infrastructure` y `plugins` no se importan entre sí; `renderer` solo importa `shared`. Prohibido `if/switch` por motor o importar drivers fuera de `src/backend/plugins`. Si algo necesita romper la regla, falta un puerto.
- **Memoria O(1)**: nunca cargar tablas o resultados completos (`.all()`, `fetchAll`, `toArray()`, `rows.push()` acumulativo).
- **Números y fechas**: `bigint`/*string* decimal, nunca `Number()` sobre ellos; nunca `Date` para datos migrados; sesiones en UTC.
- **TypeScript**: estricto, sin `any`, sin `@ts-ignore`, `unknown` + Zod en los bordes; `Result<T,E>` para errores esperados; `AbortSignal` en toda operación larga.
- **SQL**: valores parametrizados; identificadores solo vía `quoteIdent` sobre la lista blanca introspectada.
- **Seguridad**: secretos solo en `core` (sidecar Node) → motor por tubería enmarcada; nunca al WebView ni al shell Rust, logs, trazas ni reportes. Origen siempre solo-lectura. TLS `verify-full` por defecto.
- **Privacidad del usuario**: nunca enviar el email del usuario (ni otro dato personal suyo) en el `User-Agent` ni en ninguna cabecera, URL o cuerpo de una petición a un servicio externo. Si un servicio pide un contacto en el `User-Agent`, usá un nombre genérico de cliente (por ejemplo `DBMigrator/<versión>`) o preguntale al usuario.
- **Fallas ambiguas**: nunca reintento automático; clasificar como `commit_uncertain` / `recovery_required` (el comportamiento exacto de la parada de emergencia en ese caso es NC-009.1).
- **Trazabilidad**: registrar la intención antes de cada efecto; solo main escribe en `trace.db`.
- **Tests**: en el mismo commit; 10 técnicas de §16.2; jamás `.skip`/`.only`/borrar/debilitar tests; deterministas.
- **Documentación**: toda función, método y closure con nombre (también privados) en TS/Go/Java/Rust lleva TSDoc/GoDoc/Javadoc/rustdoc con resumen, parámetros, retorno, errores, efectos y el porqué; sin doc no pasa `verify`. No parafrasear el cuerpo: documentar contrato e invariantes. Ver `documentation/specs/011-drivers-nativos-go-rust/documentation-standard.md`.
- **Drivers**: el lenguaje del driver de cada motor (TS, Go o Java) está en la matriz de `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`; los casos dudosos se deciden con `decision-framework.md` y se registran en `documentation/adr/drivers/<motor>.md` antes de codificar. Rust no se usa para drivers (Art. XII); no migrar un motor que funciona. Sin lógica de negocio en sidecars.
- **Patrones de diseño** (Art. XVIII, 015 FR-037): diseñá con patrones creacionales, estructurales y de comportamiento, y con Repository, CQRS, Unit of Work o Pipeline cuando encajen. No hay lista fija: escribí el problema en una oración y elegí **el más acorde a la solución e implementación**, o ninguno si el código simple alcanza. **Strategy** (1.7.1): si un algoritmo o política tiene dos o más variantes intercambiables (carga, consistencia, conversión de tipos, Load Governor, formato de reporte…), usá Strategy por composición —interfaz común, una implementación por variante inyectada, elegida en el *composition root*, por registro o por *capabilities*— en vez de `if`/`switch` acumulados o herencia; todas las variantes pasan la misma suite de *contract tests*; con una sola variante, no. Nombralo con su porqué en el doc de la clase o módulo (`Patrón: Strategy, porque …`) y en el PR. Prohibido: Singleton global (`getInstance()`, estático mutable; la instancia única se crea en el *composition root* y se inyecta), Service Locator, E/S en `domain`, reintentos dentro de un Decorator o Proxy, Factory con `switch` por motor, herencia profunda. ADR solo si agrega capa, almacén o infraestructura (CQRS con base de lectura separada, Event Sourcing, bus). Guía: `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`.
- **README** (015 FR-039): mantené el `README.md` de la raíz creado y al día con buenas prácticas: qué es, estado, requisitos, inicio rápido con comandos `make` probados, estructura (`src/frontend/`, `src/backend/`, `documentation/`), pruebas, enlaces a `documentation/`, cómo contribuir y licencia. Se actualiza en el mismo commit que cambia algo de lo que describe; lo redacta `doc-writer` y `code-reviewer` rechaza un README desactualizado. Lo mismo para el `README.md` de cada módulo.
- **Clean Code**: funciones ≤ 40 líneas y ≤ 3 params, archivos ≤ 300 líneas, sin números mágicos, sin `TODO`/stubs en fases cerradas.
- **UI**: tokens e i18n únicamente; estados vacío/carga/error; WCAG 2.2 AA; ninguna acción destructiva con un clic ni con Enter.
- **Metodología** (Art. XIX, 015 FR-038, ADR-0018): antes de empezar, clasificá el cambio. **SDD** (spec → plan → tareas → implementación, en `documentation/specs/NNN-*/`) para funcionalidad nueva, cambio del comportamiento esperado o de un contrato. **ODD** (flujo de corrección; el nombre es del proyecto y rige esta definición) para un defecto contra la spec vigente: (1) escribí una prueba que reproduce el fallo y falla por su causa, antes de tocar código; (2) la causa en una línea; (3) fix mínimo en el código, nunca en la prueba ni en la spec; (4) mismas puertas que una tarea (autocorrección, `test-breaker` acotado, `make verify`, `code-reviewer`); (5) registro breve en `documentation/PROGRESS.md`, commit `fix(<ámbito>): …`, fila en `documentation/handoff.md` y lección si se puede repetir. **Corte a SDD**: toca más de un módulo, cambia un contrato (puerto, IPC/Zod, protocolo de sidecar, esquema de App DB o TraceStore, reporte, API de plugins), cambia el comportamiento esperado o suma una dependencia. Si la spec está mal o es ambigua, `/speckit-clarify` y SDD; nunca ajustes la spec al código. Ante la duda, SDD. Un fallo dentro de una tarea de SDD es parte de su ciclo de autocorrección, no un ODD.
- **Alcance**: implementar exactamente lo especificado; ideas a `documentation/IDEAS.md`; ambigüedad → opción más segura y simple + ADR.

## Verificación
`make verify` (dentro de Docker) es el comando paraguas: corre `npm run verify` y los equivalentes de Go (`go vet`, `golangci-lint`, `go test`), Java (Gradle `check`) y Rust (`cargo clippy`, `cargo test`), más `check:docs`. `npm run verify` = parte TS/Angular: lint + typecheck + depcruise + knip + unit + test:inventory + check:forbidden (§28.1/§28.5; §5.1 agrega `test:native`: ver NC-001.5). Registrar la **salida real** en `documentation/PROGRESS.md`. No declarar «hecho» sin ejecutarlo. Todo se valida **en local**, en la PC del usuario y sin cuentas pagas (015 FR-036); GitHub Actions es un espejo y no hace falta para validar.

## Ciclo de autocorrección (015 FR-029 a FR-031)
Después de cada cambio, corregí vos mismo hasta que no queden errores. Comando: `/autocorregir`.
1. **Probá lo más chico primero** (delegalo en `verify-runner`, que te devuelve solo el resumen): el test o módulo que tocaste (`make test-unit`, `make test-integration`), después `make verify`. Todo dentro de Docker.
2. **Si algo falla, entendé antes de cambiar**: `verify-runner` lee la salida completa y los logs (`docker compose logs <servicio>`, `stderr` de los sidecars, reportes en `reports/`) y te devuelve el resumen; si te falta detalle, pedíselo a él en lugar de cargar el log entero. Escribí en una línea la causa que suponés y corregí **el código**, nunca la prueba.
3. **Si tocaste la UI, abrí el navegador**: levantá `make dev-web` (Angular con el IPC simulado) y recorré el flujo en Chrome (Claude in Chrome en el equipo o Playwright con Chromium en el perfil `test-e2e`). Revisá la consola (cero errores y cero advertencias nuevas), las peticiones de red, una captura de pantalla y `axe-core`. Chrome no es el WebView real: cerrá con el E2E de `tauri-driver` (`make test-e2e`).
4. **Repetí** volviendo a correr solo lo que falló, y `make verify` completo al final. Terminás cuando todo está en verde y la consola limpia.
5. **Límite**: a los **5 intentos** sobre la misma falla, o si el mismo error aparece **3 veces** sin cambios, pará. Anotá en `documentation/handoff.md` («Qué falló y por qué») y en `documentation/PROGRESS.md` qué probaste y la salida real, y pedile ayuda a una persona. No sigas probando a ciegas.

**Rigor, no parches (FR-034)**: si la solución sale **mediocre**, no la emparches: descartala entera y rehacela desde cero aplicando lo que aprendiste.
- **Cuenta como mediocre** cualquiera de estos casos:
  - Llegaste al límite del ciclo (5 intentos o 3 veces el mismo error) por un problema de diseño, no de entorno.
  - Para que pase necesitás un parche: un caso especial para una entrada puntual, un `catch` que traga el error, una espera o reintento que esconde una carrera, un `as`/`any`/`unwrap` para callar al compilador, apagar una regla o duplicar código.
  - El mismo componente acumula 3 correcciones o más en el ciclo, o `test-breaker` encuentra fallas en 3 categorías de FR-011 o más en una misma ronda.
  - `code-reviewer` lo marca **rehacer** (el problema está en el diseño, no en un detalle).
  - Pasa las pruebas, pero no podés explicar en dos oraciones por qué funciona.
- **No cuenta como mediocre** (se corrige en el lugar): un nombre, un comentario, el formato, un caso de prueba que faltaba o una falla puntual con causa clara y corrección local.
- **Cómo rehacer**:
  1. Escribí primero la lección: por qué falló el primer diseño (sección «Lecciones aprendidas»).
  2. Descartá el código de producción del componente con `git restore` o una rama nueva. Las pruebas y la especificación **no** se descartan: son la vara del nuevo intento, y las que agregó `test-breaker` se conservan.
  3. Rediseñá desde la especificación y el contrato, no desde el código descartado, y anotá en `documentation/PROGRESS.md` «reescritura» con el motivo.
  4. El nuevo intento arranca con el contador del ciclo en cero.
- **Alcance y tope**: se rehace el componente afectado, no el proyecto. Se permite **una** reescritura por tarea: si la segunda versión también sale mediocre, pará y pedile ayuda a una persona con las dos lecciones.

**Nunca, para salir del ciclo**: debilitar, saltear o borrar pruebas; apagar reglas de lint o de tipos; cambiar la especificación para que coincida con el código (una ambigüedad va a `/speckit-clarify`); tocar claves de firma, la clave del updater o aprobar un release (NC-011.6); usar AWS real (las pruebas van contra AWS Emulator, con `make test-aws`, que fuerza su *endpoint*); conectarse a bases de producción; editar archivos congelados. En los logs y capturas no copies secretos ni datos personales.

6. **Registrá lo aprendido** (memoria viva, FR-032): cada falla que corregiste o que te hizo cortar el ciclo va a la tabla «Qué falló y por qué» de `documentation/handoff.md`, y si su causa se puede repetir, a «Lecciones aprendidas» al final de este archivo. Ver las reglas de esa sección.

**Flujo por tarea**: código con sus pruebas → ciclo de autocorrección (si sale mediocre, reescritura desde cero, FR-034) → `test-breaker` intenta romperlo → ciclo de autocorrección sobre sus hallazgos → `make verify` en verde → `code-reviewer` aprueba → `doc-writer` documenta → entrada en `documentation/PROGRESS.md`.

## Delegación en subagentes (015 FR-033)
El agente principal es el **orquestador**: guarda el plan, toma las decisiones y hace los cambios que necesitan todo el contexto. Las tareas aisladas van a subagentes para que su contexto quede limpio: recibe conclusiones, no volcados de archivos ni de logs.

| Tarea aislada | Subagente |
|---|---|
| Búsquedas amplias y lectura de muchos archivos | `Explore` (integrado) |
| Correr pruebas o `make verify` y leer logs largos | `verify-runner` (Haiku) |
| Pruebas adversariales | `test-breaker` (Sonnet) |
| Revisión antes de fusionar | `code-reviewer` (Sonnet) |
| Documentación | `doc-writer` (Haiku) / `doc-writer-arquitectura` (Sonnet) |
| Spikes e investigación en la web | `general-purpose`, uno por spike |

**Cómo delegar**: el pedido es lo único que el subagente sabe. Decí el objetivo, los archivos o comandos, lo que ya descartaste y el formato de la respuesta: conclusión, `archivo:línea` y un extracto de la salida **real** de no más de 30 líneas. Las tareas independientes van en paralelo, con un máximo de 3 subagentes a la vez.

**No delegues**: una búsqueda que se resuelve con una o dos herramientas, las decisiones de diseño o de alcance, nada que necesite la aprobación de una persona, ni nada que toque firmas o releases. Un subagente no delega a otro.

**Lo que vuelve se verifica**: un «pasa» sin la salida real no cuenta. `verify-runner` guarda la salida completa en `reports/verify/<fecha-hora>.log`; la evidencia para `documentation/PROGRESS.md` es el comando, el código de salida, su resumen y esa ruta. Las fallas que encuentre un subagente las registra el principal en `documentation/handoff.md` y, si corresponde, como lección en `CLAUDE.md`: el principal es el único que escribe en esos dos archivos, para que no se pisen. `documentation/handoff.md`, las lecciones y las entradas de `PROGRESS.md` y `DECISIONS.md` son registros de trabajo del agente, no documentación en el sentido del Art. XVII: los puede escribir el agente principal, sea cual sea su modelo.

## Git y flujo de ramas
- **Todo lo que subas a GitHub va a la rama `gerardo`**, por defecto y sin excepción salvo que una persona pida otra cosa (pedido de Gerardo, 2026-12-13). Gerardo fusiona `gerardo` → `develop` cuando corresponde; `master` es la rama estable y de ella salen los tags de release, que crea una persona.
- Antes de empujar: `git fetch origin gerardo` y, si la rama remota avanzó (otro agente o hilo empujó), `git merge --no-edit origin/gerardo`. Nunca *force push* ni *rebase* sobre `gerardo`, `develop` o `master`.
- No abras PR contra `develop` ni `master` ni fusiones nada por tu cuenta: eso lo decide Gerardo. Detalle del flujo y de CI en `documentation/ci-cd.md`.

## Entorno
- Shell: **Tauri 2** (Rust, mínimo y sin lógica de negocio). La lógica TypeScript corre en sidecars Node 24.21.0 oficiales (`core` y `engine`); el WebView no tiene Node. Electron ya no se usa (ADR-0002; ver `documentation/specs/012-shell-tauri-y-sidecar-node/supersede.md`).
- Los tests que cargan `better-sqlite3` corren con el Node normal 24.21.0: `npx vitest run --project <p>`.
- Error de compilación nativa de `better-sqlite3` → reconstruir con el mismo Node que se empaqueta como sidecar antes de cualquier otro cambio.
- Test de integración fallido por entorno → `make db-up` (levanta los motores del perfil de prueba dentro de Docker; 015 T002) y reintentar; no modificar el test. `npm run db:up` del anexo B queda reemplazado (`supersede.md`).

## Aclaraciones pendientes
El spec original tenía inconsistencias detectadas durante la conversión; todas están resueltas y marcadas como `[RESUELTO: NC-x.y]` en cada `spec.md`. **Archivos congelados**: los cinco archivos originales de `documentation/` (`00-` a `04-`), `.specify/memory/anexos/` y los `research`, `implementation-details`, `contracts` y `data-model` con la cabecera «Texto sin modificar»; no se editan, se reemplazan por el índice de precedencia. El resto de `documentation/` (PROGRESS, DECISIONS, SECURITY, ci-cd, onboarding, etc.) es documentación viva. **Reglas de la feature 015 (constitución XIII–XVIII)**: código en inglés y comentarios/documentación en español de Argentina (`es-AR`); SOLID, Clean Code y la arquitectura más simple que cumpla; todo se ejecuta con Docker (`make verify` dentro del contenedor `dev`); después de escribir código, el agente `test-breaker` intenta romperlo y el agente desarrollador corrige el código (nunca la prueba); `code-reviewer` aprueba antes de fusionar; la documentación la escribe **solo** `doc-writer` (Haiku) o `doc-writer-arquitectura` (Sonnet), nunca Opus ni Fable; las pruebas de migración corren en `test-hardened`; OWASP según `documentation/SECURITY.md`. Las brechas pendientes por nivel (N0–N3) están en `documentation/ANALISIS-DE-BRECHAS.md`; no empezar la Fase 1 con brechas N0 abiertas. Los sidecars de drivers son Go y Java (`documentation/specs/014-sidecar-java/`, ADR-0003); Rust solo en el shell y el PDF. Antes de ubicar código nuevo, consultar `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`: decisiones en TS, E/S legacy y bombeo en Go, SO/shell/PDF en Rust, Angular solo UI. En `core`, `engine` y los drivers, `stdout` es solo del protocolo: nunca `console.log` (FR-005 de la 012). Cuando un texto fuente aparezca como «reemplazado» en `.specify/memory/supersede.md`, manda ese índice. No implementar sobre un punto pendiente sin resolverlo antes con `/speckit-clarify` y registrarlo en `documentation/DECISIONS.md`. La regla de «número de sección mayor prevalece» del spec original no autoriza a cerrar esos puntos en silencio.

## Lecciones aprendidas (memoria viva, 015 FR-032)
Este archivo es memoria viva: cada falla deja una lección para no repetir el error. `documentation/handoff.md` cuenta lo que falló **en la última sesión**; esta sección guarda lo que hay que recordar **siempre**.

**Cuándo escribir**: después de corregir una falla (prueba, `make verify`, build, consola de Chrome, revisión de `code-reviewer`) o de cortar el ciclo por el límite de intentos, si la causa podría repetirse en otra tarea. Un error de tipeo puntual no es lección; una suposición equivocada sobre una herramienta, un motor o una regla sí.

**Cómo escribir**:
1. Buscá primero en esta lista una lección con la misma causa. Si existe, **no agregues otra**: sumale 1 a «Veces», actualizá la fecha y, si hace falta, precisá la regla.
2. Si no existe, agregala al final con el número siguiente y este formato exacto, en una sola línea:
   `- **L-NNN** · <área> · Síntoma: <qué se vio> · Causa: <por qué pasó> · Regla: <qué hacer siempre, en imperativo> · Origen: <fecha>, <archivo o tarea> · Veces: <n>`
3. Escribí también la fila en la tabla «Qué falló y por qué» de `documentation/handoff.md` (sección del proyecto, archivo, qué falló, por qué, qué hacer).

**Límites**:
- Una lección nunca contradice ni afloja la constitución, la especificación ni las reglas de arriba; si hace falta cambiar una regla, va a `/speckit-clarify` y `documentation/DECISIONS.md`.
- Sin secretos, datos personales, rutas de equipos personales ni salidas largas: la lección dice la regla, no pega el log.
- Máximo 40 lecciones. Al llegar al límite, o cuando una lección llegue a «Veces: 3», el agente propone en `documentation/DECISIONS.md` pasarla a «Reglas críticas» o a la spec correspondiente, y la borra de esta lista solo después de esa promoción, dejando la referencia.
- Las lecciones se registran en `documentation/REVISION.md` solo cuando se promueven, no cada vez que se agregan.

### Lista
- **L-001** · Verificación · Síntoma: una validación (actionlint, `terraform validate`) no se pudo correr porque el entorno bloqueó la herramienta o su registro (`registry.terraform.io`) · Causa: se asumió que el entorno del agente tenía todas las herramientas y salida a todos los hosts · Regla: corré las validaciones dentro del contenedor `dev`, donde están fijadas; si un registro no es alcanzable, usá un espejo local verificado (`TF_CLI_CONFIG_FILE`) y declaralo en `documentation/handoff.md`; nunca las des por hechas sin correrlas · Origen: 2026-12-13, CI/CD e `infra/aws/`; última vez 2026-12-19, 015 T031 · Veces: 4
- **L-002** · Empaquetado Linux · Síntoma: el binario compilado en Ubuntu 24.04 no arranca en 22.04 (`GLIBC_2.39 not found`) · Causa: el binario exige el glibc de la máquina donde se compiló · Regla: compilá los binarios Linux en la distribución soportada más vieja (el contenedor `dev`, Ubuntu 22.04) y comprobá con `objdump -T` el piso de glibc · Origen: 2026-12-13, spike 012 S1 · Veces: 1
- **L-003** · CSP/Angular · Síntoma: estilos de Angular Material bloqueados por una CSP sin `unsafe-inline` · Causa: Tauri inyecta el nonce en las etiquetas `<style>` del HTML, no en `<script>`, y `CSP_NONCE` quedaba vacío · Regla: proveé `CSP_NONCE` leyendo el nonce de un `<style>` portador de `index.html`, no uses `style="..."` estático en plantillas y probá siempre con un control sin nonce · Origen: 2026-12-13, spike 012 S4 · Veces: 1
- **L-004** · Procesos hijos · Síntoma: `engine` y su driver sobreviven a la muerte del shell pese a la regla de `stdin` · Causa: un Node con el bucle de eventos bloqueado no lee el EOF y `PR_SET_PDEATHSIG` solo cubre al hijo directo y se ata al hilo que hizo el `fork` · Regla: poné un watchdog de `process.ppid` en un `worker_thread` de todo proceso Node intermedio y lanzá `core` desde el hilo principal del shell · Origen: 2026-12-13, spike 012 S3 · Veces: 1
- **L-005** · Drivers/Go · Síntoma: handshake TLS con EOF contra un servidor legacy, o un driver que deja de conectar tras actualizarlo · Causa: Go ≥ 1.22 apaga el intercambio de clave RSA, Go ≥ 1.23 rechaza certificados con serie negativa, y `go mod tidy`/`go get -u` suben el mínimo de servidor de drivers como mongo-driver · Regla: fijá cada driver con `go get mod@vX` y un comentario con su mínimo medido, y probá los motores legacy con `GODEBUG` explícito (`tlsrsakex`, `x509negativeserial`) · Origen: 2026-12-18, spike 011 T003 (mongo-driver/v2 2.4.2 exige MongoDB 4.2) · Veces: 2
- **L-006** · Java/drivers · Síntoma: un `URLClassLoader` con un driver JDBC no se recolecta tras `close()` · Causa: el driver deja raíces fuera de su cargador (MBeans de la plataforma, ejecutores creados en su inicialización estática); en ojdbc 19 y 23 no se liberan · Regla: no prometas descargar cargadores de drivers: un cargador por jar con vida de proceso, reinicio del sidecar al cambiar un jar, y toda prueba negativa con un control positivo (otro driver que sí se descarga) · Origen: 2026-12-13, spike 014 T003 · Veces: 1
- **L-007** · Docker · Síntoma: un `ADD --checksum` con un ARG vacío falla antes de la guarda y con un mensaje oscuro · Causa: BuildKit resuelve las fuentes de `ADD` al armar el grafo, antes de correr cualquier `RUN` · Regla: validá los pines obligatorios y descargá con verificación de hash en un `RUN` de una etapa previa, nunca con `ADD` atado a un ARG · Origen: 2026-12-13, 015 T021 · Veces: 1
- **L-008** · Entorno · Síntoma: builds y pruebas cortan con «No space left on device» · Causa: imágenes, volúmenes y `target/` de varios spikes llenaron el disco compartido · Regla: mirá `docker system df` y `df -h /` antes de builds grandes y borrá al terminar tus propios contenedores, volúmenes y `target-*` · Origen: 2026-12-13, Etapa 0 · Veces: 1
