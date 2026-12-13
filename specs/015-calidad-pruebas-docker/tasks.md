# Tareas: Calidad, pruebas, Docker, OWASP y documentación

**Entrada**: `spec.md`, `plan.md` · Se ejecuta **junto con la Fase 0 de la feature 001** y se aplica a todas las demás.

## Fase 1: Docker primero (Art. XV)
- [ ] T001 `docker/dev/Dockerfile` y `.devcontainer/` con Node 24.21.0, Rust, Go, Java 25 y herramientas fijadas por versión y *hash* (FR-014).
- [ ] T002 `docker/compose.yaml` con perfiles `dev`, `test-unit`, `test-integration`, `test-hardened`, `test-e2e`, `docs`, `build-linux` y `Makefile` con `verify`, `test-unit`, `test-integration`, `test-hardened`, `test-e2e`, `test-mutation`, `test-aws`, `aws-emulator-up`, `dev-web` y `bench` (FR-015).
- [ ] T003 Correr la app Linux en Docker con noVNC para desarrollo (FR-016).
- [ ] T004 Compilación cruzada del instalador NSIS con `cargo-xwin` en Docker, marcada experimental (FR-015).
- [ ] T005 `docs/docker-excepciones.md` con cada componente que no corre en Docker y su alternativa (FR-017).
- [ ] T021 AWS Emulator (FR-026 a FR-028): `docker/aws-emulator/Dockerfile` con el RPM LTS fijado por versión y *hash* (x86_64 y aarch64); servicio `aws-emulator` en `compose.yaml` para `test-integration` y `test-hardened`; `make aws-emulator-up` y `make test-aws` (corre `publish-aws.sh`, `--rollback`, `smoke-release.sh` y `terraform apply` con `AWS_ENDPOINT_URL` forzado al emulador y falla si apunta a otro lado; es la única vía permitida a los agentes para esos comandos); verificar que el certificado del emulador sea válido para el nombre `aws-emulator` dentro de la red de Docker o ajustar el nombre del *endpoint*; variables `AWS_ENDPOINT_URL` y `AWS_CA_BUNDLE` para los SDK y la CLI. Spike de fidelidad: correr contra el emulador `publish-aws.sh`, `--rollback`, `smoke-release.sh` y `terraform apply` de `infra/aws/`, y probar las APIs de RDS que usa la 013. Registrar lo que no funciona en `docs/docker-excepciones.md` y la decisión en `docs/DECISIONS.md`.

## Fase 2: Calidad y revisión (Art. XIII)
- [ ] T006 Reglas de lint con los límites de FR-002 en los cuatro lenguajes; bloquean el CI.
- [ ] T007 `.claude/agents/code-reviewer.md` y `docs/code-review-checklist.md`; plantilla de PR con la lista (FR-004).
- [ ] T008 Regla de idioma: identificadores en inglés y comentarios en español (FR-005, FR-006); `check:docs` verifica presencia de documentación en todos los lenguajes.

## Fase 3: Pruebas adversariales (Art. XIV)
- [ ] T009 `.claude/agents/test-breaker.md` con la lista de categorías de FR-011 y el ciclo de FR-010.
- [ ] T010 Configurar propiedades, *fuzzing* y mutación por lenguaje (FR-012) con umbrales y regla de «no bajar».
- [ ] T011 E2E con `tauri-driver` en Docker (Linux) y en el *runner* Windows.
- [ ] T022 Ciclo de autocorrección (FR-029 a FR-031): target `make dev-web` (Angular con IPC simulado), Playwright con Chromium fijado en el perfil `test-e2e`, captura de consola y red a `reports/`, y prueba de que `.claude/settings.json` bloquea los comandos de publicación y firma. `CLAUDE.md`, `.claude/commands/autocorregir.md` y `.claude/settings.json` ya están escritos.
- [ ] T023 Control de la memoria viva (FR-032) en `make verify`: valida que cada línea de «Lecciones aprendidas» de `CLAUDE.md` respete el formato, que no haya dos con el mismo número, que no pasen de 40 y que no contengan patrones de secretos (mismas reglas que gitleaks).
- [ ] T024 Delegación (FR-033): probar `.claude/agents/verify-runner.md` con una falla sembrada (devuelve `archivo:línea`, extracto real y no edita nada) y agregar la sección de delegación a `docs/onboarding.md` (la escribe `doc-writer`).

## Fase 4: Emulación de producción (Art. XIV)
- [ ] T012 [P] Perfil endurecido por motor en `docker/hardened/<motor>/` con los controles de FR-020 y la lista de los que no aplican.
- [ ] T013 [P] CA privada y certificados de servidor y cliente generados por script; variantes de TLS viejo para perfiles legacy.
- [ ] T014 [P] Redes internas, bastión SSH, Toxiproxy y Samba AD (FR-021).
- [ ] T015 [P] Generadores de datos adversariales (FR-022).
- [ ] T016 Hacer que la suite de integración y la de migración usen `test-hardened` por defecto (FR-019).

## Fase 5: Seguridad (Art. XVI)
- [ ] T017 `docs/SECURITY.md` con el mapeo ASVS 5.0 nivel 2, Top 10:2025 y CWE Top 25 → prueba (FR-018).
- [ ] T018 SAST, dependencias, secretos, imágenes y SBOM en CI (FR-018).

## Fase 6: Documentación (Art. XVII)
- [ ] T019 `.claude/agents/doc-writer.md` (Haiku) y `doc-writer-arquitectura.md` (Sonnet) (FR-025).
- [ ] T020 Esqueleto de `docs/onboarding.md`, `arquitectura.md`, `glosario.md`, `pruebas.md`, `docker.md` y un `README.md` por módulo (FR-023), escritos por esos agentes.

## Dependencias
Fase 1 antes que cualquier código (T021 antes de activar los jobs de publicación en CI). T022 antes de la primera tarea de UI (feature 010). Fases 2 a 6 en paralelo con la Fase 0 de 001; T012–T016 antes de la primera prueba de migración (feature 007).
