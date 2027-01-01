# Handoff entre sesiones

> Ayuda memoria para el próximo agente. Leelo **antes** que cualquier otro archivo y actualizalo **al terminar** cada sesión: reescribí las secciones con el estado nuevo (no agregues historia; la historia va en `documentation/REVISION.md` y `documentation/PROGRESS.md`). Mantenelo en una pantalla.

**Última actualización**: 2027-01-01 (empaquetado de `core` y `engine`) · **Fase del proyecto**: Etapa 1 en curso en Linux x64 (la Etapa 0 sigue abierta en otras plataformas). Está la primera pantalla de Angular, con textos y tema; de `src/backend/` existen el catálogo de textos, los estados del Run, `Result`, los identificadores, los puertos de reloj, identificadores y registro, la autorización de operaciones que escriben, el contrato del IPC con su router, el protocolo del motor y los procesos `core` y `engine`, que ya se hablan entre sí.

## Objetivo

DBMigrator: app de escritorio para migrar bases de datos entre motores, con trazabilidad, verificación de integridad y protecciones para producción. Se desarrolla **completa, por etapas y sin MVP**, con todos sus motores y los cuatro lenguajes:

- **Rust**: shell de Tauri 2 y PDF.
- **TypeScript**: Node 24 en `core` y `engine`; Angular 22 para la UI.
- **Go** y **Java 25**: sidecars de drivers.

Todo en español de Argentina (`es-AR`, con voseo): UI, comentarios y documentación. El código va en inglés. La especificación sigue el formato de GitHub Spec-kit (SDD).

## Dónde me quedé

- Especificación cerrada y reauditada (constitución 1.12.2, ADR-0032: tercer Analyze, 36 de 36 aplicados; 8 NC nuevas ratificadas y ADR aceptado el 2026-12-31). Rama de trabajo: **`gerardo`** (regla en `CLAUDE.md`, «Git y flujo de ramas»).
- **Entorno (015 T001, T002, T005)**: contenedor `dev` (Ubuntu 22.04, toolchains con hash en `docker/dev/tools.lock`), `docker/compose.yaml` con sus siete perfiles, `Makefile` con todos los targets de T002 (los que necesitan código todavía fallan a propósito diciendo qué tarea los habilita) y `documentation/docker-excepciones.md` con el sustituto local de cada excepción (FR-036).
- **001 Fase 1 (T001 a T009) hecha y aprobada**: esqueleto de `src/` y `tests/`, `package.json` con lock, TypeScript, ESLint, dependency-cruiser, Vitest, Stryker, Playwright, knip, `check:forbidden` y `test:inventory`. Guía de los controles: `scripts/README.md`. Evidencia en `PROGRESS.md`.
- **Controles de la 015 para TypeScript, hechos** (paso 2 del ROADMAP): 015 T006, T008, T033a y T036a (a) y (b), y 011 T010. `check:docs` exige TSDoc; ESLint marca copias acumuladas y `shift()` en bucle; `check:forbidden` y dependency-cruiser cuidan `src/backend/lib/`; `tests/support/scale.ts` mide la escala. T006, T008, T033 y T036 siguen abiertas por Go, Java y Rust.
- **Primera pantalla (015 T022, 010 T002 y T004) y estados del Run (001 T013)**: `make dev-web`, `make test-e2e-web`, Transloco con `IcuTranspiler` (ADR-0033), tema claro y oscuro desde `theme.ts`, Inter incluida, `dbm-button`. Aprobado por `code-reviewer`.
- **001 T010 a T012 y T059**: `Result`, reloj, identificadores, registro y `OperationAuthorizer` con `Permit` (ADR-0034, propuesto). Un puerto que escribe extiende `DatabaseMutationPort`; sin reglas, el autorizador rechaza todo.
- **001 T014, T024, T025 (a), T029 y T031**: `dbm-app-shell`, el aviso de errores inesperados, `shared/contracts/ipc.ts` (hoy solo `app:getInfo`), `main/ipc/` y `engine-host/protocol.ts`. T025 sigue abierta por (b).
- **Controles de Rust (015 T033d, T036d) y procesos (012 T002, 001 T015 (a))**: hechos. **012 T001 (shell Tauri mínimo) está escrita, probada y aprobada en la rama local `agent/012-t001`**; no está en `gerardo` porque `cargo deny` rechaza una licencia que decide Gerardo (última fila «Abierto» de `DECISIONS.md`).
- **012 T005, parte TypeScript**: hecha y en `gerardo`. **La parte Rust de T001, T003 y T005 está escrita, documentada y probada en la rama local `agent/012-t003`** (incluye `agent/012-t001`), con la misma espera de la licencia.
- **015 T034**: `make test-tla` listo y dentro de `make verify`. Las reglas para escribir un modelo están en `src/backend/tla-tsTest/README.md`. Sigue 012 T018a (modelo del ciclo de vida de procesos), que espera la parte Rust de 012 T005.
- **015 T032**: controles de `shared-ui/` activos. Cómo sumar un componente está en `src/frontend/README.md`. En 010 T019, `Ctrl+1` a `Ctrl+9` los registra la página o `app/keyboard/`, no `dbm-tabs`, que no puede importar fuera de `shared-ui/`.
- **010 T003, T005 y T016**: estados de vacío, carga y error, y galería (`make dev-gallery`). Un componente nuevo de `shared-ui/` va también en la galería, o fallan `npm test` y el E2E.  `e2e-web.sh` borra `node_modules`: no lo corras a la vez que otro control sobre el mismo árbol.
- **010 T017 (a), T018 (catálogo y servicio) y T019**: `app/keyboard/` y `dbm-tabs`. Un diálogo registra sus atajos con su propio `element`; con un modal abierto solo actúan esos. La página que use `dbm-tabs` pone `dbmTabShortcuts` y `[keyShortcuts]="TAB_KEY_SHORTCUTS"`: ningún control lo exige todavía. 009 T011 suma la parada de emergencia por `SHORTCUT_CATALOG`.
- **010 T001**: `dbm/no-literal-text`, `dbm-icon` y gráficos con `dbmChart` (`src/frontend/app/charts/`, carga diferida). Si una página va a usar `dbmChart`, decidí antes si pasa a `shared-ui/`. **010 Fases 1 y 2 completas.**
- **001 T041 y T043**: arranque y cierre ordenados de `core` en `src/backend/main/lifecycle/`. Un paso nuevo apila su deshacer en `UndoStack`. El shell tiene que aprender `StartupFailed` (012 T004).
- **001 T042**: App DB. 003 T004 y 006 T011 suman sus migraciones a la lista en el *composition root*; adentro no se puede usar PRAGMA ni controlar la transacción. Las pruebas que cargan `better-sqlite3` van en `*.native.test.ts`. Para instalar dependencias, `bash scripts/dev/npm-run.sh`: `npm ci` a secas intenta compilar `better-sqlite3` y falla.
- **001 T045, T046 (parte de `core` y `engine`), T054 y T060**: logs, redacción, nombres de archivo y `tests/golden/`. Para cambiar un vector, seguí `tests/golden/README.md`: el control exige versión nueva y huella. Quien cierre un Run (007) tiene que avisar a `LogFiles.closeRun` por un puerto que todavía no existe.
- **001 T034, 015 T020, T024, T025 y T030**: `make test-mutation` (TypeScript), guías y README. La base ya está medida: todas las capas superan su mínimo. Medí por capa (`LAYER=<capa>`) y con la máquina libre: la carga convierte mutantes vivos en *timeout* y sube el puntaje de más. Una carpeta nueva de `src/backend/` necesita su capa en `scripts/quality-thresholds.ts`, o toda corrida de mutación falla. Donde más mutantes viven: `main/index.ts` y `parent-watchdog.worker.ts`, que solo corren en procesos hijos, y `app-db/openAppDb.ts`. Cada entrada de `PROGRESS.md` lleva «Reescritura: no» o «sí, motivo», o falla `make verify`.
- **015 T027 (parte TypeScript) y T017, 001 T032**: `make verify` corre OSV-Scanner y gitleaks (la imagen `dev` cambió: reconstruila). Una vulnerabilidad nueva pone en rojo `verify` aunque nadie haya tocado el código: primero buscá la versión corregida; una excepción la decide Gerardo. `SECURITY.md` se actualiza en la misma fusión que suma o cambia un control. Antes de la Etapa 2, aclarar en la 002 el escape del reporte HTML y las fórmulas en CSV.
- **015 T037 y parte de T018**: `scripts/iamcheck/` (Go) lee `infra/aws/*.tf` y falla con todo lo que no esté en sus listas: un recurso de IAM, S3, KMS o CloudFront nuevo se suma ahí, con su falla sembrada (`scripts/iamcheck/README.md`). T018 sigue abierta solo por el SAST: CodeQL no corre en un repositorio privado sin GHAS, y otra herramienta la decide Gerardo. Cuando `scripts/iamcheck/` llegue a `develop`, sumar su entrada `gomod` a `.github/dependabot.yml`.
- **001 T021**: `npm run build:sidecars` deja `core.js`, `engine.js` y los hilos en `dist/backend/`. Para el shell (012 T004 y T006): incluir esa carpeta entera como recurso, con `node_modules/better-sqlite3` y sus dependencias en una carpeta padre; lanzar `core.js` con `--engine-entry=<ruta absoluta>/engine.js`, y sumar los `.js` al manifiesto de hashes (NC-012.4). Medido solo en Linux x64.
- **015 T026 y T029, parte de hoy**: `check:forbidden` rechaza un email en cabeceras o URL y los singletons globales. Guía en `scripts/README.md`.
- **`make verify` en Docker**: corre `npm run verify` y `check:docs` (más de 1000 pruebas de los controles y 227 de la UI). Go, Rust y Java se saltean con aviso hasta que existan sus manifiestos. En el contenedor del agente hace falta red del anfitrión y un espejo local de Terraform (L-001).
- **Spikes hechos en Linux x64**: 012 S1–S6 (ADR-0005 a 0010; S7 = sección «Validación por spikes» en ADR-0002), 011 T001/T003/T024 (ADR-0011 a 0013), 014 T002/T003 (ADR-0014, 0015). Aceptados para Linux x64 (Gerardo, 2026-12-29); faltan las corridas de Windows, ARM64 y SQL Server 2008 R2 (scripts listos en cada `spikes/*/README.md`).
- **Carpetas (2026-12-19, pedido de Gerardo)**: toda la documentación vive en `documentation/` (antes `docs/`, `specs/` y los registros de la raíz). El código de producto, cuando se cree, va en `src/frontend/` (Angular) y `src/backend/` (capas TS, `drivers/{proto,go,jvm}/`, `shell/` en Rust): 001 FR-007a. Gerardo confirmó que el shell y los drivers van dentro de `src/backend/`. Las rutas de los archivos congelados se traducen con `supersede.md`.
- **AWS Emulator**: Dockerfile y servicio listos, pero el RPM no está fijado (este entorno no llega a `downloads.aws.com`). El job `test-aws` de CI queda apagado hasta fijarlo.

## Archivos en uso

| Archivo | Para qué |
|---|---|
| `documentation/ESTADO-VIGENTE.md` | Lo que rige hoy, en una página. Punto de entrada |
| `.specify/memory/constitution.md` | Reglas no negociables (Arts. I–XX), versión 1.12.2 |
| `.claude/` | Agentes (`verify-runner`, `test-breaker`, `code-reviewer`, `doc-writer*`), comando `/autocorregir` y permisos |
| `.specify/memory/supersede.md` | Índice de precedencia: qué texto viejo quedó reemplazado |
| `documentation/ROADMAP.md` | Etapas, orden y criterios de salida |
| `CLAUDE.md` | Reglas para agentes |
| `documentation/DECISIONS.md` | Índice de ADRs (0002 Tauri, 0003 Java, 0004 CI/CD, 0005–0015 spikes de la Etapa 0, 0016 enmiendas 1.6.x, 0017 patrones de diseño, 0018 metodología SDD/ODD) y decisiones de alcance |
| `documentation/PROGRESS.md` | Bitácora con la salida real de `make verify` |
| `Makefile`, `docker/`, `scripts/dev/` | Entorno de la Etapa 0; `make help` lista los targets |
| `spikes/` | Código y resultados de los spikes (no es producto: `verify` no lo incluye) |
| `documentation/ci-cd.md` | Workflows, controles de seguridad y puesta en marcha |
| `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md` | Qué lenguaje va en cada componente y motor |
| `documentation/REVISION.md` | Historial de cambios a la especificación, solo para agregar al final |

**Congelados (no se editan)**: los cinco originales de `documentation/` (`00-` a `04-`), `.specify/memory/anexos/` y los `research`, `implementation-details`, `contracts` y `data-model` que llevan la cabecera «Texto sin modificar». Si algo de esos archivos cambia, se registra en `supersede.md`.

## Qué cambió (última sesión)

- **001 Fase 1** (ver arriba). Lo que hay que saber para seguir:
  - Una carpeta de `src/` con `.ts` activa sola su parte de lint, tipos, capas, cobertura y mutación. Hoy esos controles dicen AVISO porque no hay código.
  - Toda prueba lleva al menos un `expect`. Una propiedad de fast-check se escribe `expect(() => fc.assert(p)).not.toThrow()`.
  - Al agregar pruebas o símbolos, commiteá `documentation/TEST_MATRIX.md` regenerada: el CI falla si quedó vieja.
  - knip marca como falla un puerto que nadie usa: entregá el puerto junto con su primer uso.
  - Un paquete npm que necesite su script de instalación (`better-sqlite3`) va en `scripts/dev/npm-install-scripts.allow` con su porqué.
- **Controles de la 015** (ver `scripts/README.md` y `documentation/pruebas.md`):
  - Experto: `make verify SKIP_DOCS=1` en su árbol. En el integrado y en CI, sin esa opción. `SKIP_DOCS=1` solo se frena solo en CI con `GITHUB_ACTIONS`: otra plataforma de CI tendría que sumar su variable en `docker/compose.yaml`.
  - Un módulo de `src/backend/lib/<m>/` necesita `README.md` y una prueba en `tests/<proyecto>/lib/<m>/` que lo importe.
  - Un generador lleva `@yields`, una función async que lanza lleva `@throws` y un parámetro de tipo, `@typeParam`.
  - `eslint-plugin-sonarjs` ya no está (Gerardo): nadie mide la complejidad cognitiva; la mira `code-reviewer`. Tampoco hay control estático de SQL armado con textos ni de `rejectUnauthorized: false`: lo cubren pruebas y revisión.
- **UI** (ver `documentation/pruebas.md` y los README de `src/frontend/`):
  - El simulador del IPC no existe todavía: llega con 001 T020, por `fileReplacements` en la configuración `development` de `angular.json`. `ng build` ahora usa producción por defecto.
  - `light-dark()` pide WebKitGTK 2.46 o posterior: comprobarlo con `tauri-driver` (015 T011) antes de sumar más temas.
  - `translateObject` de Transloco no formatea ICU: usar `translate` clave por clave. `{n}` sin `number` sale sin separador de miles (idea para el lint del catálogo, 010 T008).
  - Falta probar el teclado real sobre `dbm-button` en Chromium cuando una página lo use, y la variante `danger` llega con la primera acción destructiva.
  - `tsconfig.web.json` incluye los `.spec.ts`: un error en uno rompe `ng build`, aunque no se distribuya.
  - Los tipos de prueba (`expectTypeOf`) los comprueba `npm run typecheck`, no `vitest run`.
  - 016 T032 tiene que sumar sus tres estados a `RUN_STATUSES` y decir cuáles son terminales: hoy ningún texto lo dice.
- **Contratos (001 T024, T029, T031)**, para quien siga:
  - Un canal nuevo va en `IPC_CONTRACT`, con su *handler*, sus códigos en `IPC_ERROR_MESSAGES` y sin `refine` ni `transform` en el esquema: el control del mapa falla si aparecen.
  - 001 T027 (Etapa 1) depende de tipos de la 002 (Etapa 2): resolver ese orden antes de empezarla.
  - Si el puerto `Logger` llega a prometer que no lanza (001 T046), `isolatedLogger.ts` sobra.
  - En las pruebas de componentes el DOM se comparte entre archivos: quien escribe en `document.body` lo vacía al terminar.
- **Procesos (012 T002)**, para quien siga:
  - Trama: `FF 44 42 4D`, largo uint32 *big-endian* y JSON UTF-8 sin BOM, hasta 16 MiB (`src/backend/lib/framing/README.md`). El lado Rust (012 T003) la copia y pone un tope de espera por pedido: `core` puede descartar uno sin contestar.
  - 012 T006: el `stderr` de `engine` todavía llega a `core` sin redacción.
  - Las pruebas de procesos leen `/proc`: Windows necesita su equivalente.
- **Autorización (001 T059)**, para quien siga:
  - 009 T012 tiene que aclarar con `/speckit-clarify` que la parada de emergencia no se puede negar.
  - 007 T013 define cuánto vale un permiso y para qué alcance, y sus pruebas necesitan una regla que permita.
  - El Zod de `Environment` en `shared/contracts` se deriva de `ENVIRONMENTS` del dominio.
  - `AppError {code, category}`, que usa la 007, no tiene tarea que lo cree.
  - Toda prueba que lanza un proceso usa `runBounded` (`tests/support/bounded-spawn.ts`).
- Lo anterior (los dos Analyze, ADR-0030 y ADR-0031, equipo de agentes, `tla-ts` y features 016 a 019) está en `documentation/REVISION.md`, `documentation/PROGRESS.md` y sus ADR.

## Qué falló y por qué

> Cada fila indica la **sección del proyecto** donde ocurrió la falla y el archivo afectado. Al actualizar este handoff, mantené ese formato. Si la causa de una falla se puede repetir, sumala también como lección en «Lecciones aprendidas» de `CLAUDE.md` (sin duplicar: si ya existe, sumale una vez). Si en la sesión no falló nada, escribí «Sin fallas en esta sesión» y dejá la tabla de pendientes.

| Sección del proyecto | Archivo o carpeta | Qué falló | Por qué | Qué hacer |
|---|---|---|---|---|
| 015 T037 | `scripts/iamcheck/` | La primera versión dejaba pasar 12 políticas inseguras (`count = 0`, un `local` con `*`, dos políticas en un bucket) | Había lista de lo permitido para las acciones, no para atributos, referencias ni recursos, y una referencia se confundía con un literal | Rehecho con valores tipados y listas en todos los niveles (L-020) |
| 001 T021 | `engine-host/main.ts` | Con el vigía caído y stdin abierto, `engine` no salía nunca | La lectura pendiente de stdin mantenía vivo el proceso | Cierra stdin al terminar; lo encontró la prueba del paquete real |
| 001 T021 | `scripts/sidecar-bundle/` | La primera versión borraba entera la carpeta de salida que le dieran | No comprobaba de quién era | Solo reemplaza una carpeta inexistente, vacía o propia, sin borrado recursivo |
| 001 T034 | `infrastructure/app-db/migrationStatement.ts` | La mutación completa se cortaba al arrancar | Stryker convierte `\v` en `\V`, inválido con la bandera `u`, y rompe el archivo entero | `\cK` y una prueba que compila todo lo instrumentado (L-026) |
| 001 T034 | `scripts/mutation-score.ts` | La corrida de un solo archivo aprobaba la capa y subía su base | Se daba por completa toda corrida con puntaje | Un reporte vale solo si trae todos los archivos de la capa y el código no cambió después |
| 015 T025 | `scripts/dev/check-progress.py` | Entradas con otro nivel de encabezado, sangría o bloque sin cerrar escapaban del control | Listaba una sola forma de escribir y salteaba el resto sin avisar | Lo que no tiene la forma permitida es error (L-020) |
| 001 T043 | `infrastructure/app-db/instanceLock.ts` | Dos `core` a la vez podían perder el bloqueo los dos | `BEGIN EXCLUSIVE` de SQLite toma primero un bloqueo compartido, y cada uno frena al otro | `BEGIN IMMEDIATE`, medido con pares sincronizados (L-025) |
| 001 T042 | `infrastructure/app-db/` | El repositorio guardaba datos que después se leían distintos (sustitutos Unicode, fechas, `-0`) y una migración podía salirse de su transacción | Se confió en que SQLite y JSON devuelven lo que reciben, y en que una migración se porta bien | Rehecho: se comprueba la ida y vuelta antes de guardar y la migración recibe solo lo que puede usar (L-024) |
| 001 T046 | `infrastructure/logging/LogFiles.ts` | Con el disco colgado, dos escrituras a la vez sobre el archivo del mismo Run y memoria que crecía | Al desalojar un Run se cerraba su archivo sin que nadie recordara ese cierre pendiente | Rehecho: un Run que vuelve recupera el mismo objeto, y hay un tope de archivos abiertos más cerrándose |
| 001 T060 | `lib/file-name/` | 5 s con 160.000 marcas combinantes | NFC es cuadrático en una tira de marcas y la prueba de escala lo daba por lineal | Recortar antes de normalizar; en una prueba de escala no dar por lineal una función del lenguaje sin medirla |
| 010 T016 | `tests/e2e/support/static-build.ts` | El CI quedó en rojo por `knip` | Un arreglo entró después del `make verify` completo y solo se corrieron lint, tipos y E2E | Correr `make verify` entero sobre el commit que se empuja (L-023) |
| 010 T005 | `shared-ui/atoms/button/` | El botón perdía clics legítimos | Se filtraba `detail > 1` y Chromium cuenta los clics por tiempo y lugar, no por elemento | No filtrar en el átomo; deshabilitar mientras la acción está en curso |
| 001 T007 | `scripts/check-forbidden/` | La primera versión se evadía con alias, saltos de línea y comentarios, y marcaba código legítimo | Buscaba con expresiones regulares línea por línea | Rehecho sobre el parser de TypeScript (L-010) |
| 001 T005 | `.dependency-cruiser.cjs` | La prohibición de drivers no veía un paquete instalado | La regla se probó con el paquete ausente; instalado, la ruta es `node_modules/pg/…` | Corregido (L-011) |
| 001 T006 | `vitest.config.ts`, `scripts/vitest-project.ts` | Los benchmarks no corrían o fallaban por no usar `expect` | En Vitest 5 el proyecto de benchmarks se llama `<nombre> (bench)` y `bench` sale del contexto de la prueba | Corregido y con prueba (L-012) |
| 001 T007 | `tests/unit/tooling/` | Una prueba de los controles iba a fallar con la tarea siguiente | Dependía del estado real del repositorio (que no existiera cierta carpeta) | Las pruebas de herramientas usan un árbol temporal |
| 015 T036a | `scripts/eslint/restricted-syntax.ts` | La regla de copias acumuladas marcaba el idioma normal de Angular; al corregirla dejó pasar una lista que crece dentro de un objeto | Se probó con ejemplos sueltos, no con el código que la app va a escribir | Corregido con casos de los dos lados (L-014) |
| 001 T036 | `vitest.config.ts` | Una prueba sana pasó el tope de 5 s en CI al sumar cobertura a `verify` | La cobertura de V8 hace unas 10 veces más lento un bucle largo, y en local corría con más núcleos | Corregido con `testTimeout` de 30 s; ver L-015 |
| 015 T033d | `tests/unit/tooling/verify-rust.hardening.test.ts` | Falló solo en CI | Dependía de un archivo de CA del contenedor del agente | La prueba crea su CA (L-021) |
| 015 T033d | `scripts/dev/check-rust.py` | El control se evadía de 20 formas | Listaba lo prohibido | Rehecho con la lista de lo permitido (L-020) |
| 015 T034 | `tests/unit/tooling/test-tla*.test.ts` | El CI falló en otra prueba, por tiempo | Unas 50 corridas reales de `tla-ts` saturaban los núcleos | Corregido con un doble de `tla-ts` (L-015) |
| 012 T005 | `src/backend/infrastructure/system/ChildProcessLauncher.ts` | `kill()` sobre un `engine` que no arrancó mataba al grupo de `core` (y al corredor de pruebas) | Node manda la señal al pid 0 hasta que llega el `error` | Corregido (L-022) |
| 012 T002 | `src/backend/main/core.ts` | Con pedidos trabados, `core` no se enteraba del cierre de `stdin` | La lectura esperaba al pedido en curso | La lectura nunca espera; lo que sobra se rechaza |
| 001 T031 | `src/backend/main/ipc/` | El borde rechazaba si fallaba el logger y reenviaba el mensaje del *handler*, con una contraseña | Solo se protegió la entrada principal | Reescrito con lista cerrada de errores (L-019) |
| 001 T014 | `src/frontend/app/errors/` | Un error con un *getter* que lanza dejaba mudo el manejador para siempre | El aviso dependía de escribir antes el diagnóstico | Primero el aviso, cada paso aislado (L-019) |
| 001 T059 | `scripts/check-forbidden/` | El control que buscaba casos de uso sin autorizar se evadía de 11 formas | Un control estático no puede probar «quién llama a quién» | Rehecho con un permiso tipado que exige el compilador (L-017) |
| CI: pruebas de herramientas | `tests/unit/tooling/wrappers.test.ts` | El CI se colgó hasta el tope de 45 minutos | `spawnSync` sin tope; la causa del cuelgue del proceso no se conoce | Tope de 20 s con el comando y la salida (L-018). Si vuelve a pasar, el error dice qué proceso fue. `tests/e2e/csp.spec.ts` sigue sin tope |
| 015 T011 (pendiente) | `docker/compose.yaml`, servicio `test-e2e` | `xvfb-run` se queda colgado para siempre | Es el proceso 1 del contenedor y Xvfb no le manda la señal de «listo» al proceso 1 | Poner `init: true` en el servicio al hacer T011; `make test-e2e-web` no usa Xvfb y no lo sufre |
| 015 T022 | `eslint.config.js`, controles que recorren archivos | Los controles revisaban la caché `.angular/` | Cada control tiene su propia lista de ignorados | Al sumar una herramienta con caché, excluirla en todos los controles (L-016) |
| Dependencias de desarrollo | `package.json`, `overrides` | 5 avisos medios de `minimatch` y otro paquete | Stryker pide `minimatch ~10.2.4`, sin arreglo en ese rango | Resuelto con un `overrides` a la 11.0.33. Sacarlo cuando Stryker suba su rango (`scripts/README.md`) |
| 015 T027 | `scripts/dev/secrets-scan.sh` | El escáner hacía un commit en el repositorio real | Heredaba `GIT_DIR` y `GIT_INDEX_FILE` de quien lo llamaba | Entorno con lista de lo permitido (L-020) |
| CI: Trivy sobre la imagen `dev` | `docker/dev/` | 112 hallazgos HIGH/CRITICAL en herramientas de desarrollo | Los binarios oficiales, aun en su última versión, llevan un Go o librerías viejas (L-013) | Corregido el 2026-12-29: gitleaks, actionlint, golangci-lint y terraform se compilan con el Go fijado, npm 11.21.3 y base de Ubuntu al día. Quedan 21 CVE de la `tar` 7 que npm trae adentro, exceptuadas por Gerardo hasta el 2027-03-31 (`.trivyignore.yaml`): al salir un npm con tar 8, subirlo y borrar la excepción |
| CI: Trivy | `.gitleaks.toml` | CRITICAL `github-pat` sobre un token inventado | La lista de permitidos tenía el token literal entero y otro escáner lo leyó como real | Escribir los patrones de tokens de prueba de forma que el archivo no contenga el literal |
| Especificación (007, 017, 019) | `documentation/specs/` | Las correcciones de los tres Analyze metieron errores nuevos (triggers perdidos en un intercambio, cadena trabada por una FK) | Se escribió la regla del caso normal sin simular corte, reanudación y rollback | Al cambiar una regla de integridad, simular esos tres casos y hacer auditar el diff por un agente que no lo escribió |
| Entorno (015 T031) | `scripts/dev/speckit-init.sh` | `trap` de EXIT con `saved: unbound variable` | El trap corre después de `main` y la variable era `local` | Variables que usa un trap de EXIT, globales |
| Verificación (015 T031) | `make verify` (terraform) | `init` no llega a `registry.terraform.io` | El entorno del agente bloquea el registro (L-001) | Correr `make verify` en la PC de Gerardo o mirar el CI |
| Verificación (enmienda 1.8.0) | `make verify` | Salió con código 2 por entorno | El build de la imagen `dev` no llega al proxy del entorno (curl 7 en `install-tool.sh node`; L-001, Veces: 3) | Correr `make verify` en la PC de Gerardo; decidir la promoción de L-001 (`documentation/DECISIONS.md`) |
| CI/CD: Trivy (`ci.yml`) | `infra/aws/main.tf` | AWS-0011 (CloudFront sin WAF) y AWS-0132 (bucket sin CMK) | La infra no tenía WAF ni clave KMS propia | Agregados (WAF en us-east-1 con reputación de IP y límite por IP; CMK con rotación). Confirmado por Gerardo el 2026-12-18 |
| CI/CD: Trivy y OSV-Scanner | `spikes/012-shell/` (Dockerfiles, `pdf-spike`, `src-tauri`, `s6-keystore`) y `spikes/011-go/go.mod` | Trivy (DS-0002, lopdf GHSA-6fj4) y OSV (mongo-driver/v2 GO-2026-5327 y crates sin mantenimiento) | Son hallazgos de los spikes, no del producto; el modo automático bloqueó excluirlos o exceptuarlos sin aprobación | Gerardo aprobó (2026-12-18) excepciones puntuales con vencimiento 2027-06-30: `.trivyignore.yaml` y un `osv-scanner.toml` por spike. Al vencer, decidir de nuevo; el producto no lleva excepciones |
| Spike 011 T003 | `spikes/011-go/go.mod` | Subir mongo-driver/v2 a 2.4.2 (corrige GO-2026-5327) rompe MongoDB 4.0 | 2.4.x exige wire version 8 (MongoDB 4.2) | No se subió. Para el producto: MongoDB 4.0 va con mongo-driver v1.17.x; v2 ≥ 2.4.2 solo desde 4.2 (L-005) |
| CI/CD: Security | `.github/workflows/security.yml` | Scorecard falla en push a `develop` | Solo acepta la rama predeterminada (`master`) | Corregido: el job corre solo en el programado o en `master` |
| CI/CD: Dependabot | `.github/dependabot.yml` | Todas las actualizaciones fallaban con «not found» | Apuntaban a `package.json`, `drivers/`, `src-tauri/` y `docker/hardened/`, que todavía no existen | Entradas comentadas hasta crear cada manifiesto; Docker apunta a `docker/dev` y `docker/aws-emulator` |
| Infraestructura (AWS) | `infra/aws/` vía `make verify` | `terraform init` no llega a `registry.terraform.io` | El proxy del entorno del agente no resuelve ese host | Verificado con espejo local (`TF_CLI_CONFIG_FILE`). En CI y en la PC de Gerardo usa el registro real (L-001) |
| Docker: AWS Emulator | `docker/aws-emulator/Dockerfile` | No se pudo fijar el RPM ni correr `make test-aws` | `downloads.aws.com`, la API de GitHub de ese repo y `public.ecr.aws` no son alcanzables desde acá | Persona: bajar los RPM LTS versionados, fijar URL y SHA-256 (`docker/aws-emulator/README.md`) y correr `make test-aws` |
| Docker: imagen `dev` | `docker/dev/install-tool.sh`, `docker/aws-emulator/Dockerfile` | `rustup-init` con otro nombre y `ADD --checksum` con ARG vacío | rustup decide por el nombre del ejecutable; BuildKit resuelve `ADD` antes de los `RUN` | Corregido (L-007) |
| Entorno del agente | Docker del host | «No space left on device» en builds de spikes | Imágenes y volúmenes de los spikes llenaron el disco | Limpieza hecha; mirar `docker system df` antes (L-008) |
| Spikes 012 S1 | `spikes/012-shell/` | Binario de 24.04 no arranca en 22.04 | Piso de glibc de la máquina de build | `dev` sobre 22.04 (L-002) |
| Spikes 011 T001/T003 | `spikes/011-go/` | EOF en TLS legacy y drivers que subían de versión solos | Defaults de Go ≥ 1.22/1.23 y `go mod tidy` | `GODEBUG` explícito y pines con `go get mod@vX` (L-005) |
| Spikes 014 T003 | `spikes/014-java/` | Los cargadores de ojdbc no se descargan | ojdbc ancla su cargador (MBean y ejecutor estático) | Cargador por jar con vida de proceso (L-006); afecta 014 T007 |
| Pendientes de persona | `spikes/*/README.md` | Windows, ARM64, Debian/Fedora y SQL Server 2008 R2 sin correr | No hay ese hardware ni acceso a esos espejos acá | Correr los scripts listos y devolver los `results/` |
| CI: secretos | `.github/workflows/ci.yml` | TruffleHog falló: «unknown extension: objectformat» | El repo usa objetos SHA-256 y TruffleHog (go-git) no los soporta | Reemplazado por gitleaks fijado por digest; `.gitleaksignore` para claves falsas de pruebas |
| CI: `make verify` | `docker/compose.yaml` | El build de `dev` en CI pedía `--allow=fs.read=/dev/null` | El secreto opcional apuntaba a `/dev/null` y bake no lee fuera del proyecto sin permiso | Archivo vacío `docker/dev/no-extra-ca.pem` por defecto |
| CI/CD: release | `scripts/ci/` | Faltan `build-release.sh`, `verify-windows.ps1`, `legacy-sqlserver.ps1` y `make-updater-manifest.mjs` | Dependen del código real | Crearlos en la Etapa 1 |

## Siguientes pasos

1. **Agente**: seguir la Etapa 1 con `claude --agent orchestrator`, en el orden de `documentation/ROADMAP.md`, paso 5: subir 012 T001 y la parte Rust de T003 y T005 cuando Gerardo responda la licencia; después T004 (espera la decisión de `Channel`) y T006.
2. **Gerardo (persona), antes de la tarea indicada**: licencia `Apache-2.0 WITH LLVM-exception` (antes de subir 012 T001); `Channel` frente a eventos globales core→UI (antes de 012 T004); formato Linux del updater y PAC/proxy autenticado (antes de 012 T021 y 001 T037).
3. **Gerardo (persona), sin frenar la Etapa 1 en Linux**: ratificar ADR-0033 y ADR-0034; correr los scripts de Windows, ARM64 y SQL Server 2008 R2 de `spikes/*/README.md`; fijar el RPM de AWS Emulator; revisión legal de JCC, Teradata y ojdbc; claves GPG y del updater; PC con Hyper-V; ratificar las 109 NC pendientes (lista en `documentation/DECISIONS.md`) y las «Contradicciones encontradas» de 016 a 018.
4. **Agente, resto de la Etapa 0**: actualizar las herramientas de la imagen `dev` que marca Trivy (si Gerardo lo pide); 015 T021 completa y T028; `code-reviewer` sobre `docker/`, `Makefile` y `scripts/dev/`; zizmor dentro de `dev`. 015 T003 y T004 van después de 012 T001. T003 suma lo de NC-015.10 (app en Docker con noVNC, en la PC o en un servidor por túnel SSH) y tiene que medir si WebKitGTK abre con `cap_drop: [ALL]`.

## Recordatorios para agentes

- Las claves de firma, la clave del updater y la aprobación de releases son de una persona, nunca de un agente (NC-011.6).
- Delegá las tareas aisladas en subagentes (`verify-runner`, `Explore`, `test-breaker`, `code-reviewer`, `doc-writer`) y quedate con las conclusiones; solo vos escribís `documentation/handoff.md` y las lecciones (`CLAUDE.md`, «Delegación en subagentes»).
- Nunca enviar el email del usuario en el `User-Agent` ni en otra parte de una petición externa (`CLAUDE.md`).
- La documentación la escriben solo Haiku o Sonnet (`doc-writer`, `doc-writer-arquitectura`), nunca Opus ni Fable (Art. XVII).
- Flujo por tarea:
  1. Código con sus pruebas.
  2. Ciclo de autocorrección (`/autocorregir`): pruebas, logs y Chrome si toca la UI, hasta cero errores; máximo 5 intentos por falla. Si la solución sale mediocre, se descarta y se rehace desde cero (una vez por tarea; «Rigor, no parches» en `CLAUDE.md`).
  3. `test-breaker` intenta romperlo, y otra vez el ciclo sobre sus hallazgos.
  4. Documentación con `doc-writer` (antes del `verify` completo, porque `check:docs` la exige; entra en la misma fusión).
  5. `make verify` en Docker.
  6. Aprobación de `code-reviewer`.
  7. Entrada en `documentation/PROGRESS.md`.
  8. Fallas a la tabla de este archivo y lecciones a `CLAUDE.md` (memoria viva).
- Si encontrás una ambigüedad, no la resuelvas en silencio: `/speckit-clarify` y registrala en `documentation/DECISIONS.md`.
