# Tareas: Calidad, pruebas, Docker, OWASP y documentación

**Entrada**: `spec.md`, `plan.md` · Se ejecuta **junto con las Fases 1–2 de la feature 001** (Preparación y Fundacional, T001–T015) y se aplica a todas las demás.

## Fase 1: Docker primero (Art. XV)
- [ ] T001 `docker/dev/Dockerfile` y `.devcontainer/` con Node 24.21.0, Rust, Go, Java 25 y herramientas fijadas por versión y *hash* (FR-014).
- [ ] T002 `docker/compose.yaml` con perfiles `dev`, `test-unit`, `test-integration`, `test-hardened`, `test-e2e`, `docs` y `build-linux` y `Makefile` con `verify`, `test-unit`, `test-integration`, `test-hardened`, `test-e2e`, `test-mutation`, `test-aws`, `aws-emulator-up`, `dev-web`, `bench`, `db-up`, `docs`, `build-linux`, `dev`, `build-windows` y `test-legacy-sqlserver` (FR-015, FR-036; coincide con el `Makefile` de `plan.md`). Salida verificable: cada target corre en el contenedor `dev` y `make help` los lista a todos.
- [ ] T003 Correr la app Linux en Docker con noVNC para desarrollo (FR-016).
- [ ] T004 Compilación cruzada del instalador NSIS con `cargo-xwin` en Docker, marcada experimental (FR-015).
- [ ] T005 `documentation/docker-excepciones.md` con cada componente que no corre en Docker y su alternativa (FR-017).
- [ ] T021 AWS Emulator (FR-026 a FR-028): `docker/aws-emulator/Dockerfile` con el RPM LTS fijado por versión y *hash* (x86_64 y aarch64); servicio `aws-emulator` en `compose.yaml` para `test-integration` y `test-hardened`; `make aws-emulator-up` y `make test-aws` (corre `publish-aws.sh`, `--rollback`, `smoke-release.sh` y `terraform apply` con `AWS_ENDPOINT_URL` forzado al emulador y falla si apunta a otro lado; es la única vía permitida a los agentes para esos comandos); verificar que el certificado del emulador sea válido para el nombre `aws-emulator` dentro de la red de Docker o ajustar el nombre del *endpoint*; variables `AWS_ENDPOINT_URL` y `AWS_CA_BUNDLE` para los SDK y la CLI. Spike de fidelidad: correr contra el emulador `publish-aws.sh`, `--rollback`, `smoke-release.sh` y `terraform apply` de `infra/aws/`, y probar las APIs de RDS que usa la 013. Registrar lo que no funciona en `documentation/docker-excepciones.md` y la decisión en `documentation/DECISIONS.md`.
  - **Antes de activar los jobs de publicación**: agregar a `ci.yml` un job `test-aws` (corre `make test-aws` contra el emulador, sin credenciales de AWS) y una **guarda de endpoint** en `scripts/ci/` (`publish-aws.sh`, `smoke-release.sh` y los demás): el script se niega a correr salvo que `AWS_ENDPOINT_URL` apunte al emulador (`aws-emulator`) o que corra en GitHub Actions bajo el environment `production`.
  - **Salida verificable**: `AWS_ENDPOINT_URL=https://s3.amazonaws.com scripts/ci/publish-aws.sh` fuera de `production` termina con código distinto de cero y un mensaje claro, sin haber llamado a AWS; con el endpoint del emulador pasa; el job `test-aws` está en verde en un PR.
- [ ] T031 Spec-kit (FR-040): `uv` y `specify-cli` fijados en `docker/dev/tools.lock` y `docker/dev/specify-cli.lock`, instalados por `install-tool.sh` en la imagen `dev`; `make speckit-init` (`scripts/dev/speckit-init.sh`) con protección de rutas y adaptación a `documentation/specs/`; control `scripts/dev/check-speckit.sh` en `make verify`; skills y plantillas versionadas; guía en `documentation/speckit.md` y sección en `README.md`.
  - **Salida verificable**: `make speckit-init` sobre un repo sin `.claude/skills/` genera las nueve skills y `check-speckit` pasa; correrlo dos veces da el mismo árbol salvo las fechas `installed_at`; un `specify` que modifica `CLAUDE.md` deja el archivo restaurado y sale con 1; `.specify/scripts/bash/create-new-feature.sh --dry-run` propone `documentation/specs/016-*`.

## Fase 2: Calidad y revisión (Art. XIII)
- [ ] T006 Reglas de lint con los límites de FR-002 en los cuatro lenguajes; bloquean el CI.
- [ ] T007 `.claude/agents/code-reviewer.md` y `documentation/code-review-checklist.md`; plantilla de PR con la lista (FR-004).
- [ ] T008 Regla de idioma: identificadores en inglés y comentarios en español (FR-005, FR-006); `check:docs` verifica presencia de documentación en todos los lenguajes.

## Fase 3: Pruebas adversariales (Art. XIV)
- [ ] T009 `.claude/agents/test-breaker.md` con la lista de categorías de FR-011 y el ciclo de FR-010.
- [ ] T010 Configurar propiedades, *fuzzing* y mutación por lenguaje (FR-012) con umbrales y regla de «no bajar».
- [ ] T011 E2E con `tauri-driver` en Docker (Linux) y en el *runner* Windows.
- [ ] T022 Ciclo de autocorrección (FR-029 a FR-031): target `make dev-web` (Angular con IPC simulado), Playwright con Chromium fijado en el perfil `test-e2e`, captura de consola y red a `reports/`, y prueba de que `.claude/settings.json` bloquea los comandos de publicación y firma. `CLAUDE.md`, `.claude/commands/autocorregir.md` y `.claude/settings.json` ya están escritos.
- [ ] T023 Control de la memoria viva (FR-032) en `make verify`: valida que cada línea de «Lecciones aprendidas» de `CLAUDE.md` respete el formato, que no haya dos con el mismo número, que no pasen de 40 y que no contengan patrones de secretos (mismas reglas que gitleaks) **ni emails u otros datos personales** (FR-032, FR-035). Salida verificable: una línea de lección con un email sembrado hace fallar `make verify`.
- [ ] T024 Delegación (FR-033): probar `.claude/agents/verify-runner.md` con una falla sembrada (devuelve `archivo:línea`, extracto real y no edita nada) y agregar la sección de delegación a `documentation/onboarding.md` (la escribe `doc-writer`).

- [ ] T025 Rigor, no parches (FR-034): (a) campo «reescritura: sí/no + motivo» en la plantilla de entrada de `documentation/PROGRESS.md`; (b) casilla de reescritura en `.github/pull_request_template.md`; (c) veredicto «rehacer» en `.claude/agents/code-reviewer.md` y su criterio en `code-review-checklist.md`; (d) control de que cada tarea registre como máximo **una** reescritura. Salida verificable: un script de `make verify` (o un chequeo de `check:docs`) falla si una entrada de `PROGRESS.md` de la misma tarea declara dos reescrituras o no trae el campo; la plantilla de PR y el agente revisor mencionan el veredicto «rehacer».

## Fase 4: Emulación de producción (Art. XIV)
- [ ] T012 [P] Perfil endurecido por motor en `docker/hardened/<motor>/` con los controles de FR-020 y la lista de los que no aplican.
- [ ] T013 [P] CA privada y certificados de servidor y cliente generados por script; variantes de TLS viejo para perfiles legacy.
- [ ] T014 [P] Redes internas, bastión SSH, Toxiproxy y Samba AD (FR-021).
- [ ] T015 [P] Generadores de datos adversariales (FR-022).
- [ ] T016 Hacer que la suite de integración y la de migración usen `test-hardened` por defecto (FR-019).

## Patrones de diseño (Art. XVIII)
- [ ] T029 Patrones elegidos por el problema (FR-037): regla de `check:forbidden` o de lint contra singletons globales (`getInstance` e instancia estática mutable en TypeScript y Java, `gochecknoglobals` en golangci-lint, `static mut` y `lazy_static`/`OnceLock` con estado mutable en Rust), con excepción explícita para el *composition root*; punto de patrones en `code-review-checklist.md` (encaje, ningún patrón sin problema, formas prohibidas, ADR cuando corresponde); la regla repetida en `code-reviewer` y `test-breaker`; `patrones-de-diseno.md` copiado a `documentation/` junto con la lista de revisión (T007). Salida verificable: un fixture por lenguaje con un singleton global hace fallar `make verify`; una instancia única creada en el *composition root* e inyectada pasa; `grep -l "patrones-de-diseno" .claude/agents/*.md` lista `code-reviewer.md` y `test-breaker.md`.

## Fase 5: Seguridad (Art. XVI)
- [ ] T017 `documentation/SECURITY.md` con el mapeo ASVS 5.0 nivel 2, Top 10:2025 y CWE Top 25 → prueba (FR-018).
- [ ] T018 SAST, dependencias, secretos, imágenes y SBOM en CI (FR-018).
- [ ] T026 Privacidad del usuario (FR-035): regla de `check:forbidden` que rechaza un email en un literal de `User-Agent`, cabecera HTTP o URL (código y scripts); prueba del cliente HTTP de la app (updater) que inspecciona las cabeceras salientes y verifica que el `User-Agent` es `DBMigrator/<versión>`; punto en `code-review-checklist.md` y en la plantilla de PR; la regla repetida en `verify-runner`, `test-breaker`, `doc-writer` y `doc-writer-arquitectura` (`code-reviewer` la aplica por la lista). Salida verificable: un fixture con `User-Agent: nombre@dominio.com` hace fallar `check:forbidden`; la prueba de cabeceras pasa; `grep -l "DBMigrator/<versión>" .claude/agents/*.md` lista esos cuatro archivos.
- [ ] T027 Búsqueda de secretos y escáneres por lenguaje (FR-018). Decisión: **gitleaks dentro de `make verify`** (árbol y historial reciente) y **TruffleHog se queda en CI** (diff del PR); FR-018 ya nombra a ambos. Agregar a `make verify` `govulncheck` (Go), `cargo audit` y `cargo deny` (Rust) y OWASP Dependency-Check (Java), además de OSV-Scanner (TS). Salida verificable: un secreto falso sembrado en un archivo hace fallar `make verify` (gitleaks) y el PR (TruffleHog); una dependencia con vulnerabilidad conocida sembrada en cada lenguaje hace fallar su escáner; la salida real de cada uno queda en `documentation/PROGRESS.md`.

## Fase 6: Documentación (Art. XVII)
- [ ] T019 `.claude/agents/doc-writer.md` (Haiku) y `doc-writer-arquitectura.md` (Sonnet) (FR-025).
- [ ] T020 Esqueleto de `documentation/onboarding.md`, `arquitectura.md`, `glosario.md`, `pruebas.md`, `docker.md` y un `README.md` por módulo (FR-023), escritos por esos agentes.
- [ ] T030 `README.md` de la raíz con la estructura de FR-039 (hoy la portada describe la conversión a Spec-kit; se rehace cuando arranque el código, conservando esa historia como enlace a `documentation/`), escrito por `doc-writer`; se mantiene en cada commit que cambie lo que describe, y la lista de `code-reviewer` lo controla.

## Fase 7: Validación local sin costo (FR-036)
- [ ] T028 Validación local sin costo (FR-036): targets `make dev` (`tauri dev` con los sidecars `core` y `engine`), `make build-linux` y `make build-windows` (instaladores sin firmar), `make test-legacy-sqlserver` (VM creadas por script en Hyper-V con SQL Server Developer para 2014 y 2016, Express para 2008, 2008 R2 y 2012, e ISOs de evaluación de Windows Server); `documentation/docker-excepciones.md` con el sustituto local de cada excepción; el camino en `documentation/onboarding.md`. Salida verificable: en un PC limpio con solo Docker (Linux) o Docker Desktop con Hyper-V (Windows 11 Pro), siguiendo `documentation/onboarding.md` o `quickstart.md`, `make verify`, `make test-integration`, `make test-aws`, `make test-e2e`, `make dev` y `make build-linux`/`make build-windows` funcionan sin cuentas ni pagos; en Windows con Hyper-V, `make test-legacy-sqlserver` construye las VM. Salida real registrada en `documentation/PROGRESS.md`.

## Dependencias
Fase 1 antes que cualquier código (T021 antes de activar los jobs de publicación en CI). T022 antes de la primera tarea de UI (feature 010). Fases 2 a 6 en paralelo con las Fases 1–2 de 001 (Preparación y Fundacional); T012–T016 antes de la primera prueba de migración (feature 007).
