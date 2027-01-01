# Progreso

> Bitácora de trabajo. Una entrada por tarea cerrada, con la **salida real** de `make verify` (no un resumen). Nunca se declara «hecho» algo que no se ejecutó (constitución, Art. VIII). La etapa actual sale de `documentation/ROADMAP.md`.

**Etapa actual**: 1 en Linux x64 (001 Fase 1 y los controles de 015 para TypeScript cerrados; sigue el primer código). La Etapa 0 sigue abierta en otras plataformas: faltan las corridas de Windows, ARM64 y SQL Server 2008 R2, el RPM de AWS Emulator y las compras (las hace una persona).

## Plantilla de entrada

```
### AAAA-MM-DD · <feature>/<tarea> · <título corto>
- Etapa: <n>
- Agente: <desarrollador> · Revisó: code-reviewer · Rompió: test-breaker (<n> rondas)
- Documentó: <doc-writer (Haiku) | doc-writer-arquitectura (Sonnet) | no aplica>
- Equipo (FR-044, si aplica): <encargos (experto · rama · archivos)> · modelo con el que corrió cada agente: <orchestrator, expertos, test-breaker, code-reviewer> · rondas de devolución: <n>
- Qué se hizo: <una o dos líneas>
- Decisiones: <ADR o NC, si hubo>
- Comando: <el comando exacto, p. ej. `make verify`>
- Código de salida: <0 o el real>
- Log completo: `reports/verify/<fecha-hora>.log`
- Intentos del ciclo de autocorrección: <n por falla; «0» si pasó a la primera> (SC-007)
- Consola de Chrome (solo si toca la UI): <sin errores ni advertencias nuevas | detalle>
- Reescritura: <no | sí: motivo> (una sola por tarea, FR-034)
- Salida de `make verify`:
  <pegar la salida real, no un resumen>
- Pendiente: <lo que queda, o «nada»>
```

## Entradas

### 2026-12-13 · transversal · Auditoría de la especificación y el plan (sin código de producto)
- Etapa: 0 (preparación; no cierra ninguna tarea de la etapa)
- Agente: principal (Opus) con 3 auditorías `Explore` y 3 `doc-writer-arquitectura` · Revisó: no aplica (no hay código de producto) · Rompió: no aplica
- Documentó: doc-writer-arquitectura (Sonnet)
- Qué se hizo: auditoría integral y correcciones (ver `documentation/REVISION.md`, sección del 2026-12-13).
- Comando: `actionlint` 1.7.12, `zizmor --offline --min-severity medium .github/workflows` 1.33.1, `shellcheck -x scripts/ci/*.sh`, `terraform validate` 1.14.3 (provider aws 6.75.0 desde un espejo local) — **fuera del contenedor `dev`**, que todavía no existe (L-001)
- Código de salida: 0 en los cuatro
- Log completo: no aplica (corridas manuales del agente)
- Salida: actionlint sin hallazgos (con `.github/actionlint.yaml` para las etiquetas `bench` y `hyperv`); zizmor «No findings to report. Good job! (1 ignored, 14 suppressed)»; shellcheck sin hallazgos; terraform «Success! The configuration is valid.»
- Pendiente: repetir las cuatro dentro del contenedor `dev` al cerrar la Etapa 0; `make verify` todavía no existe.

### 2026-12-13 · 015/T001, T002 y T005 · Contenedor `dev`, `compose.yaml`, `Makefile` y excepciones de Docker
- Etapa: 0
- Agente: principal (Opus) orquestando; entorno Docker por un subagente `general-purpose` (Sonnet) · Revisó: pendiente de `code-reviewer` · Rompió: no aplica todavía (no hay código de producto; el control de lecciones trae su prueba de 12 casos)
- Documentó: doc-writer (Haiku) `documentation/docker-excepciones.md`; doc-writer-arquitectura (Sonnet) su sección de FR-036 y la validación del ADR-0002 (012 S7)
- Qué se hizo: `docker/dev/Dockerfile` (Ubuntu 22.04 por digest, Node 24.21.0, Rust 1.97.0, Go 1.26.12, Temurin 25.0.5, Terraform 1.17.3, actionlint 1.7.12, shellcheck 0.12.0, golangci-lint 2.16.0, gitleaks 8.30.1, todo con SHA-256 en `docker/dev/tools.lock`; 3,69 GB), `.devcontainer/`, `docker/compose.yaml` con sus siete perfiles, `docker/aws-emulator/` (falta fijar el RPM) y `Makefile` con todos los targets de T002, incluidos `dev`, `build-windows` y `test-legacy-sqlserver`. `make verify` corre actionlint, terraform, shellcheck y el control de lecciones (015 T023). `infra/aws/.terraform.lock.hcl` versionado. Gate de `test-aws` en `ci.yml` hasta que el RPM esté fijado.
- Decisiones: ver `documentation/DECISIONS.md` (2026-12-13, contenedor `dev`, gate de `test-aws`, lock de Terraform)
- Comando: `make verify` (como en CI: `docker compose -f docker/compose.yaml run --rm dev make verify`), y la misma verificación con un espejo local del proveedor de Terraform: `docker run --rm -e DBM_IN_CONTAINER=1 -e TF_CLI_CONFIG_FILE=/mirror/tf.rc -v /tmp/tfmirror:/mirror:ro -v "$PWD":/work -w /work dbmigrator-dev:local make verify`
- Código de salida: 2 con la primera forma (solo falla terraform: este entorno no resuelve `registry.terraform.io`, L-001); 0 con el espejo
- Log completo: `reports/verify/20261213-2108-1.log`, `reports/verify/20261213-2110-final.log` (locales, no versionados)
- Intentos del ciclo de autocorrección: 2 en el Dockerfile (rustup-init, `ADD --checksum`, L-007); 0 en el resto
- Consola de Chrome: no aplica
- Reescritura: no
- Salida de `make verify` (con espejo):
  ```
  AVISO: omitido TypeScript/Angular (npm run verify): no hay package.json (todavía no existe esa parte del producto)
  AVISO: omitido Go (vet, golangci-lint, test): no hay go.mod (todavía no existe esa parte del producto)
  AVISO: omitido Rust (clippy, test): no hay Cargo.toml (todavía no existe esa parte del producto)
  AVISO: omitido Java (Gradle check): no hay build.gradle* (todavía no existe esa parte del producto)
     ok: actionlint
     ok: terraform (fmt, init, validate) en infra/aws
     ok: shellcheck (scripts/ y docker/)
  check-lessons: 8 lección(es) en CLAUDE.md, formato y límites correctos
     ok: lecciones aprendidas (CLAUDE.md)
  test-check-lessons: todos los casos se comportan como se espera
     ok: prueba del control de lecciones
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Pendiente: fijar el RPM de AWS Emulator y correr `make test-aws` (persona; `docker/aws-emulator/README.md`); `make verify` contra el registro real de Terraform (CI lo hace); 015 T003, T004, T021 completa y T028; revisión de `code-reviewer`.

### 2026-12-13 · 012 S1–S7, 011 T001/T003/T024, 014 T002/T003 · Spikes de la Etapa 0
- Etapa: 0
- Agente: principal (Opus) orquestando; un subagente `general-purpose` (Sonnet) por bloque de spikes, máximo 3 en paralelo · Revisó: no aplica (código de spike, no de producto) · Rompió: no aplica
- Documentó: los ADR los escribió Sonnet; ADR-0002 actualizado por doc-writer-arquitectura (Sonnet)
- Qué se hizo: código y mediciones reales en `spikes/` (resultados recortados en cada `results/`); ADR-0005 a ADR-0015 en estado «Propuesto»; ADR-0002 con la sección «Validación por spikes» (S7).
- Resultados clave: Tauri 2.13 + Angular 22.3 abre bajo xvfb y el latido llega (447 ms en frío en 22.04); CSP sin `unsafe-inline` con Material; 0 huérfanos en 100 ciclos con watchdog en `engine`; PDF con `krilla` (20 000 filas, 848 páginas, 2,9 s, 44 MiB); `go-mssqldb` necesita `GODEBUG=tlsrsakex=1` para TLS 1.0 y `tedious` también llega con modo legacy; PostgreSQL queda en TS (directo 0,84×/1,27× filas/s, no llega a 1,5×); runtime `jlink` de 62,8 MiB y arranque de 98 ms con caché AOT; dos `ojdbc` conviven aislados pero sus cargadores no se descargan.
- Comando: los scripts de cada `spikes/*/README.md`; todos con salida 0 salvo los casos negativos a propósito
- Pendiente: corridas de la persona en Windows 10/11 x64 y ARM64, Server 2019, Linux ARM64, Debian, Fedora y contra SQL Server 2008 R2 (scripts listos en cada README); revisión legal de redistribución de JCC, Teradata y ojdbc; decisiones abiertas listadas en `documentation/DECISIONS.md`.

### 2026-12-13 · 015/T001–T002 · Correcciones de la revisión de `code-reviewer`
- Etapa: 0
- Agente: principal (Opus) · Revisó: code-reviewer (Sonnet), veredicto «cambios» sin bloqueantes · Rompió: no aplica
- Qué se hizo: los 4 hallazgos importantes. (1) El gate `has-aws` de `ci.yml` buscaba `pendiente.invalid` en todo el Dockerfile y nunca se iba a activar: ahora mira solo los `ARG` de las URL. (2) CI pasa `DBM_UID`/`DBM_GID` del runner al contenedor. (3) `aws-cli` en compose corre sin root, sin capacidades, con `no-new-privileges` y con el *endpoint* del emulador fijo (no lo toma del anfitrión). (4) El compilador de Rust queda fijado por el SHA-256 del manifiesto de su canal; los paquetes de `apt` quedan como excepción registrada en `documentation/DECISIONS.md`. Menores: `curl --proto =https --tlsv1.2` en las descargas verificadas y borrado del volumen de estado del emulador al terminar `test-aws`.
- Comando: `docker build` de la imagen `dev` y `make verify` dentro de ella con espejo local de Terraform (L-001)
- Código de salida: 0 y 0
- Log completo: `reports/verify/<fecha-hora>-post-review.log` (local)
- Salida de `make verify`: `rustc 1.97.0`; ok: actionlint, terraform, shellcheck, lecciones y su prueba; «verify: todos los controles que corresponden a esta etapa pasaron».
- Pendiente: menores de la revisión sin aplicar (servicios de perfil de compose sin uso, ancla `&dev-env` sin uso, `runArgs` del devcontainer, renombres en `install-tool.sh`, arreglo en `verify.sh`): van con 015 T003/T011.

### 2026-12-14 · 015/FR-037 · Constitución 1.7.0: patrones de diseño (Art. XVIII)
- Etapa: 0 (especificación)
- Agente: principal (Opus) para constitución, spec 015, `CLAUDE.md`, agentes y registros · Documentó: guía `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md` y ADR-0017 por doc-writer-arquitectura (Sonnet) · Rompió: no aplica (sin código)
- Qué se hizo: Art. XVIII (el agente elige el patrón más acorde a cada problema, o ninguno; formas prohibidas; ADR solo si agrega capa, almacén o infraestructura); Art. XIII ajustado; 015 FR-037, SC-010, T029; punto en la lista de revisión; `code-reviewer` y `test-breaker`.
- Comando: `make verify` (vía verify-runner) · Código de salida: 2, **por entorno**: el build de la imagen `dev` no llega al proxy del anfitrión (`curl: (7) Failed to connect to 127.0.0.1:<puerto>` al bajar Node). Log: `reports/verify/2026-12-14_04-17-41.log` (local).
- Controles que aplican a este cambio, corridos fuera del contenedor: `python3 scripts/dev/check-lessons.py` → «8 lección(es) en CLAUDE.md, formato y límites correctos», salida 0; `scripts/dev/test-check-lessons.sh` → salida 0.
- Pendiente: `make verify` completo en Docker con red al proxy (L-001); los `plan.md` de 001–014 re-verifican el Art. XVIII en su próximo `/speckit-plan`.

### 2026-12-18 · 015/FR-037 · Constitución 1.7.1: Strategy cuando es pertinente
- Etapa: 0 (especificación)
- Agente: principal (Opus) para constitución, spec, `CLAUDE.md`, lista de revisión, agentes y registros · Documentó: sección 1.1 de `patrones-de-diseno.md` y addendum del ADR-0017 por doc-writer-arquitectura (Sonnet) · Rompió: no aplica (sin código)
- Comando: `python3 scripts/dev/check-lessons.py` → «8 lección(es) en CLAUDE.md, formato y límites correctos», salida 0.
- Pendiente: `make verify` completo en Docker; en este entorno el build de la imagen `dev` no llega al proxy (ver entrada del 2026-12-14).

### 2026-12-19 · 015/FR-038 · Constitución 1.8.0: SDD para construir, ODD para corregir (Art. XIX)
- Etapa: 0 (especificación)
- Agente: principal (Opus) para constitución, spec 015, `CLAUDE.md`, lista de revisión, `code-reviewer` y registros · Documentó: ADR-0018 por doc-writer-arquitectura (Sonnet).
- Qué se hizo: Art. XIX (SDD para funcionalidad nueva y cambios de comportamiento o contrato; ODD, definido por el proyecto, para defectos; criterio de corte a SDD); pasos 4 y 6 del flujo de desarrollo; 015 FR-038; verificación del plan de la 015 contra 1.8.0.
- Comando: `python3 -I scripts/dev/check-lessons.py` → «8 lección(es) en CLAUDE.md, formato y límites correctos», salida 0; `git diff --check` sin errores.
- Pendiente: `make verify` completo en Docker; se corrió y salió con código 2 por entorno: el build de la imagen `dev` no llega al proxy (`install-tool.sh node`, curl 7) (L-001, Veces: 3; corresponde proponer su promoción en `documentation/DECISIONS.md`). Los `plan.md` de 001–014 re-verifican el Art. XIX en su próximo `/speckit-plan`.

### 2026-12-19 · 001/FR-007a · Documentación en `documentation/` y código en `src/frontend` + `src/backend`
- Etapa: 0 (especificación)
- Agente: principal (Opus): movimiento de archivos y reescritura de rutas (mecánica, con script), FR-007a, `CLAUDE.md`, `supersede.md` y registros.
- Qué se hizo: `docs/`, `specs/` y los registros de la raíz pasan a `documentation/` con `git mv`; se reescribieron las rutas y los enlaces relativos de los archivos vivos (los congelados no se tocan: sus rutas viejas se traducen con `supersede.md`). Las rutas de código de la spec viva pasan a `src/frontend/` y `src/backend/` (shell en `src/backend/shell/`, drivers en `src/backend/drivers/`); Gerardo confirmó la ubicación del shell y de los drivers dentro de `src/backend/`.
- Comando: `python3 -I scripts/dev/check-lessons.py CLAUDE.md` → «8 lección(es) en CLAUDE.md, formato y límites correctos», salida 0; `bash scripts/dev/test-check-lessons.sh` → salida 0; control de enlaces relativos de todos los `.md` → cero rotos; `git diff --check` sin errores.
- Pendiente: `make verify` completo en Docker; se corrió y salió con código 2 por entorno: el build de la imagen `dev` no llega al proxy (`install-tool.sh node`, curl 7) (L-001). Como el cambio es solo de documentación y rutas, no afecta a lo que corre `verify`.

### 2026-12-19 · 015/FR-039 · README de la raíz vivo y con buenas prácticas
- Etapa: 0 (especificación)
- Agente: principal (Opus): FR-039, T030, regla en `CLAUDE.md`, `doc-writer`, lista de `code-reviewer` y registros (solo reglas, sin redactar el README).
- Comando: `python3 -I scripts/dev/check-lessons.py CLAUDE.md` → «8 lección(es) en CLAUDE.md, formato y límites correctos», salida 0; `git diff --check` sin errores.
- Pendiente: `make verify` completo en Docker (el build de la imagen `dev` no llega al proxy en este entorno, L-001).

### 2026-12-19 · 015/T031 · Spec-kit instalado, fijado y versionado (FR-040)
- Etapa: 0
- Agente: principal (Opus) · Revisó: code-reviewer (cambios: restauración segura, versión leída del paquete, control de carpetas, modos 755; corregidos) · Rompió: no aplica (scripts de entorno; pruebas manuales abajo)
- Documentó: doc-writer (Haiku): `documentation/speckit.md` y sección del `README.md`
- Qué se hizo: `uv` 0.14.0 y `specify-cli` 1.5.1 (PyPI) en la imagen `dev`, con hash; `make speckit-init`; `scripts/dev/check-speckit.sh` en `make verify`; skills `/speckit-*` y plantillas versionadas y adaptadas a `documentation/specs/`.
- Decisiones: fila del 2026-12-19 en `documentation/DECISIONS.md`.
- Comando: `docker compose -f docker/compose.yaml build dev` → salida 0 (`reports/verify/build-dev.log`); `make speckit-init` → salida 0, «check-speckit: Spec-kit 1.5.1 instalado y adaptado a documentation/specs/»; `make verify` → salida 2: pasan actionlint, shellcheck, lecciones y Spec-kit; falla terraform por entorno (`registry.terraform.io` bloqueado, L-001).
- Log completo: `reports/verify/20261219T072931Z-verify.log`
- Pruebas manuales: un `specify` falso que toca `CLAUDE.md` deja el archivo restaurado y sale con 1; dos corridas dan el mismo árbol salvo `installed_at`; una ruta `specs/` sembrada hace fallar `check-speckit`; `create-new-feature.sh --dry-run` propone `documentation/specs/016-*`.
- Intentos del ciclo de autocorrección: 2 (trap con variable local; SC2016/SC2015 de shellcheck).
- Pendiente: terraform de `make verify` con el registro real (PC de Gerardo o CI).

### 2026-12-19 · Análisis de riesgos · Reparación de los 42 hallazgos (pedido de Gerardo)
- Etapa: 0
- Agente: principal (Opus) orquestó y decidió; un agente `general-purpose` hizo scripts, CI, Docker, `infra/` y spikes; tres `doc-writer-arquitectura` (Sonnet) escribieron spec, constitución 1.8.1, ADR-0019, `CANONICAL_ENCODING.md`, `CLAUDE.md`, `supersede.md`, casillas de `tasks.md` y planes.
- Qué se hizo: N0 de spec cerrados (NC-007.12 ledger `dbm_batch_ledger`, NC-009.6 presupuesto de la parada, NC-008.5 codificación canónica, NC-012.9 custodia de la clave maestra); precedencia lineal (ADR-0019); `tasks.md` como fuente del estado; `publish-aws.sh` reordenado y reintentable; `verify.sh` falla con `src/` sin manifiestos y corre gitleaks; `gradle_check`, `aws-smoke.sh`, `aws-guard.sh`, `check-lessons.py`, nightly, CodeQL condicionado, `.gitattributes`, `.gitleaks.toml`, Go 1.27.5, política S3 inmutable, overrides es-AR de Spec-kit. Detalle en `documentation/DECISIONS.md` (filas del 2026-12-19).
- Comandos (salida real, fuera del contenedor `dev`):
  - `bash scripts/dev/test-check-lessons.sh` → «todos los casos se comportan como se espera», salida 0
  - `bash scripts/ci/test-aws-guard.sh` → «todos los casos se comportan como se espera», salida 0
  - `python3 -I scripts/dev/check-lessons.py` → «8 lección(es) en CLAUDE.md, formato y límites correctos», salida 0
  - `actionlint .github/workflows/*.yml` (1.7.12) → sin hallazgos, salida 0
  - `shellcheck -S warning` sobre los scripts modificados → sin hallazgos (quedan avisos previos en spikes no tocados)
  - `bash scripts/dev/check-speckit.sh` → «Spec-kit 1.5.1 instalado y adaptado a documentation/specs/», salida 0
  - `go vet ./...` en `spikes/011-go` → sin hallazgos; `terraform fmt -check` y `validate` en `infra/aws` → «Success!» (espejo local verificado, L-001)
- Pendiente: `make verify` completo dentro de Docker (no se construyó la imagen en este entorno, L-001); `code-reviewer` sobre este cambio; variables de repo `HAS_GHAS`, `HAS_BENCH_RUNNER` y `HAS_HYPERV_RUNNER` (persona); ratificar las 35 NC listadas en DECISIONS.md (Gerardo).

### 2026-12-19 · Mejoras propuestas · Features 016, 017 y 018 (pedido de Gerardo)
- Etapa: 0 (solo especificación; no hay código)
- Agente: principal (Opus) decidió el diseño (brief no versionado; las decisiones quedaron como NC y ADR) · Escribieron: tres `doc-writer-arquitectura` (Sonnet): 016 + ADR-0020; 017 + ADR-0021; 018 + ADR-0022, ROADMAP, ESTADO-VIGENTE, `supersede.md`, IDEAS y notas de cruce en 006, 007 y 009
- Qué se hizo: 016 (40 FR, 9 SC, 9 NC, 64 tareas), 017 (24 FR, 6 SC, 8 NC, 41 tareas), 018 (25 FR, 7 SC, 10 NC, 41 tareas); Etapa 12 en el ROADMAP.
- Comandos (salida real, fuera del contenedor `dev`): `bash scripts/dev/check-speckit.sh` → «Spec-kit 1.5.1 instalado y adaptado a documentation/specs/», salida 0.
- Pendiente: `make verify` en Docker (solo cambió documentación, L-001); ratificar ADR-0020 a 0022 y las 27 NC nuevas; resolver las tensiones anotadas en «Contradicciones encontradas» de cada `spec.md` (aprobación desatendida frente a NC-003.1, instancia única de la CLI frente al Art. V, operación `compare` sin Run en 002, ledger por delta frente a 007).

### 2026-12-19 · 015/FR-041 y FR-037 · Constitución 1.9.0: Atomic Design en la UI, Repository y Adapter
- Etapa: 0 (especificación)
- Agente: principal (Opus) para `CLAUDE.md`, `code-reviewer`, `test-breaker` y registros · Documentó: constitución, 015 (spec, plan, tasks, guía, lista de revisión), 010 (spec, plan, tasks) y addendum del ADR-0017 por doc-writer-arquitectura (Sonnet); corrección del addendum por doc-writer (Haiku) · Rompió: no aplica (sin código)
- Comando: `python3 scripts/dev/check-lessons.py`
- Salida (código 0): `check-lessons: 8 lección(es) en CLAUDE.md, formato y límites correctos`.
- `make verify`: código 2, por entorno (el build de la imagen `dev` no llega al proxy del anfitrión: `curl: (7) Failed to connect to 127.0.0.1 port <proxy>` al bajar Node).
- Pendiente: `make verify` completo en Docker; T032 (reglas de `depcruise` y angular-eslint) depende de 001 T005.

### 2026-12-19 · 015/FR-042 · Constitución 1.10.0: módulos genéricos y agnósticos en el backend
- Etapa: 0 (especificación)
- Agente: principal (Opus) para `CLAUDE.md`, `code-reviewer`, `test-breaker` y registros · Documentó: constitución, ADR-0023, 015 (spec, plan, tasks, guía, lista de revisión), planes de 001/011/012/014 y `supersede.md` por doc-writer-arquitectura (Sonnet); dos aclaraciones (Adapter fuera de `lib`, `lib` sin `shared`) por doc-writer (Haiku) · Rompió: no aplica (sin código)
- Comando: `python3 scripts/dev/check-lessons.py` · Código de salida: 0 · Salida: `check-lessons: 8 lección(es) en CLAUDE.md, formato y límites correctos`
- `make verify`: no corre en este entorno (el build de la imagen `dev` no llega al proxy del anfitrión, ver entradas anteriores). Pendiente en la PC de Gerardo.

### 2026-12-19 · Feature nueva 019 · Mapeo a un destino existente (pedido de Gerardo)
- Etapa: 0 (solo especificación; no hay código)
- Agente: principal (Opus) decidió el alcance y el diseño (las decisiones quedaron como NC-019.1 a 019.11 y ADR-0024) · Escribió: `doc-writer-arquitectura` (Sonnet): spec, plan, tasks, quickstart, ADR-0024, notas de cruce en 006 FR-003, 016 y 018 FR-002, `supersede.md`, ROADMAP, ESTADO-VIGENTE e IDEAS I-010
- Qué se hizo: 019 (24 FR, 7 SC, 11 NC, 33 tareas). Check opcional en el paso de mapeo para emparejar tablas y columnas de origen con las de un destino que ya existe; Etapa 12 en orden 018 → 019 → 016 → 017.
- Comandos (salida real, fuera del contenedor `dev`): `bash scripts/dev/check-speckit.sh` → «Spec-kit 1.5.1 instalado y adaptado a documentation/specs/», salida 0; `python3 scripts/dev/check-lessons.py` → «8 lección(es) en CLAUDE.md, formato y límites correctos», salida 0.
- Pendiente: `make verify` en Docker (solo cambió documentación, L-001); respuesta de Gerardo a la regla de tipos (NC-019.3); ratificar ADR-0024 y las 11 NC; enmiendas a 006, 007 y 008 que pide la tarea T003 de 019 (ver «Contradicciones encontradas» de su `spec.md`).

### 2026-12-19 · Reauditoría de la spec: 49 hallazgos corregidos (ADR-0025, constitución 1.10.1)
- Etapa: 0 (especificación)
- Pedido: Gerardo aprobó arreglar los 49 hallazgos de la reauditoría (Claude Doc «Reauditoría de la spec de DBMigrator por niveles») con la opción recomendada de cada uno.
- Agente: principal (Opus) para el reparto, `scripts/dev/verify.sh`, `scripts/dev/check-frozen.sh`, `documentation/frozen-files.sha256` y registros · Documentó: `doc-writer-arquitectura` (tres grupos: integridad 002/004/006–009/011/013/014 y `supersede.md`; features 016–019, ADR-0020 a 0024, ROADMAP y ESTADO-VIGENTE; constitución 1.10.1, ADR-0023 y 0025, 001/003/005/010/012/015, `CLAUDE.md`, skills y plantillas) y `doc-writer` (cabos sueltos).
- Código: `verify.sh` corre Gradle solo en la raíz de cada build (hallazgo 32) y suma el control de archivos congelados (hallazgo 12).
- Tareas: 015 T009 y T019 marcadas hechas (los agentes `test-breaker`, `doc-writer` y `doc-writer-arquitectura` existen con su modelo); T007 queda parcial; 019 T003 hecha (NC-006.7, NC-007.17, NC-008.8).
- Comandos (salida real, fuera del contenedor `dev`):
  - `bash scripts/dev/check-frozen.sh` · salida 0 · `Archivos congelados intactos: 51`
  - `bash scripts/dev/check-speckit.sh` · salida 0
  - `python3 scripts/dev/check-lessons.py CLAUDE.md` · salida 0 · `check-lessons: 8 lección(es) en CLAUDE.md, formato y límites correctos`
  - `bash -n scripts/dev/verify.sh` · salida 0; `run_gradle_roots` probado con un build de raíz y un subproyecto: corre solo `./a/jvm`, y sin builds avisa «omitido».
- `make verify`: no corre en este entorno (sin Docker). shellcheck no está instalado acá: pendiente en la PC de Gerardo o en CI.
- Pendiente: ratificar las 29 NC nuevas; confirmar el código 130 de la CLI (NC-016.10); medir 011 T035 (GODEBUG con Go 1.27.5).

### 2026-12-21 · Tercera auditoría de la spec: 64 hallazgos corregidos (ADR-0027)
- Etapa: 0 (especificación)
- Pedido: Gerardo pidió revisar las specs, clasificar errores e inconsistencias por nivel y aplicar los fix con la opción recomendada.
- Agente: principal (Opus) para la auditoría (tres revisores en paralelo, solo lectura), el reparto, el `Makefile` y los registros · Documentó: `doc-writer-arquitectura` (cuatro grupos: 001–005/011/014; 006–010/012 y `CANONICAL_ENCODING.md`; 013/015–019 y ADR-0024/0026; ROADMAP, `supersede.md`, ADR-0027, DECISIONS, REVISION, ESTADO-VIGENTE).
- Hallazgos: 0 N0, 11 N1, 33 N2, 20 N3 (lista en ADR-0027). NC nuevas: NC-001.14, NC-005.5, NC-007.19; 12 NC ajustadas. Tareas nuevas: 003 T023, 007 T041, 011 T036, 014 T023.
- Código: `Makefile` suma `test-tla` como target pendiente (`pending.sh`, 015 T034).
- Comandos (salida real, fuera del contenedor `dev`):
  - `bash scripts/dev/check-frozen.sh` · salida 0 · `Archivos congelados intactos: 51`
  - `bash scripts/dev/check-speckit.sh` · salida 0 · `check-speckit: Spec-kit 1.5.1 instalado y adaptado a documentation/specs/`
  - `python3 scripts/dev/check-lessons.py` · salida 0 · `check-lessons: 8 lección(es) en CLAUDE.md, formato y límites correctos`
  - `DBM_IN_CONTAINER=1 make test-tla` · salida 2 · `make test-tla todavía no está habilitado: lo habilita 015 T034 (...)` (fallo intencional del stub)
- `make verify`: no corre en este entorno (sin Docker: `failed to connect to the docker API`). Pendiente en la PC de Gerardo o en CI.
- Pendiente: ratificar NC-001.14, NC-005.5, NC-007.19 y los ajustes; confirmar `Ctrl+Shift+F12` (parada) y `Shift+F1` (lista de atajos).

### 2026-12-26 · 015 FR-044/T035 · Equipo de agentes: orquestador Fable 5.1 y expertos Opus 5.5 (parcial)
- Etapa: 0 (especificación y configuración de agentes; sin código de producto)
- Pedido: Gerardo pidió que un orquestador Fable 5.1 reparta las tareas, pruebe, revise, devuelva los hallazgos y junte el código, y que cada agente sea experto en algo con Opus 5.5.
- Agente: principal (Opus) para `.claude/agents/` (`orchestrator`, ocho `expert-*`, modelos de `test-breaker` y `code-reviewer`), `.gitignore`, `scripts/dev/verify.sh` y registros · Documentó: `doc-writer-arquitectura` (Sonnet): constitución 1.11.0 (Art. XX), 015 FR-044, SC-014, NC-015.2 a 015.5, T035, plan, quickstart, lista de revisión, ADR-0028, `CLAUDE.md`, `supersede.md`, ROADMAP, ESTADO-VIGENTE y plantilla de PR · Rompió: no aplica (sin código)
- Verificado contra la documentación oficial de subagentes de Claude Code (code.claude.com/docs/en/sub-agents): `model:` acepta IDs completos; `Agent(tipo, ...)` solo restringe en la sesión principal (`claude --agent`); si el modelo fijado no está disponible, Claude Code usa otro.
- Comandos: ver la sección de salida real abajo.
- Pendiente: T035 (prueba real del ciclo con la primera tarea de producto de la Etapa 1, sección en `onboarding.md`); `make verify` en Docker. Actualización 2026-12-26: Gerardo ratificó NC-015.2 a 015.5 y permitió lanzar los `expert-*` sin preguntar (`Task(expert-*)` en `.claude/settings.json`).

### 2026-12-26 · 019 · Ratificación de NC-019.1 a 019.11 y ADR-0024 (pedido de Gerardo)
- Etapa: 0 (solo registros; no hay código). Gerardo pidió aplicar la opción recomendada en los pendientes del mapeo a un destino existente: NC-019.1, 019.2 y 019.4 a 019.11 quedan ratificadas y ADR-0024 pasa a «Aceptado» (NC-019.3 ya estaba elegida). NC-019.12 a 019.14 siguen en el grupo de la reauditoría (ADR-0025). Recuento: 185 NC, 93 pendientes (sumando las ratificaciones del mismo día en otros hilos).
- `make verify`: no corrido (solo cambiaron registros); queda para la PC de Gerardo.

### 2026-12-26 · 015 FR-045/T036 · Eficiencia algorítmica en todos los lenguajes (parcial)
- Etapa: 0 (especificación y reglas de agentes; sin código de producto)
- Pedido: Gerardo pidió que los agentes escriban código con la menor complejidad algorítmica posible, sobre todo en Node.js por el heap, y también en los otros lenguajes.
- Agente: principal (Opus) para `.claude/agents/` y registros · Documentó: `doc-writer-arquitectura` (Sonnet): constitución 1.12.0 (Art. XIII), 015 FR-045, SC-015, NC-015.6 y 015.7, T036, plan, lista de revisión, ADR-0029, `documentation-standard.md`, `CLAUDE.md`, `supersede.md`, ROADMAP, ESTADO-VIGENTE, DECISIONS, REVISION y plantilla de PR · Rompió: no aplica (sin código)
- Comandos (fuera del contenedor):
  - `bash scripts/dev/check-frozen.sh` · salida 0 · Archivos congelados intactos: 51
  - `python3 scripts/dev/check-lessons.py` · salida 0 · check-lessons: 8 lección(es) en CLAUDE.md, formato y límites correctos
  - `bash scripts/dev/check-speckit.sh` · salida 0 · check-speckit: Spec-kit 1.5.1 instalado y adaptado a documentation/specs/
- `make verify`: no corre en este entorno (sin Docker: `failed to connect to the docker API`). Pendiente en la PC de Gerardo o en CI.
- Pendiente: ratificar NC-015.6 y NC-015.7; T036 a a d (lint, pruebas de escala y prueba de heap) cuando exista código.

### 2026-12-28 · transversal · Correcciones del Analyze de Spec-kit: 50 hallazgos (ADR-0030, constitución 1.12.1)
- Etapa: 0 (especificación y reglas de agentes; sin código de producto)
- Pedido: Gerardo pidió correr el Analyze de Spec-kit y después aplicar el fix recomendado de cada hallazgo. Informe: https://claude.ai/artifact/YFcfwKJGbqYBfoqw1VRVmp
- Agente: principal (Opus) para `.claude/agents/`, `/autocorregir`, los cambios de `CLAUDE.md` con el texto que redactó el agente de documentación, y los registros · Documentó: `doc-writer-arquitectura` (Sonnet, cuatro encargos con archivos exclusivos) y `doc-writer` (Haiku, un ajuste en 007): specs, planes, tareas, constitución, `supersede.md`, ROADMAP, ESTADO-VIGENTE, ADR y REVISION · Rompió: no aplica (sin código)
- Resultado: 23 NC nuevas, 22 tareas nuevas y 012 T018 partida en dos; 467 requisitos antes y después, ninguno se perdió.
- Comandos (fuera del contenedor):
  - `bash scripts/dev/check-frozen.sh` · salida 0 · Archivos congelados intactos: 51
  - `python3 scripts/dev/check-lessons.py` · salida 0 · check-lessons: 8 lección(es) en CLAUDE.md, formato y límites correctos
  - `bash scripts/dev/check-speckit.sh` · salida 0 · check-speckit: Spec-kit 1.5.1 instalado y adaptado a documentation/specs/
- `make verify`: no corre en este entorno (sin Docker: `failed to connect to the docker API`). Pendiente en la PC de Gerardo o en CI.
- Pendiente: ratificar las 23 NC (lista en `documentation/DECISIONS.md`); `SKIP_DOCS=1` no existe hasta 015 T008.

### 2026-12-29 · transversal · Correcciones del segundo Analyze de Spec-kit: 48 hallazgos (ADR-0031, constitución 1.12.2)
- Pedido de Gerardo («Si, aplica las correcciones necesarias y recomendadas»). Solo especificación y textos de agentes; sin código de producto. No se marcó ninguna casilla.
- Cambios: 6 NC nuevas (007.25, 007.26, 007.27, 008.11, 016.20, 017.16) y 40 ajustadas en el lugar; 10 tareas nuevas (001 T060, 002 T037 y T038, 003 T024 y T025, 004 T024, 006 T022, 007 T049, 008 T031, 012 T022) y varias partidas por etapa; `supersede.md`, ROADMAP y ESTADO-VIGENTE al día.
- Quién escribió: `doc-writer-arquitectura` (Sonnet) y `doc-writer` (Haiku) la documentación; el agente principal (Opus 5.6), las decisiones y los registros. Auditoría independiente del diff, en solo lectura, con dos agentes que no lo escribieron: 42 observaciones, corregidas. Lo corregido en esa última vuelta lo releyó el agente principal en las reglas de 007, 008, 017 y 019; no tuvo una segunda auditoría independiente.
- Controles corridos:
  - `bash scripts/dev/check-frozen.sh` · salida 0 · Archivos congelados intactos: 51
  - `python3 scripts/dev/check-lessons.py` · salida 0 · check-lessons: 9 lección(es) en CLAUDE.md, formato y límites correctos
  - `bash scripts/dev/check-speckit.sh` · salida 0 · check-speckit: Spec-kit 1.5.1 instalado y adaptado a documentation/specs/
- `make verify`: no corre en este entorno (sin Docker). Pendiente en la PC de Gerardo o en CI.
- Pendiente: ratificar las NC (lista en `documentation/DECISIONS.md`) y aceptar ADR-0031.

### 2026-12-29 · Revisión independiente de ADR-0031 y ratificación
- Pedido de Gerardo: aplicar las acciones recomendadas para los casos pendientes, con criterio de migración de datos. Solo especificación, registros y `.gitleaks.toml`; sin código de producto.
- Revisores de solo lectura que no escribieron el texto: 11 casos de datos y 5 de coherencia, después 8 y después 1. Más los huecos que avisaron los redactores (`doc-writer-arquitectura` y `doc-writer`). Todo corregido.
- `make verify` completo: **pasó en el CI de GitHub** (contenedor `dev`) para el commit `6f4122b`, run 52428841348: `docker compose … run --rm dev make verify` · salida 0 · «verify: todos los controles que corresponden a esta etapa pasaron». Omitidos con aviso: TS/Angular, Go, Rust y Java (sin manifiestos todavía) y zizmor dentro de la imagen (corre como job aparte y pasa).
- El mismo run quedó en rojo por Trivy: `github-pat` en `.gitleaks.toml:13`. Falso positivo: es el token inventado que usa `scripts/dev/test-check-lessons.sh`. Se reescribió la expresión para que acepte exactamente el mismo texto sin contenerlo entero; no se agregó ninguna excepción.
- Controles locales:
  - `bash scripts/dev/check-frozen.sh` · salida 0 · Archivos congelados intactos: 51
  - `python3 scripts/dev/check-lessons.py` · salida 0 · check-lessons: 9 lección(es) en CLAUDE.md, formato y límites correctos
  - `bash scripts/dev/test-check-lessons.sh` · salida 0 · todos los casos se comportan como se espera
  - `bash scripts/dev/check-speckit.sh` · salida 0 · check-speckit: Spec-kit 1.5.1 instalado y adaptado a documentation/specs/
- Pendiente: que Gerardo decida las 7 NC que cambiaron de fondo y si la Etapa 1 arranca con brechas N0 abiertas.
- CI de `eb4f6e0` (run 52439661662): `make verify` · salida 0; Trivy sobre el repositorio pasa; Trivy sobre la imagen `dev` · salida 1, 112 HIGH/CRITICAL en herramientas de desarrollo (detalle en `documentation/handoff.md`).

### 2026-12-29 · Etapa 1 habilitada en Linux x64
- Decisiones de Gerardo por tarjeta: arrancar en Linux con las brechas N0 abiertas y aprobar las 7 NC que cambiaron de fondo. Solo documentación y registros; `make verify` corre en el CI al empujar.

### 2026-12-29 · 001/T001 a T009 · Fase 1, preparación de la plataforma
- Etapa: 1 (Linux x64)
- Agente: expert-core-ts y expert-platform-ops · Revisó: code-reviewer (**aprobado**, sin bloqueantes) · Rompió: test-breaker (3 rondas y un control puntual)
- Documentó: doc-writer (Haiku)
- Equipo (FR-044): core-ts en `agent/001-fase1-expert-core-ts` (T001 a T007, scripts de `package.json` de T008 y sus pruebas) · platform-ops en `agent/001-fase1-expert-platform-ops` (`scripts/dev/`, `Makefile`, `ci.yml`, Dependabot) · doc-writer (T009, README, TSDoc). Modelos, según la configuración de cada agente: expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1, doc-writer Haiku. **Desvío**: la sesión que orquestó corrió con Opus 5.6, no con Fable 5.1 (no se arrancó con `claude --agent orchestrator`); no escribió código de producto ni pruebas. Rondas de devolución: 5 (3 de test-breaker, 1 de su control puntual y 1 de la revisión)
- Desvío de reparto: en la ronda 2, core-ts tocó `scripts/dev/npm-run.sh` y su prueba, que son de platform-ops.
- Qué se hizo: esqueleto de `src/` y `tests/`, versiones exactas y lock, TypeScript estricto, ESLint, capas con dependency-cruiser, Vitest, Stryker, Playwright, knip, `check:forbidden`, `test:inventory`, `npm ci` reproducible sin scripts de instalación y los documentos base. `src/backend/shell/` no existe (salida de T001). Todavía no hay código de la app.
- Hallazgos de test-breaker: 16 (2 bloqueantes), 11 y 8, más 2 del control puntual; todos corregidos en el código. Una prueba propia de test-breaker partía de una premisa vieja y la corrigió él, con control negativo.
- Decisiones: ver las filas del 2026-12-29 en `DECISIONS.md` (001 Fase 1)
- Comando: `bash scripts/dev/verify.sh` dentro de la imagen `dev` (lo que corre `make verify` en el contenedor), con la red del anfitrión y un espejo local de Terraform (L-001). `make verify` por `docker compose` no llega a npm desde este entorno; lo corre el CI.
- Código de salida: 0
- Intentos del ciclo de autocorrección: ninguna falla pasó de 2
- Reescritura: sí, `check:forbidden` (T007): la primera versión buscaba con expresiones regulares línea por línea y se evadía; se rehízo sobre el parser de TypeScript. Después tuvo tres correcciones más. No se tomó como diseño mediocre, con acuerdo de code-reviewer: cada una sumó una evasión que faltaba, sin casos especiales, sobre el mismo diseño.
- Commits: los `fix(001)` son correcciones dentro de la tarea de SDD, no ODD.
- Salida de `make verify`:
  ```
  ✔ no dependency violations found (0 modules, 0 dependencies cruised)
  check:forbidden: sin violaciones
   Test Files  31 passed (31)
        Tests  587 passed (587)
  AVISO: el proyecto native no tiene pruebas todavía (las trae 001 T042 y 002 (App DB y TraceStore con better-sqlite3))
  test:inventory: 0 símbolos; matriz en documentation/TEST_MATRIX.md
     ok: TypeScript/Angular (npm ci y npm run verify) en .
  AVISO: omitido Go (vet, golangci-lint, test): no hay go.mod (todavía no existe esa parte del producto)
  AVISO: omitido Rust (clippy, test): no hay Cargo.toml (todavía no existe esa parte del producto)
  AVISO: omitido Java (Gradle check): no hay build.gradle* (todavía no existe esa parte del producto)
     ok: actionlint
     ok: terraform (fmt, init, validate) en infra/aws
     ok: shellcheck (scripts/ y docker/)
     ok: gitleaks
  AVISO: omitido zizmor: no está instalado en esta imagen
     ok: prueba de la instalación npm reproducible (scripts/dev/npm-run.sh)
     ok: Spec-kit versionado y adaptado a documentation/specs/ (015 FR-040)
     ok: archivos congelados intactos (documentation/frozen-files.sha256)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  exit=0
  ```
- Sin correr: Windows y ARM64, `ng build`, Playwright y zizmor en la imagen.
- CI de `1978f97` (run 52473960489): el job con `make verify` pasa; el único paso en rojo es Trivy sobre la imagen `dev`, igual que antes.
- Pendiente: el alcance de la regla de nombres de motores antes de T010 y T015, y las ratificaciones de `DECISIONS.md`.

### 2026-12-29 · 015 (entorno) · Vulnerabilidades de la imagen `dev`
- Pedido de Gerardo: actualizar las herramientas que Trivy marca y que dejaban el CI en rojo. Flujo ODD: la prueba que falla es el paso «Trivy sobre la imagen dev» (run 52473960489, salida 1, 112 HIGH/CRITICAL).
- Agente: principal (Opus 5.6) · Revisó: code-reviewer (cambios menores, aplicados; después se agregó `main.date` para que golangci-lint informe su versión). Sin test-breaker: no hay código de producto.
- Causa: binarios oficiales compilados con un Go viejo (aun en su última versión), npm 11.19.0 de Node 24.21.0, base de Ubuntu vieja y el pip del Python de Spec-kit.
- Qué se hizo: gitleaks 8.30.1, actionlint 1.7.12, golangci-lint 2.16.0 y terraform 1.17.3 se compilan con Go 1.27.5; npm 11.21.3 con `tar` 7.5.24; base `ubuntu:22.04` nueva; sin ese pip. Excepción de 21 CVE de la `tar` de npm, aprobada por Gerardo hasta el 2027-03-31. Se probó tar 8 dentro de npm: `npm ci` falla.
- Comandos: `trivy image --scanners vuln,secret --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 --ignorefile .trivyignore.yaml dbmigrator-dev:local` (0.70.0, la del CI) y `bash scripts/dev/verify.sh` en la imagen nueva, con la red del anfitrión y espejo de Terraform (L-001).
- Código de salida: 0 y 0
  ```
  usr/local/bin/actionlint      gobinary  0
  usr/local/bin/gitleaks        gobinary  0
  usr/local/bin/golangci-lint   gobinary  0
  usr/local/bin/terraform       gobinary  0
  Test Files  31 passed (31)
       Tests  587 passed (587)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Sin correr: build en arm64.

### 2026-12-29 · 015 (especificación) · Probar la app en Docker, en la PC y en un servidor (NC-015.10)
- Pedido de Gerardo, solo para desarrollo; eligió «PC y servidor, por túnel SSH». Solo documentación: no hay código ni casillas marcadas.
- Redactó: `doc-writer-arquitectura` (Sonnet). Revisó: `code-reviewer` (aprobado con correcciones; aplicadas las importantes y casi todas las menores). Registros y un ajuste de una frase en FR-016: agente principal (Opus 5.6).
- Comandos: `check-frozen.sh`, `check-lessons.py` y `check-speckit.sh`. Código de salida: 0 en los tres.
  ```
  Archivos congelados intactos: 51
  check-lessons: 13 lección(es) en CLAUDE.md, formato y límites correctos
  check-speckit: Spec-kit 1.5.1 instalado y adaptado a documentation/specs/
  ```
- Sin correr: `make verify` completo en local (no cambió código). Sin medir: que WebKitGTK abra con `cap_drop: [ALL]` (015 T003).

## 2026-12-29 — Tercer Analyze de Spec-kit: correcciones de la especificación (primera parte)
- Pedido: Gerardo, tarjeta «Sí, corregir los 36». Informe corrido sobre `7343a82`: 36 hallazgos (TA-01 a TA-36).
- Aplicados: TA-01 a TA-13, TA-19 a TA-22, TA-28 a TA-35 (features 002 a 009, 013, 016 a 019, ROADMAP, `supersede.md`, ESTADO-VIGENTE, ADR-0032) y TA-36 salvo su línea en la 011. Escribió `doc-writer-arquitectura` (Sonnet).
- Dos auditorías por agentes que no escribieron el cambio (L-009): la primera encontró 22 defectos (6 altos, 13 medios, 3 bajos) y la segunda, 4 altos o medios y 5 bajos, ninguno crítico. Todos corregidos; la última corrección la revisó solo el agente principal.
- Pendientes: TA-14 a TA-18 y TA-23 a TA-27 (Etapa 1 y CI), después de integrar lo que está en curso en la 015.
- Controles corridos (código 0): `check-frozen.sh`, `check-speckit.sh` y `check-lessons.py`. No cambió código: `make verify` no se corrió en local.

## 2026-12-29 — Tercer Analyze de Spec-kit: correcciones (segunda parte, Etapa 1 y CI)
- Aplicados: TA-14, TA-16, TA-17, TA-18, TA-26, TA-27 y el resto de TA-36; más `bigint` como *string* (001 FR-014) en 001 T031. Textos: `doc-writer-arquitectura` (Sonnet), revisados por el agente principal, que cambió `ci.yml`.
- `ci.yml`: los jobs de integración endurecida y E2E se activan cuando su propio target deja de llamar a `pending.sh` (antes, con solo crear `Cargo.toml`, y fallaban siempre); el de Windows ya no espera el `go.mod` de la Etapa 3.
- Prueba del paso `detect` con seis árboles armados, código 0 en todos:
  ```
  hoy              has-hardened=false has-e2e=false has-windows=false
  con app          has-hardened=false has-e2e=false has-windows=false
  hardened listo   has-hardened=true  has-e2e=false has-windows=false
  e2e listo        has-hardened=false has-e2e=true  has-windows=false
  e2e sin app      has-hardened=false has-e2e=false has-windows=false
  windows          has-hardened=false has-e2e=false has-windows=true
  ```
- `actionlint` 1.7.12 (código 0) y `zizmor` 1.33.1 sin conexión («No findings to report»). `make verify` local no se corrió (sin Docker): lo corre CI.
- Pendientes: TA-15 y TA-23 (código de `package.json` y de los controles), TA-24, TA-25 y dos frases de 015 T033, cuando se integre lo que está en curso en la 015.

### 2026-12-29 · 015/T006, T008, T033a y T036a (a) y (b), y 011/T010 · Controles de TypeScript
- Etapa: 1 (Linux x64), paso 2 del ROADMAP
- Agente: expert-core-ts y expert-platform-ops · Revisó: code-reviewer (dos pasadas: «cambios», con un bloqueante chico en cada una) · Rompió: test-breaker (2 rondas)
- Documentó: doc-writer (Haiku): TSDoc, `scripts/README.md`, `documentation/pruebas.md`, `ci-cd.md`, `supersede.md`, README y las marcas de `tasks.md`
- Equipo (FR-044): core-ts en `agent/015-controles-core-ts` y `agent/015-controles-lib-ts` (ESLint, `check:forbidden`, dependency-cruiser, `tests/support/scale.ts`) · platform-ops en `agent/015-controles-platform-ops` (`scripts/dev/`, compose, `ci.yml`). Modelos, según la configuración de cada agente: expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1, doc-writer Haiku. **Desvío**: orquestó Opus 5.6, no Fable 5.1; no escribió código de producto ni pruebas. Rondas de devolución: 4 (2 de test-breaker y 2 de la revisión)
- Qué se hizo: `check:docs` con TSDoc obligatorio, `SKIP_DOCS=1` para el árbol de un experto (en CI falla), reglas de copia acumulada y de `shift()` en bucle, identificadores en ASCII, módulos genéricos de `lib` con prueba y README, y prueba de escala sin reloj.
- Hallazgos de test-breaker: 13 en la primera ronda (2 altos) y 3 en la segunda (1 alto). Todos corregidos en el código.
- Pruebas ajustadas, con autorización del orquestador: 5 fixtures cambiaron de carpeta, porque un archivo suelto en `lib/` ahora es una falta; los fixtures de `check-forbidden.lib*` suman el import de su módulo; los casos de sonarjs salieron con el plugin.
- Decisiones: filas del 2026-12-29 en `DECISIONS.md` (sonarjs reemplazado y SQLite ratificada por Gerardo; copias acumuladas).
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev` reconstruida con las herramientas nuevas, sin `SKIP_DOCS`, con la red del anfitrión y espejo de Terraform (L-001)
- Código de salida: 0
- Intentos del ciclo de autocorrección: ninguna falla pasó de 2
- Reescritura: no
- Salida:
  ```
  check:forbidden: sin violaciones
   Test Files  46 passed (46)
        Tests  1000 passed (1000)
     ok: TypeScript/Angular (npm run verify) en .
     ok: documentación (check:docs, 015 T008)
     ok: gitleaks
     ok: lecciones aprendidas (CLAUDE.md)
     ok: prueba del control de documentación (scripts/dev/check-docs.sh)
     ok: archivos congelados intactos (documentation/frozen-files.sha256)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- La última corrección de la segunda pasada (copia dentro de una propiedad) la comprobaron las pruebas y el orquestador; code-reviewer había dejado escrito el arreglo.
- Sin correr: Windows y ARM64. Go, Java y Rust: sus controles llegan con su primer código (T006, T008, T033 y T036 siguen abiertas).

## 2026-12-29 — Tercer Analyze de Spec-kit: correcciones (tercera parte; 36 de 36)
- TA-15: `npm run verify` corre `test:coverage` (proyectos `unit` y `native` juntos, umbrales de §16.8) y `test:components` (`scripts/component-tests.ts`, `ng test`; avisa mientras no haya `.spec.ts` en `src/frontend`). TA-23: los modelos de `src/backend/tla-tsTest/` quedan fuera del inventario, la cobertura y Stryker. TA-24: lo resolvió la 015 T008. TA-25: `orchestrator` regenera `TEST_MATRIX.md` al integrar. TA-27: 015 T033d va antes de 012 T001.
- Código y pruebas: agente principal (Opus 5.6). Documentación: `doc-writer` (Haiku). Revisión: `code-reviewer`, aprobado con 2 hallazgos importantes y 2 menores, los 4 corregidos.
- Control negativo, con un archivo sin prueba en `domain`: `npm run test:coverage`, código 1:
  ```
  ERROR: Coverage for lines (0%) does not meet "src/backend/domain/**" threshold (98%)
  ERROR: Coverage for branches (0%) does not meet "src/backend/domain/**" threshold (95%)
  ```
- `npm run verify` y `check:docs` en local con Node 24.21.0, sin Docker: código 0 en los dos.
  ```
  Test Files  46 passed (46)
       Tests  1007 passed (1007)
  test:inventory: 0 símbolos; matriz en documentation/TEST_MATRIX.md
  ```
- `make verify` en CI sobre `dc4e7e0`: código 1. `scale.test.ts` pasó el tope de 5 s por prueba (tardó 5,7 s; 1 falla de 1007).
  ```
  Error: Test timed out in 5000ms.  tests/unit/tooling/scale.test.ts > rejects an O(n²) function declared O(n)
  ```
  Causa: la cobertura de V8 hace unas 10 veces más lento un bucle largo. Medido en local en `scale.test.ts`: 0,6 s sin cobertura y 2,5 s con cobertura. Corrección: `testTimeout` de 30 s en `vitest.config.ts`; ninguna prueba ni aserción cambió.

### 2026-12-29 · 015/T022, 010/T002 y T004 · Primera pantalla de la app, textos y tema
- Etapa: 1 (Linux x64), paso 3 del ROADMAP
- Agente: expert-frontend-angular y expert-platform-ops · Revisó: code-reviewer (T022: «cambios», después aprobado; 010: aprobado con ajustes, después aprobado) · Rompió: test-breaker (1 ronda por entrega)
- Documentó: doc-writer (Haiku): TSDoc, READMEs, `pruebas.md`, `plan.md` · doc-writer-arquitectura (Sonnet): ADR-0033
- Equipo (FR-044): frontend en `agent/015-t022-frontend` y `agent/010-t002-t004` (`src/frontend/`, `src/backend/shared/i18n/`, `tests/e2e/`, oráculo adversarial) · platform-ops en `agent/015-t022-ops` y `agent/015-t022` (`scripts/dev/`, Docker, Makefile). Modelos, según la configuración de cada agente: expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1, doc-writer Haiku, doc-writer-arquitectura Sonnet. **Desvío**: orquestó Opus 5.6, no Fable 5.1; no escribió código de producto ni pruebas. Rondas de devolución: 4 (T022: test-breaker y revisión; 010: test-breaker y revisión)
- Qué se hizo: `make dev-web` y `make test-e2e-web`; pantalla mínima en Angular 22 sin zone.js; Transloco con catálogo único en es-AR; tema claro y oscuro de Material desde `theme.ts`; fuente Inter dentro de la app; átomo `dbm-button`; pruebas en Chromium de consola, red, `axe-core` y CSP.
- Hallazgos de test-breaker: 4 en T022 (servidor ajeno en el puerto, `console.assert` y errores tardíos sin ver, listas vacías en el control de permisos, lectura del pin de Chromium) y 1 en 010 (valores de un mensaje con prototipo). Todos corregidos en el código.
- Decisiones: ADR-0033 (Propuesto). Abiertas: licencias OFL-1.1 y Python-2.0; bloqueos de firma en `.claude/settings.json`
- Consola de Chrome: sin errores ni advertencias, en claro y en oscuro (lo exige `web-shell.spec.ts`)
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`, sin `SKIP_DOCS`, con la red del anfitrión y espejo de Terraform (L-001)
- Código de salida: **1**. Falla un solo control: los bloqueos de firma que esperan la respuesta de Gerardo. **015 T022 sigue abierta por eso**
- Intentos del ciclo de autocorrección: 3 como máximo (observar la caché de `IcuTranspiler`)
- Reescritura: no
- Salida:
  ```
   Test Files  47 passed (47)     Tests  1018 passed (1018)
   Test Files  10 passed (10)     Tests  227 passed (227)
     ok: TypeScript/Angular (npm run verify) en .
     ok: documentación (check:docs, 015 T008)
     ok: gitleaks
  check-claude-deny: firma: «gpg --detach-sign app.AppImage» no está bloqueado por ninguna regla de permissions.deny
     FALLA: bloqueos de publicación y firma (.claude/settings.json, 015 FR-031)
  verify: FALLARON 1 control(es):
    - bloqueos de publicación y firma (.claude/settings.json, 015 FR-031)
  ```
- Comando: `make test-e2e-web` en la imagen `test-e2e`, sin privilegios. Código de salida: 0
  ```
  Running 8 tests using 2 workers
    8 passed (7.5s)
  test-e2e-web-oracle-adversarial: todos los casos pasaron
  ```
- 001 T036 queda hecha: `ng test` pasa con los primeros componentes. 001 T034 sigue abierta por los mínimos de `lib`, `shared`, `main` y `engine-host`.
- Sin correr: WebView real (tauri-driver, 015 T011), Windows y ARM64.

### 2026-12-29 · 001/T013 · Estados del Run
- Etapa: 1 (Linux x64), primera pieza de `domain`
- Agente: expert-core-ts (`agent/001-t013`) · Revisó: code-reviewer (aprobado, 2 menores de estilo en la prueba) · Rompió: test-breaker (1 ronda, 18 mutantes: 17 rojos y 1 equivalente)
- Documentó: el experto escribió el resumen de las tres constantes; no hay funciones
- Equipo (FR-044): modelos como en la entrada anterior, con el mismo desvío. Rondas de devolución: 1 (el orquestador pidió sacar una clase propia para congelar el conjunto, que la spec no pide)
- Qué se hizo: `RUN_STATUSES` (22), `RunStatus` y `TERMINAL_STATUSES` (7), como en §6.3. Los tres estados de 016 los suma 016 T032.
- Comando: `npm run verify` y `npm run check:docs` en la imagen `dev`. Código de salida: 0 en los dos
- Intentos del ciclo de autocorrección: 2 (lint de la prueba)
- Reescritura: no
- Salida:
  ```
  check:forbidden: sin violaciones
  ✓ unit tests/unit/domain/run/RunStatus.test.ts (8 tests)
  ```
- Pendiente: nada

### 2026-12-31 · 015/T022 (cierre) y 001/T034 (mínimos) · Respuestas de Gerardo a cuatro tarjetas
- Etapa: 1 (Linux x64)
- Agente: expert-platform-ops (`agent/010-t002-t004`, commits 3cbad71 y 1e21c8c) · Revisó: code-reviewer («cambios»: 2 importantes y 5 menores; corregidos y comprobados por el orquestador) · Rompió: no aplica, son datos de configuración con una prueba que los pone en rojo
- Documentó: doc-writer-arquitectura (Sonnet) y doc-writer (Haiku)
- Equipo (FR-044): Opus 5.5 el experto, Fable 5.1 code-reviewer. **Desvío**: orquestó Opus 5.6. Rondas de devolución: 1
- Qué se hizo: cinco bloqueos de firma más en `.claude/settings.json` (los aplicó el orquestador con la aprobación de Gerardo); mínimos de `lib`, `shared`, `main` y `engine-host`; OFL-1.1 y Python-2.0 en la lista de CI.
- Decisiones: NC-001.13 (ajuste), NC-001.15 y NC-001.16
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`, sin `SKIP_DOCS`, con la red del anfitrión y espejo de Terraform (L-001)
- Código de salida: 0. **Cierra 015 T022**, que el 2026-12-29 solo tenía rojo el control de firma
- Intentos del ciclo de autocorrección: 1 por falla
- Reescritura: no
- Salida:
  ```
   Test Files  49 passed (49)     Tests  1036 passed (1036)
   Test Files  10 passed (10)     Tests  227 passed (227)
     ok: documentación (check:docs, 015 T008)
     ok: bloqueos de publicación y firma (.claude/settings.json, 015 FR-031)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Pendiente: 001 T034 sigue abierta por `make test-mutation`

## 2026-12-31 — Ratificación de las reglas del tercer Analyze
- Gerardo eligió «Sí, aprobar todas»: 8 NC nuevas ratificadas, ajustes aprobados y ADR-0032 aceptado. Detalle y recuento (225 NC, 106 pendientes) en `DECISIONS.md`.
- Solo cambian marcas de estado y registros: `make verify` no se corrió en local, lo corre CI.
- Controles corridos (código 0): `check-frozen.sh`, `check-speckit.sh` y `check-lessons.py`.

### 2026-12-31 · 001/T010 a T012 · Resultados, puertos base e identificadores
- Etapa: 1 (Linux x64), 001 Fase 2
- Agente: expert-core-ts (`agent/001-fase2`) · Revisó: code-reviewer (aprobado; 2 importantes de documentación y 4 menores, resueltos) · Rompió: test-breaker (2 rondas: 3 y 1 hallazgos)
- Documentó: doc-writer (Haiku): TSDoc, README de `lib/uuid` y nota de T045 · doc-writer-arquitectura (Sonnet): `supersede.md` y README de la raíz
- Equipo (FR-044): expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1. **Desvío**: orquestó Opus 5.6; no escribió código de producto ni pruebas. Rondas de devolución: 3
- Qué se hizo: `Result`; puertos `Clock`, `IdGenerator` y `Logger`; `SystemClock` y `UuidV7IdGenerator`; `lib/uuid` (RFC 9562, método 1); identificadores tipados; dobles de prueba en `tests/support/`; fast-check 5.0.1 para las pruebas de propiedades.
- Hallazgos de test-breaker, corregidos en el código: `LogFields` aceptaba en una variable una clave de más con un secreto, y después lo mismo con una unión de tipos; `parseIdentifier` aceptaba un objeto con `toString()`; ninguna prueba notaba la falta de aleatoriedad en el generador.
- Los commits `fix(001)` son parte del ciclo de estas tareas de SDD, no un ODD.
- Límite: los tipos no atajan un `as` ni una variable anotada como `LogFields`. Lo cubre el adaptador de 001 T045, que copia campo por campo.
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`, sin `SKIP_DOCS`, con la red del anfitrión y espejo de Terraform (L-001)
- Código de salida: 0
- Intentos del ciclo de autocorrección: 3 como máximo (firma de `Logger`)
- Reescritura: no
- Salida:
  ```
   Test Files  59 passed (59)
        Tests  1124 passed (1124)
   Test Files  10 passed (10)
        Tests  227 passed (227)
  == documentación (check:docs, 015 T008)
     ok: documentación (check:docs, 015 T008)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Pendiente: nada

### 2026-12-31 · 001/T059 · Permisos para operaciones que escriben
- Etapa: 1 (Linux x64), 001 Fase 2
- Agente: expert-core-ts (`agent/001-t059`) · Revisó: code-reviewer (aprobado en la segunda ronda, sin bloqueantes) · Rompió: test-breaker (2 rondas: 11 y 6 hallazgos)
- Documentó: doc-writer (Haiku) y doc-writer-arquitectura (Sonnet, ADR-0034)
- Equipo (FR-044): expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1. **Desvío**: orquestó Opus 5.6; no escribió código de producto ni pruebas. Rondas de devolución: 4
- Qué se hizo: `OperationAuthorizer` con `RuleListAuthorizer`, `Permit` tipado por acción, puerto `AuthorizationAuditLog` con doble hasta 002 T037, `lib/abort` y el control de `check:forbidden` sobre la marca y los permisos. Sin registro confirmado o sin reglas no hay permiso.
- Reescritura: sí, la del control. Buscaba quién llamaba al autorizador y se evadía en más de 3 categorías; ahora la garantía la da el compilador con `Permit` (L-017)
- Dentro de la tarea se cambió la firma de `Logger` (T011). Los commits `fix(001)` son parte del ciclo de SDD, no un ODD
- *Mutation score* de `application/policies`: 93,64 %
- Límites, que mira la revisión: `Pick` de un puerto marcado pierde la marca; un `as` genérico o un `declare` fuera de `application`; un adaptador que ignora el permiso
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`, sin `SKIP_DOCS`, con la red del anfitrión y espejo de Terraform (L-001). Incluye el ODD siguiente
- Código de salida: 0
- Salida:
  ```
   Test Files  76 passed (76)
        Tests  1337 passed (1337)
   Test Files  10 passed (10)
        Tests  227 passed (227)
     ok: documentación (check:docs, 015 T008)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Pendiente: 002 T037 reemplaza el doble del registro; 007 T013 define vigencia y alcance del permiso; 009 T012 aclara la parada de emergencia

### 2026-12-31 · ODD · Un proceso colgado en una prueba frenaba el CI
- Defecto: la corrida de CI de `c659522` se cortó a los 45 minutos. Terminaron todas las pruebas menos `tests/unit/tooling/wrappers.test.ts`
- Causa: `spawnSync` sin tope bloquea el hilo, y `testTimeout` no lo puede cortar. **Por qué se colgó ese proceso no se sabe**: 14 corridas seguidas con 2 núcleos pasaron y no hay causa comprobable
- Corrección: `tests/support/bounded-spawn.ts` corta a los 20 s, mata el grupo de procesos y falla con el comando y su salida. No reintenta
- Agente: expert-platform-ops (Opus 5.5) · Rompió: test-breaker (9 pruebas en rojo, corregidas en el código) · Revisó: code-reviewer (aprobado; una aserción vacía, corregida) · Documentó: doc-writer
- Verificación: la misma de la entrada anterior

### 2026-12-31 · 001/T014 · Layout base y aviso de errores inesperados
- Etapa: 1 (Linux x64), 001 Fase 2
- Agente: expert-frontend-angular (`agent/001-t014`) · Revisó: code-reviewer («cambios» sin bloqueantes; aplicados y confirmados) · Rompió: test-breaker (5 defectos, dos altos)
- Documentó: doc-writer (Haiku), aunque el commit de documentación lleve el trailer de quien lo integró
- Equipo (FR-044): expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1. **Desvío**: orquestó Opus 5.6; no escribió código de producto ni pruebas. Rondas de devolución: 3
- Qué se hizo: plantilla `dbm-app-shell`, molécula `dbm-problem-message`, `AppErrorHandler` y aviso de arranque fallido. El mensaje del error no llega a la pantalla ni a la consola.
- Una aserción cambió con autorización: la prueba describía un diseño que se dejó de lado (el diagnóstico se apagaba tras una falla; ahora reintenta)
- Navegador: capturas en claro y oscuro a 1024×700, 1280×800 y 512×350, sin desplazamiento horizontal, axe sin violaciones
- Comando: `bash scripts/dev/e2e-web.sh` en la imagen de E2E. Código de salida: 0 (`16 passed (11.3s)`)
- `make verify`: el de la entrada siguiente
- Reescritura: no
- Pendiente: 010 T011 completa el layout

### 2026-12-31 · 001/T024, T025 (a), T029 y T031 · Contrato del IPC y protocolo del motor
- Etapa: 1 (Linux x64), paso 4 del ROADMAP
- Agente: expert-core-ts (`agent/001-contratos`) · Revisó: code-reviewer (aprobado; 2 importantes y 6 menores, resueltos salvo uno de estilo de prueba) · Rompió: test-breaker (18 pruebas en rojo, 4 categorías)
- Documentó: doc-writer (Haiku) y doc-writer-arquitectura (Sonnet, asignación de tareas)
- Equipo (FR-044): expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1. **Desvío**: orquestó Opus 5.6. Rondas de devolución: 3
- Qué se hizo: `IPC_CONTRACT` con `app:getInfo`, `createIpcRouter` y `safeHandler` con errores de lista cerrada, y los mensajes del protocolo cuyo contenido ya está definido. zod 4.6.7 (MIT) pasa a dependencia directa.
- Reescritura: sí, de `safeHandler` y `router` (FR-034): fallaban en 4 categorías, y una repetía el mensaje del *handler* con una contraseña (L-019)
- Los commits locales se juntaron en uno: una prueba tenía un valor falso que gitleaks marcaba, y así no entró en la historia
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`, sin `SKIP_DOCS`, con la red del anfitrión y espejo de Terraform (L-001)
- Código de salida: 0
- Salida:
  ```
   Test Files  86 passed (86)
        Tests  1646 passed (1646)
  Branches     : 98.95% ( 189/191 )
  Lines        : 100% ( 338/338 )
   Test Files  24 passed (24)
        Tests  333 passed (333)
     ok: documentación (check:docs, 015 T008)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Pendiente: T025 (b); el simulador del IPC, en T020

### 2026-12-31 · 015/T033d y T036d, 011/T011, T012 y T032 (partes de Rust) · Controles antes del primer código Rust
- Etapa: 1 (Linux x64), paso 5 del ROADMAP
- Agente: expert-platform-ops (`agent/015-rust`) · Rompió: test-breaker (20 evasiones) · Revisó: code-reviewer («cambios»: 3 bloqueantes y 5 más; resueltos, salvo una licencia que decide Gerardo y que solo afecta a 012 T001)
- Equipo (FR-044): expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1, documentación doc-writer (Haiku), aunque los commits lleven el trailer de quien los integró. **Desvío**: orquestó Opus 5.6; no escribió código de producto ni pruebas. Rondas de devolución: 2
- Qué se hizo: `verify-rust.sh` (fmt, cargo deny, clippy, pruebas y documentación), `check-rust.py` con sus módulos, `scripts/rust/{workspace-lints,deny}.toml` y cargo-deny en la imagen `dev`. Como todavía no hay `Cargo.toml` en `gerardo`, `verify` los prueba con workspaces de ejemplo y sobre una copia del shell de 012 T001.
- Reescritura: sí (FR-034). La primera versión buscaba configuraciones prohibidas y se evadía de 20 formas; la nueva dice qué está permitido y mira el grafo real de `cargo metadata` (L-020). Dos pruebas de un alias inofensivo se invirtieron con autorización: ahora todo alias se rechaza
- Límite conocido: un `target.<triple>.runner` en la configuración de `CARGO_HOME` no se neutraliza
- Verificación: la de la entrada siguiente

### 2026-12-31 · 012/T002, 001/T015 (a) y 012/T003 (parte TypeScript) · Procesos core y engine
- Etapa: 1 (Linux x64), paso 5 del ROADMAP
- Agente: expert-core-ts (`agent/012-t002`) · Rompió: test-breaker (15 pruebas en rojo, 7 defectos, dos altos) · Revisó: code-reviewer (aprobado sin bloqueantes; menores resueltos)
- Equipo (FR-044): expertos y test-breaker Opus 5.5, code-reviewer Fable 5.1, documentación doc-writer (Haiku), aunque los commits lleven el trailer de quien los integró. **Desvío**: orquestó Opus 5.6; no escribió código de producto ni pruebas. Rondas de devolución: 3
- Qué se hizo: `lib/framing` (marca, largo y JSON, 16 MiB como máximo), el canal, la guarda de `stdout`, los dos puntos de entrada con sus *composition roots* y el latido cada 2 s. `core` atiende hasta 8 pedidos a la vez y rechaza el que sobra sin dejar de leer, así ve siempre el cierre
- Defecto encontrado y corregido en el ciclo: con pedidos trabados, `core` no terminaba al cerrarse `stdin` (FR-008)
- Queda para otras tareas: si `engine` se cuelga, `core` lo espera sin tope (012 T005); el `stderr` de `engine` se copia sin redacción (001 T045 y T046; canarios en 012 T006); el lado Rust del protocolo (012 T003)
- Reescritura: no. Hubo fallas en más de 3 categorías; `code-reviewer` juzgó que el diseño final es coherente y no pide rehacerlo
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`, sin `SKIP_DOCS`, sobre las dos ramas juntas, con la red del anfitrión y espejo de Terraform (L-001)
- Código de salida: 0
- Salida:
  ```
        Tests  2011 passed (2011)
        Tests  333 passed (333)
     ok: TypeScript/Angular (npm run verify) en .
     ok: documentación (check:docs, 015 T008)
     ok: gitleaks
     ok: licencias de cargo-deny iguales a allow-licenses de ci.yml (011 T032)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Pendiente: 001 T015 (b), con 004 T002

### 2026-12-31 · ODD · Una prueba de los controles de Rust fallaba solo en CI
- Defecto: el CI de `1dacac8` falló en `tests/unit/tooling/verify-rust.hardening.test.ts` (1 de 2011 pruebas); en el contenedor del agente pasaba
- Causa: la prueba usaba una ruta de CA que solo existe en ese contenedor, y cargo cambia `SSL_CERT_FILE` cuando el archivo no existe
- Corrección: la prueba crea su propia CA. El código de producto no cambió
- Agente: expert-platform-ops (Opus 5.5) · orquestó Opus 5.6 (**Desvío**) · Intentos: 1 · Reescritura: no
- Comando: `npx vitest run` de `tests/unit/{tooling,main,engine-host}` con 2 núcleos y sin las variables del contenedor del agente. Código de salida: 0 (`Tests 1570 passed (1570)`)
- `bash scripts/dev/verify.sh` con `SKIP_DOCS=1`: código 0. No cambió ninguna función, así que vale el `check:docs` de la entrada anterior

### 2026-12-31 · ODD · `kill()` sobre un `engine` que no arrancó mataba a su propio grupo de procesos
- Defecto: `LaunchedChild.kill()` promete no hacer nada si el hijo no arrancó (012 FR-008). Si se la llamaba antes de que Node informara el error, `core` podía matarse a sí mismo y a todo su grupo. Se vio porque cortó tres corridas de `verify` («Killed»), sin decir qué prueba era
- Causa: con ENOENT, Node conserva el manejador del proceso hasta el evento `error`, y `child.kill()` manda la señal al pid 0, que es el grupo de quien llama. Se ubicó con la traza de señales del kernel
- Corrección: `ChildProcessLauncher.ts` no envía señales si `child.pid` es `undefined`
- Prueba: `ChildProcessLauncher.kill-unstarted.test.ts` hace 200 intentos en un proceso aparte. Sin el arreglo falla (`"signal": "SIGKILL"`, `Tests 1 failed (1)`); 30 de 30 corridas murieron entre el intento 1 y el 9. Con el arreglo pasa (`Tests 1 passed (1)`)
- Agentes: expert-core-ts (Opus 5.5) · code-reviewer (Fable 5.1): aprobado · orquestó Opus 5.6 (**Desvío**) · Intentos: 1 · Reescritura: no
- Verificación completa: en la entrada de 012 T005, abajo

### 2026-12-31 · ODD · `scripts/dev/e2e-web.sh` podía dejar el servidor vivo al parar
- Causa: `SIGKILL` es asíncrono y el script solo esperaba a `npm`, no al resto del grupo
- Corrección: espera a que el grupo desaparezca (`wait_group_gone`)
- Prueba: no se sumó una nueva; la que ya existía (`e2e-web.sh`, arranque y parada) es la que fallaba de forma intermitente. Con la máquina cargada: 18 fallas de 60 antes, 0 de 20 después
- Agentes: Opus 5.5 · code-reviewer (Fable 5.1): aprobado con 012 T005 · orquestó Opus 5.6 (**Desvío**) · Reescritura: no

### 2026-12-31 · ODD · Una prueba de `ChildProcessLauncher` fallaba a veces
- Causa: la prueba empezaba a escuchar el cierre de `stdin` después de esperar el fin del proceso, y a veces el evento ya había pasado. El producto no tenía el defecto
- Corrección: escucha antes de esperar; comprueba lo mismo. Con la máquina cargada: 4 fallas de 40 antes, 0 de 60 después
- Agentes: Opus 5.5 · code-reviewer (Fable 5.1): aprobado con 012 T005 · orquestó Opus 5.6 (**Desvío**) · Reescritura: no

### 2026-12-31 · 012 T005, parte TypeScript · `engine` no sobrevive a `core`
- Qué quedó: `engine` corre un hilo vigía que compara cada 250 ms su proceso padre con el PID de `core` (`--parent-pid`) y se mata si cambió, aunque su bucle esté bloqueado (L-004, ADR-0008). `core` espera a `engine` 500 ms al cerrar y después lo mata; todo entra en los 2 s de FR-008. Sin vigía, `engine` sale con código 1
- Medido en Linux x64: desde que muere `core` hasta que muere `engine`, p95 de 210 ms sin carga y 220 ms con carga
- Agentes: expert-core-ts y test-breaker (Opus 5.5; 2 hallazgos leves, corregidos) · code-reviewer (Fable 5.1): aprobado · la documentación la escribió doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`. Código de salida: 0

  ```
   Test Files  137 passed (137)
        Tests  2134 passed (2134)
   Test Files  24 passed (24)
        Tests  333 passed (333)
  All files          |   99.12 |    98.27 |   98.61 |   99.25 |
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Pendiente: la parte Rust (reinicio de `core`, registro de PID y limpieza de huérfanos), escrita en una rama local que espera la licencia. Windows y ARM64, sin medir

### 2026-12-31 · 015 T034 · Verificación formal con `tla-ts` y `make test-tla`
- Qué quedó: `tla-ts` 0.0.22 fijado, la carpeta `src/backend/tla-tsTest/` con cuatro fixtures y `make test-tla` dentro de `make verify`. Todavía no hay modelos reales, y el comando lo avisa: el primero es 012 T018a
- NC-015.11 (pendiente de ratificación): con las banderas que pedía FR-043, `tla-ts` no buscaba bloqueos y tomaba una excepción como un paso que no ocurre. Se suman `-checkDeadlock` y `-strictThrows`
- `test-breaker` encontró 5 defectos, corregidos: un invariante con parámetros, uno asíncrono, un modelo sin exportaciones y uno con 0 estados pasaban en verde sin comprobar nada; y un corte a mitad de corrida dejaba procesos vivos. Ahora el corredor exige evidencia de que cada modelo se comprobó
- (h) Exportar a TLA+: la API entrega el modelo sin su módulo `ESRuntime`, y TLC 1.7.4 lo rechaza (código 150). Respaldo: reescribir el modelo a mano; probado con una exclusión mutua, que da 12 en TLC y en `tla-ts`
- Agentes: expert-platform-ops y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1): aprobado · documentación: doc-writer-arquitectura (Sonnet), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh` en la imagen `dev`. Código de salida: 0

  ```
   Test Files  144 passed (144)
        Tests  2265 passed (2265)
   Test Files  24 passed (24)
        Tests  333 passed (333)
  test-tla: 4 modelo(s), presupuesto de 60 s por modelo, tla-ts 0.0.22
     ok: fixture src/backend/tla-tsTest/fixtures/invariant-violated.tla.ts: código 12 (invariante violado), esperado 12, 7424 ms
     ok: fixture src/backend/tla-tsTest/fixtures/unexpected-throw.tla.ts: código 14 (assert violado o excepción en una acción), esperado 14, 7290 ms
     ok: fixture src/backend/tla-tsTest/fixtures/deadlock.tla.ts: código 11 (deadlock), esperado 11, 7411 ms
     ok: fixture src/backend/tla-tsTest/fixtures/invariant-holds.tla.ts: código 0 (sin contraejemplo en el dominio acotado), esperado 0, 7225 ms
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```
- Menores que dejó la revisión, sin corregir: los modelos largos de prueba se podrían juntar (suman unos 2 minutos con 2 núcleos)

### 2026-12-31 · ODD · Las pruebas de `test-tla` dejaban sin CPU al resto en CI
- Defecto: el CI de `f13592f` falló en `check-forbidden.operation-authorization.adversarial.test.ts` con `HookTimeoutError: Hook timed out in 10000ms` (2244 pruebas pasaron). En local pasaba
- Causa: tres archivos nuevos lanzaban unas 50 corridas reales de `tla-ts` (258 s en CI, unos 6,5 s de CPU cada una), y el tope de los ganchos seguía en 10 s aunque el de las pruebas es de 30 s
- Corrección: esas pruebas usan un `tla-ts` falso con salidas reales copiadas; con el verdadero quedan 11 corridas en `test-tla.real.test.ts`. `hookTimeout` pasa a 30 s. Ninguna comprobación se perdió
- Con 2 núcleos y cobertura: 13,9 s más 36,9 s; la prueba que fallaba tarda 4,2 s. `taskset -c 0,1 npm run test:coverage`, código 0
- Agentes: expert-platform-ops (Opus 5.5) · code-reviewer (Fable 5.1): sin bloqueantes; queda sumar un caso real del tope de tiempo · orquestó Opus 5.6 (**Desvío**) · Intentos: 1 · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  145 passed (145)
        Tests  2274 passed (2274)
     Duration  110.82s
   Test Files  24 passed (24)
        Tests  333 passed (333)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2026-12-31 · 015 T032 · Controles de Atomic Design en la UI
- Qué quedó: `shared-ui/` solo importa `shared-ui/` y cada nivel compone los de abajo (`depcruise`); todo componente escribe `OnPush` (ESLint); cada componente, directiva y pipe de `shared-ui/` tiene una prueba en su carpeta que lo renderiza (`check:forbidden`)
- NC-015.12 (pendiente de ratificación): `OnPush` se exige con una regla propia, porque la de angular-eslint 22.9.0 deja pasar que falte
- `test-breaker`: 7 casos, corregidos. `code-reviewer` pidió cambios: una prueba vieja en rojo, que el experto no había corrido, y código de más. Aplicados
- De paso, `test-tla.real.test.ts` comprueba con `tla-ts` verdadero el corte al vencer el tope
- Agentes: expert-platform-ops y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1): aprobado en la segunda pasada · documentación: doc-writer-arquitectura (Sonnet) y doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  149 passed (149)
        Tests  2401 passed (2401)
     Duration  121.26s
   Test Files  24 passed (24)
        Tests  333 passed (333)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2026-12-31 · 010 T003, T005 y T016 · Estados de la UI y galería de componentes
- Qué quedó: `dbm-skeleton`, `dbm-empty-state`, `dbm-loading-state`, `dbm-error-state` y `dbmFocusFallback` en `shared-ui/`; contraste del foco y del skeleton en claro y oscuro; controles de estilos sueltos en CSS y en plantillas; galería (`make dev-gallery`) que recorre un E2E con axe-core
- `test-breaker`: 4 defectos y 3 falsos positivos. El más grave: `dbm-button` ignoraba los clics con `detail > 1` y perdía clics legítimos (Chromium los cuenta por tiempo y lugar). Se quitó el filtro, que ninguna spec pide. Los demás, corregidos
- `code-reviewer`: cambios en T003/T005 y en T016, sin bloqueantes; aplicados y confirmados. `test-breaker` no pasó por la galería ni por el control de plantillas (son herramientas de prueba): los miró `code-reviewer`
- Sin explicar: axe-core marcó una vez `color-contrast` en claro y no se repitió en unas 3400 pasadas. Los E2E lo vuelven a mirar en cada corrida
- Límite: ningún trabajo del CI corre todavía los E2E web (015 T011). Se corren en local con `make test-e2e-web`
- Agentes: expert-frontend-angular y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comandos: `bash scripts/dev/verify.sh`, código 0; `scripts/dev/e2e-web.sh`, código 0

  ```
   Test Files  153 passed (153)
        Tests  2491 passed (2491)
     Duration  127.07s
   Test Files  34 passed (34)
        Tests  438 passed (438)
  Running 20 tests using 2 workers
    20 passed (27.6s)
  ```

### 2026-12-31 · ODD · `knip` en rojo en el CI tras 010 T016
- Causa: `NG_BUILD_TIMEOUT_MS` se exportaba sin uso (f0dc4ef). Entró después del `verify` completo y no se volvió a correr entero (L-023). El control que reproduce el fallo es `knip`
- Arreglo: sin `export` (177e866, expert-frontend-angular, Opus 5.5). Orquestó Opus 5.6 (**Desvío**)
- Comando: `npm run verify`. Código de salida: 0. `2491 passed (2491)` y `438 passed (438)`

### 2026-12-31 · 010 T017 (a), T018 (parte de la Etapa 1) y T019 · Atajos de teclado y pestañas numeradas
- Qué quedó: catálogo único y servicio en `src/frontend/app/keyboard/`; `dbm-tabs` en `shared-ui/organisms/tabs/`, con su puente para `Ctrl+1`…`Ctrl+9` y `Ctrl+Tab`; los dos en la galería y su E2E
- Falta para la Etapa 6: pantalla «Ayuda → Atajos», `Shift+F1`, tooltips y E2E de T017 (b). T017 y T018 siguen sin tildar
- `test-breaker`: 5 defectos, corregidos. El más grave: con un modal abierto no andaba ningún atajo del propio diálogo
- `code-reviewer` pidió cambios: el detector buscaba `aria-modal="true"` y los diálogos de Angular no lo ponen, así que los atajos de la página seguían activos detrás. Corregido y probado con `Dialog` y `MatDialog` reales. Aprobado en la segunda pasada
- El commit 2f60f83 dice `fix(010)`, pero es el ciclo de corrección de esta tarea, no un ODD
- Agentes: expert-frontend-angular y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comandos: `bash scripts/dev/verify.sh`, código 0 (la primera corrida falló en `check:docs` por la sintaxis de un comentario); `scripts/dev/e2e-web.sh`, código 0

  ```
   Test Files  153 passed (153)
        Tests  2491 passed (2491)
     Duration  124.15s
   Test Files  43 passed (43)
        Tests  563 passed (563)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  23 passed (26.1s)
  ```

### 2026-12-31 · 010 T001 · Íconos, gráficos y regla de textos
- Qué quedó: regla `dbm/no-literal-text` (NC-001.6); `dbm-icon` con Material Symbols servida por la app; ECharts con carga diferida detrás de `dbmChart`, con colores de los tokens y probado bajo la CSP del WebView
- Dependencias nuevas: `@material-symbols/font-400` 0.51.0 (Apache-2.0), `echarts` (Apache-2.0; trae `zrender`, BSD-3-Clause) y `ngx-echarts` 22.0.0 (MIT). Todas en la lista permitida. NC-010.1 decía que `ngx-echarts` era Apache-2.0: corregido
- `test-breaker`: 13 pruebas en rojo (11 de la regla, 2 de gráficos), corregidas. De paso, la carrera de «AltGr+2» en `gallery-tabs.spec.ts` (5 de 60) quedó en 0 de 60
- `code-reviewer`: cambios. Encontró que cambiar el tema mientras ECharts carga lo iniciaba dos veces: reproducido y corregido. Aprobado en la segunda pasada
- Agentes: expert-frontend-angular y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- E2E: `scripts/dev/e2e-web.sh`, código 0, `29 passed (27.3s)`

### 2026-12-31 · 015 T026 y T029 (parte de hoy) · Privacidad del usuario y singletons globales
- Qué quedó: `check:forbidden` rechaza un email en `User-Agent`, cabecera o URL, y los singletons globales en TypeScript y Rust. En el árbol no había ninguno
- Falta: la prueba de cabeceras del updater (012 T021), y Go y Java con su primer manifiesto. Las casillas siguen sin tildar
- `test-breaker`: 15 pruebas en rojo, corregidas. La más grave: costo cuadrático, una línea de 1 MB no terminaba en 20 s; ahora tarda 1,5 ms
- `code-reviewer`: aprobado; se acotó la excepción de `composition-root.ts` a sus dos carpetas
- Agentes: expert-platform-ops y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), con la misma salvedad · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando, sobre las dos piezas juntas: `bash scripts/dev/verify.sh`. Código de salida: 0 (la corrida anterior falló en `check:docs`: una función sin documentar)

  ```
   Test Files  161 passed (161)
        Tests  2756 passed (2756)
     Duration  126.67s
   Test Files  50 passed (50)
        Tests  600 passed (600)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 001 T045, T046 (parte de `core` y `engine`), T054 y T060 · Registro de eventos, vectores dorados y nombres de archivo
- Qué quedó: logs con pino en `src/backend/infrastructure/logging/` (un archivo por proceso y por Run, rotación por 10 MiB y por día UTC, permisos solo del dueño), `lib/redaction`, canal `log:write` con límite de tasa, `lib/file-name`, y `tests/golden/` con esquema, lector y manifiesto de huellas que obliga a subir la versión de un vector cambiado
- Falta: los errores de la UI por `log:write` y su simulador (con T020), el `stderr` de `engine` con redacción (012 T006), la retención (006) y la corrida de T060 en Windows. T046 y T060 siguen sin tildar
- Dependencia nueva: `pino` 10.4.0 (MIT; sus transitivas, MIT e ISC). Todas en la lista permitida
- `test-breaker`: 10 defectos, corregidos. Los más serios: dos escrituras a la vez sobre el archivo del mismo Run con la memoria creciendo si el disco se cuelga (se rehízo el ciclo de vida de `LogFiles`), y `sanitizeFileName` tardaba 5 s con 160.000 marcas combinantes
- `code-reviewer`: aprobado con cambios; se aplicaron los siete (entre ellos, `LogFiles.run` valida el `runId` y el oráculo de JSON Schema rechaza palabras que no conoce)
- Agentes: expert-core-ts y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  186 passed (186)
        Tests  3091 passed (3091)
     Duration  127.11s (tests 94%, import 5%, worker 1%, transform 1%)
   Test Files  50 passed (50)
        Tests  600 passed (600)
     Duration  4.17s (environment 72%, tests 18%, import 5%, transform 3%, setup 2%)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 001 T042 · Base de datos propia de la app (App DB)
- Qué quedó: `openAppDb` inspecciona en solo lectura, copia a `.bak-<versión>` y migra, una transacción por migración; puertos `SettingsRepository` y `DraftRepository`; otras features suman sus migraciones como una lista ordenada
- Dependencia nueva: `better-sqlite3` 13.2.0 (MIT, la del spike S2; trae `node-addon-api`, MIT). No hizo falta permitir scripts de instalación
- `test-breaker`, primera ronda: aguantó un SIGKILL antes de cada llamada al sistema de archivos y el disco lleno, pero encontró 8 defectos de varias categorías. Por «Rigor, no parches» se rehicieron dos partes: aplicar migraciones y los repositorios
- `test-breaker`, segunda ronda: 8 hallazgos puntuales más, corregidos en el lugar (causa clara y local). Una prueba pedía que un listado viera un borrador creado a mitad del recorrido: se ajustó al contrato del puerto, que promete no repetir ni perder los que existían al empezar
- `code-reviewer`: aprobado con cambios, aplicados. El principal fue simplificar: la lista de sentencias permitidas en una migración pasó de 265 a 47 líneas. Con ese cambio de contrato (ningún PRAGMA dentro de una migración), las pruebas que consultaban un PRAGMA pasaron a esperar el rechazo
- Pendiente de ratificar: NC-001.17
- Agentes: expert-core-ts y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: sí, una (migraciones y repositorios)
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  210 passed (210)
        Tests  3422 passed (3422)
     Duration  128.87s
   Test Files  50 passed (50)
        Tests  600 passed (600)
     Duration  4.15s (environment 72%, tests 18%, import 5%, transform 3%, setup 2%)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 001 T041 y T043 · Arranque y cierre ordenados de `core`
- Qué quedó: pasos en orden fijo con su deshacer (logs, bloqueo de la carpeta de datos, App DB, base tomada, barrido de temporales, bóveda de mentira, IPC, `engine`); `StartupFailed {code, condition?}` hacia el shell; SIGTERM hace el mismo cierre que `Shutdown`
- Falta, y de quién es: diálogo y lado Rust de `StartupFailed` (012 T004), TraceStore (002), Runs no terminales y actualizaciones (001 T044), bóveda real (003 T012). `BEGIN IMMEDIATE` y el cierre por señal se midieron solo en Linux
- `test-breaker`: 4 defectos, corregidos. El más grave: con `dbmigrator.lock` borrado, un segundo `core` abría y migraba la misma base. Ahora también se toma la App DB en exclusiva
- Bloqueo de instancia: la revisión propuso sacar el archivo y el orquestador aceptó. Medido con procesos reales, a veces perdían los dos y hacían falta reintentos al azar: se deshizo. Al volver apareció que `BEGIN EXCLUSIVE` sobre el archivo tenía la misma carrera (213 de 300 pares); con `BEGIN IMMEDIATE`, 300 de 300 con un solo ganador (L-025)
- Modelo `tla-ts` (FR-043): no se hizo. `RESERVED` es un solo byte excluyente de SQLite y `instanceLock.native.test.ts` recorre en forma determinista el único intercalado posible
- Pruebas que cambiaron de expectativa: tres esperaban que SIGTERM matara a `core` (ahora sale con 0; la muerte abrupta quedó cubierta con SIGKILL), y dos del archivo de bloqueo suelto pasaron a proteger la base
- `code-reviewer`: aprobado con cambios y aprobado en la segunda pasada
- Agentes: expert-core-ts y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  227 passed (227)
        Tests  3614 passed (3614)
     Duration  136.28s
   Test Files  50 passed (50)
        Tests  600 passed (600)
     Duration  4.03s (environment 71%, tests 18%, import 5%, transform 3%, setup 2%)
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 001 T034 y 015 T010 (parte TypeScript), T025 · Mutación por capa y control de reescrituras
- Qué quedó: `make test-mutation` corre Stryker y exige por capa el mínimo y la base de `scripts/mutation-baseline.json`, que solo sube; Go, Java y Rust fallan nombrando su tarea. `scripts/dev/check-progress.py`, dentro de `make verify`, exige el campo «Reescritura» desde hoy y una sola por tarea. `make docs` corre `check:docs`
- Falta: **ninguna corrida completa de mutación todavía**, solo la de `lib/uuid` (50 de 51 mutantes, 98,04 %). La base está vacía, así que la regla de «no bajar» no frena nada hasta hacerla; tampoco se sabe qué capas llegan a su mínimo. 015 T010 sigue abierta por Go, Java, Rust y el *fuzzing*
- `test-breaker`: 28 de 42 pruebas nuevas fallaron por defectos reales, corregidos. El más grave: la corrida de un solo archivo aprobaba la capa entera y subía su base para siempre
- `code-reviewer`: «corregir», sin bloqueantes; aplicado. Se sacó `--partial`, que ninguna spec pedía. Su otra observación era la autoría de la documentación: la escribieron los agentes de la línea siguiente
- Agentes: expert-platform-ops y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer-arquitectura (Sonnet) y doc-writer (Haiku), aunque los commits que la integran llevan otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  233 passed (233)
        Tests  3685 passed (3685)
     Duration  141.67s (tests 93%, import 5%, worker 1%, transform 1%)
   Test Files  50 passed (50)
        Tests  600 passed (600)
     Duration  4.22s (environment 71%, tests 19%, import 5%, transform 3%, setup 2%)
  check-progress: 58 entrada(s) en documentation/PROGRESS.md, campo «Reescritura» y una sola por tarea
  verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 015 T020, T024 y T030 · Guías, README y prueba de la delegación
- Qué quedó: `onboarding.md`, `docker.md`, `glosario.md` y `mapa-de-trazabilidad.md` nuevos; `arquitectura.md` y `pruebas.md` completos para lo que existe hoy; README por capa del backend; `README.md` de la raíz con la estructura de FR-039. Enlaces relativos comprobados: ninguno roto
- T024, prueba de `verify-runner` (2027-01-01): en un árbol descartable se cambió `<=` por `<` en `src/backend/lib/file-name/index.ts:171`. Devolvió código 1, `tests/unit/lib/file-name/file-name.test.ts:107` y el extracto real de abajo, y no editó nada (el diff tenía la misma huella antes y después). Su causa probable fue genérica: el resumen sirve para ubicar la falla, y la causa la confirma quien corrige

  ```
  expected 'conout$.x' to be '_conout$.x'
  Tests  1 failed | 195 passed
  ```
- Agentes: documentación: doc-writer-arquitectura (Sonnet) y doc-writer (Haiku), aunque los commits que la integran llevan otra firma · verify-runner (Haiku) · code-reviewer (Fable 5.1) · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0, la misma corrida de la entrada anterior

### 2027-01-01 · 001 T016, T017, T019 y T022 · Cierre de las pruebas de capas y del latido de `engine`
- Comprobado, sin código nuevo: `depcruise.test.ts` y `depcruise-edges.ts` cubren AC-F0-1 (T016) y los imports de drivers fuera de `plugins`; `check-forbidden*.test.ts` cubre los nombres de motor (T017); `engine-host/main.ts` y `heartbeat.ts`, con latido cada 2 s, existen desde 012 T002 (T019). Todas pasaron en la corrida de abajo (T022)
- Agentes: orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0, la misma corrida de la primera entrada de este grupo

### 2027-01-01 · 001 T034 · Corrección (ODD) y mutación por capa, con la primera base medida
- Fallo: la primera corrida completa de mutación se cortaba al arrancar. Causa: Stryker 10.2.0 convierte `\v` en `\V`, que con la bandera `u` es un error de sintaxis, y el archivo instrumentado entero no compilaba. Arreglo: `\cK`, el mismo carácter. Una prueba nueva instrumenta y compila todos los archivos mutables en unos 2 s
- `@stryker-mutator/instrumenter` 10.2.0 (Apache-2.0) pasó de transitiva a declarada: no entra código nuevo, así que no se tomó como el corte a SDD por «suma una dependencia»
- Mutación por capa: la corrida completa estima casi 3 h en 4 núcleos, porque 447 de 3573 mutantes son estáticos y cada uno corre toda la suite. Ahora se puede correr una capa (`make test-mutation LANG_TARGET=ts LAYER=lib`) y la corrida nocturna las reparte, con tope de 300 min sin medir en GitHub
- Se descartó sacar las pruebas que lanzan procesos, aunque no matan mutantes (el hijo no recibe el mutante activo): chocaba con la guarda que cuida que ninguna prueba que importa producto quede afuera
- `test-breaker`, dos rondas: 5 defectos y 2 más, corregidos. El más grave: con `DBM_MUTATION_LAYER` olvidada en el entorno, una corrida completa medía una sola capa y salía en verde. Decisión del orquestador: un archivo mutable que no está en ninguna capa hace fallar toda corrida, y cuatro pruebas pasaron a comprobar ese contrato. Se borró una prueba que pedía ignorar `MAKEFLAGS`, que es el canal documentado de make
- `code-reviewer`: aprobado las dos veces; se aplicaron los ajustes menores, salvo los dos que marcó como opcionales
- Base medida, todas sobre su mínimo. `lib` se midió dos veces: la primera, con la máquina cargada, dio 95,24 %; vale la segunda
- Agentes: expert-platform-ops y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque los commits que la integran llevan otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comandos: `bash scripts/dev/test-mutation.sh ts <capa>`, código 0 en las siete; `bash scripts/dev/verify.sh`, código 0

  ```
  ok: application 94.81 % (mínimo 80 %)
  ok: domain 100.00 % (mínimo 85 %)
  ok: engine-host 85.98 % (mínimo 70 %)
  ok: infrastructure 83.56 % (mínimo 70 %)
  ok: lib 94.87 % (mínimo 80 %)
  ok: main 84.36 % (mínimo 70 %)
  ok: shared 97.96 % (mínimo 80 %)
   Test Files  237 passed (237)
   Tests  3796 passed (3796)
   Duration  145.01s (tests 94%, import 5%, worker 1%, transform 1%)
   Test Files  50 passed (50)
   Tests  600 passed (600)
   Duration  3.85s (environment 69%, tests 20%, import 5%, transform 4%, setup 2%)
   verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 015 T027 (parte TypeScript) y T017, 001 T032 · Escáneres en `make verify` y mapa de controles de seguridad
- Qué quedó: OSV-Scanner 2.8.1 (fijado por hash) revisa `package-lock.json` con su base sin conexión, y gitleaks, ahora obligatorio, mira la historia y el árbol de trabajo. Cualquier vulnerabilidad sin excepción falla, y una excepción pide `id`, vencimiento y motivo. Sin red, falla
- Hallazgos reales al prenderlo: 5 avisos de gravedad media, solo en herramientas de desarrollo. Corregidos sin excepciones: `minimatch` 11.0.33 y `@isaacs/nonrecursive-glob-match` 1.1.15, con un `overrides` para Stryker, que pide una versión sin arreglo. Comprobado con Stryker antes y después: los mismos 86 archivos mutables y los mismos 42 mutantes de `domain`
- `SECURITY.md`: 55 controles con su prueba; 12 cubiertos, 15 parciales, 27 pendientes y 1 que no aplica. Los números de ASVS 5.0 hay que cotejarlos con el texto oficial. Dos requisitos sin tarea tienen ahora la suya: 003 T026 y 015 T037
- `test-breaker`: 14 casos en rojo por 6 defectos, corregidos. El más grave: con las variables `GIT_*` que exporta un `rebase -x`, el escáner de secretos hacía un commit en el repositorio real
- `code-reviewer`: aprobado las dos veces, con ajustes menores aplicados
- Falta: los escáneres de Go, Rust y Java, con su primer manifiesto (T027 sigue abierta). `security.yml` usa otra versión de OSV-Scanner y no comprueba los campos de las excepciones. La imagen `dev` cambió: hay que reconstruirla
- Agentes: expert-platform-ops y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer-arquitectura (Sonnet) y doc-writer (Haiku), aunque los commits que la integran llevan otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  237 passed (237)
   Tests  3796 passed (3796)
   Test Files  50 passed (50)
   Tests  600 passed (600)
   ok: secretos con gitleaks: historia y árbol de trabajo (015 T027)
   ok: prueba de la búsqueda de secretos (secreto falso sembrado)
   ok: prueba adversarial de la búsqueda de secretos (excepciones, atributos, GIT_*)
   No issues found
   ok: vulnerabilidades conocidas en ./package-lock.json (OSV-Scanner, 015 T027)
   ok: prueba de OSV-Scanner (dependencia vulnerable sembrada, base de ejemplo)
   ok: prueba adversarial de OSV-Scanner (excepciones, bases y locks dañados)
   verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 015 T037 y parte de T018 · Análisis de los permisos de AWS en `make verify` y SBOM en CI
- Qué quedó: `scripts/iamcheck/` (Go) lee `infra/aws/*.tf` sin credenciales y exige que el rol de publicación no pueda borrar, que solo lo asuma el *environment* `production`, que el bucket niegue pisar `releases/*` y que la clave de cifrado dé a otros solo el uso. La política actual pasa sin cambios
- T018: el CI genera el SBOM CycloneDX del repositorio y lo guarda 30 días; `security.yml` usa el mismo OSV-Scanner 2.8.1 que `verify`. Sigue abierta por el SAST (fila «Abierto» de `DECISIONS.md`)
- `test-breaker`, primera ronda: 12 políticas inseguras que pasaban y 2 legítimas rechazadas. Segunda ronda, sobre la versión rehecha: un ARN seguido de una variable, costo exponencial con `local` encadenados y `depends_on` rechazado. Son 3 correcciones, el límite de FR-034: se aceptaron como puntuales porque cada una tenía causa clara y arreglo local, y `code-reviewer` coincidió
- `code-reviewer`: pidió cambios una vez (acciones de la clave KMS y un aviso de lint que puso en rojo el primer `verify`) y después aprobó
- Pruebas que cambiaron de expectativa o de entrada: un directorio sin rol o sin bucket ahora falla, y dos casos del principal de la clave usan `kms:Decrypt` en lugar de `kms:*`, que pasó a ser una falla sembrada
- Falta: qué repositorio nombra `github_repository` y la cuenta real los comprueba una persona
- Agentes: expert-platform-ops y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque los commits que la integran llevan otra firma; el GoDoc inicial lo escribió el experto y doc-writer lo repasó · orquestó Opus 5.6 (**Desvío**) · Reescritura: sí, la primera versión tenía lista de lo permitido solo para las acciones y se evadía por atributos, referencias y recursos (L-020)
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  237 passed (237)
   Tests  3796 passed (3796)
   Test Files  50 passed (50)
   Tests  600 passed (600)
   ok: documentación (check:docs, 015 T008)
   ok  	dbmigrator/scripts/iamcheck	0.175s
   ok: Go (vet, golangci-lint, test) en ./scripts/iamcheck
   iamcheck: políticas IAM de infra/aws dentro de lo permitido
   ok: políticas IAM de infra/aws (scripts/iamcheck, 015 T037)
   No issues found
   ok: vulnerabilidades conocidas en ./package-lock.json ./scripts/iamcheck/go.mod (OSV-Scanner, 015 T027)
   verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 001 T021 · Empaquetado de `core`, `engine` y sus hilos con esbuild
- Qué quedó: `npm run build:sidecars` genera `core.js`, `engine.js`, un archivo por cada `*.worker.ts` y un `package.json` en `dist/backend/`. La salida es igual byte a byte en cualquier carpeta. `better-sqlite3` queda afuera y se carga al usarse, así `stdout` se toma antes que los demás módulos. `angular.json` ya compilaba la UI y no cambió
- Probado con los procesos reales ya empaquetados: `core` contesta `app:getInfo`, abre la App DB, aplica sus migraciones y lanza `engine`; los dos cierran bien
- Defecto encontrado en `engine`: con el vigía caído y stdin abierto no salía nunca. Ahora cierra stdin al terminar
- Al leer el primer script se vio que borraba entera la carpeta de salida que le dieran. Ahora solo reemplaza una inexistente, vacía o propia, y sin borrado recursivo
- `test-breaker`: 3 fallas del script, corregidas (disco lleno a mitad de la escritura, nombres de hilo que después no se reconocían y un error de esbuild sin motivo). Ninguna en los procesos empaquetados
- `code-reviewer`: aprobado. Quedan dos ajustes menores para la próxima vez que se toque el script: `recoverOutDir` dentro de un `catch` de `out-dir.ts` puede lanzar, y el TSDoc de `nodeTarget` no dice que lanza sin `package.json`
- Falta: incluir `dist/backend/` en la app y en el manifiesto de hashes (012 T004 y T006). Medido solo en Linux x64
- Agentes: expert-core-ts y test-breaker (Opus 5.5) · code-reviewer (Fable 5.1) · documentación: doc-writer (Haiku), aunque el commit que la integra lleva otra firma · orquestó Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `bash scripts/dev/verify.sh`. Código de salida: 0

  ```
   Test Files  243 passed (243)
   Tests  3873 passed (3873)
   Test Files  50 passed (50)
   Tests  600 passed (600)
   ok: documentación (check:docs, 015 T008)
   No issues found
   verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)
  ```

### 2027-01-01 · 012 T012 y T013, 011 T004 y T013, 014 T001 · Cierre de tareas de documentación
- Qué quedó: toda mención de Electron en las specs 001 a 003 está marcada como reemplazada y figura en `supersede.md`; el *quickstart* de 001 avisa qué comandos todavía no funcionan; la lista de revisión pregunta si una función se puede usar solo con su documentación; `DECISIONS.md` registra NC-011.1 a NC-011.7, NC-014.1 a NC-014.5 y ADR-0003; «Entorno» de `CLAUDE.md` ya describía Tauri y Node, y se corrigió un enlace
- `code-reviewer`: comprobó cada criterio y aprobó
- Agentes: doc-writer-arquitectura (Sonnet) · code-reviewer (Fable 5.1) · registros y orquestación: Opus 5.6 (**Desvío**) · Reescritura: no
- Comando: `grep -rilE "electron|preload|safeStorage|printToPDF"` sobre `spec`, `plan`, `tasks` y `quickstart` de 001 a 003. Código de salida: 0; 6 archivos, todas las menciones marcadas
