# Handoff entre sesiones

> Ayuda memoria para el próximo agente. Leelo **antes** que cualquier otro archivo y actualizalo **al terminar** cada sesión: reescribí las secciones con el estado nuevo (no agregues historia; la historia va en `documentation/REVISION.md` y `documentation/PROGRESS.md`). Mantenelo en una pantalla.

**Última actualización**: 2026-12-26 (eficiencia algorítmica, ADR-0029) · **Fase del proyecto**: Etapa 0 en curso; entorno Docker y spikes hechos en Linux x64, todavía sin código de producto.

## Objetivo

DBMigrator: app de escritorio para migrar bases de datos entre motores, con trazabilidad, verificación de integridad y protecciones para producción. Se desarrolla **completa, por etapas y sin MVP**, con todos sus motores y los cuatro lenguajes:

- **Rust**: shell de Tauri 2 y PDF.
- **TypeScript**: Node 24 en `core` y `engine`; Angular 22 para la UI.
- **Go** y **Java 25**: sidecars de drivers.

Todo en español de Argentina (`es-AR`, con voseo): UI, comentarios y documentación. El código va en inglés. La especificación sigue el formato de GitHub Spec-kit (SDD).

## Dónde me quedé

- Especificación cerrada y reauditada (constitución 1.12.0, ADR-0029). Rama de trabajo: **`gerardo`** (regla en `CLAUDE.md`, «Git y flujo de ramas»).
- **Entorno (015 T001, T002, T005)**: contenedor `dev` (Ubuntu 22.04, toolchains con hash en `docker/dev/tools.lock`), `docker/compose.yaml` con sus siete perfiles, `Makefile` con todos los targets de T002 (los que necesitan código todavía fallan a propósito diciendo qué tarea los habilita) y `documentation/docker-excepciones.md` con el sustituto local de cada excepción (FR-036).
- **`make verify` en Docker**: la última corrida completa terminó con código 2 por entorno (el build de `dev` no llega al proxy del agente, L-001); antes había pasado con un espejo local de terraform. Falta una corrida completa en la PC de Gerardo o en CI. Ahora incluye `check-frozen` (archivos congelados intactos).
- **Spikes hechos en Linux x64**: 012 S1–S6 (ADR-0005 a 0010; S7 = sección «Validación por spikes» en ADR-0002), 011 T001/T003/T024 (ADR-0011 a 0013), 014 T002/T003 (ADR-0014, 0015). Todos «Propuesto»: falta que Gerardo los acepte y las corridas de Windows, ARM64 y SQL Server 2008 R2 (scripts listos en cada `spikes/*/README.md`).
- **Carpetas (2026-12-19, pedido de Gerardo)**: toda la documentación vive en `documentation/` (antes `docs/`, `specs/` y los registros de la raíz). El código de producto, cuando se cree, va en `src/frontend/` (Angular) y `src/backend/` (capas TS, `drivers/{proto,go,jvm}/`, `shell/` en Rust): 001 FR-007a. Gerardo confirmó que el shell y los drivers van dentro de `src/backend/`. Las rutas de los archivos congelados se traducen con `supersede.md`.
- **AWS Emulator**: Dockerfile y servicio listos, pero el RPM no está fijado (este entorno no llega a `downloads.aws.com`). El job `test-aws` de CI queda apagado hasta fijarlo.

## Archivos en uso

| Archivo | Para qué |
|---|---|
| `documentation/ESTADO-VIGENTE.md` | Lo que rige hoy, en una página. Punto de entrada |
| `.specify/memory/constitution.md` | Reglas no negociables (Arts. I–XX), versión 1.12.0 |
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

- **Eficiencia algorítmica (2026-12-26, pedido de Gerardo)**: en todos los lenguajes y SQL, la menor complejidad temporal y espacial que cumpla la spec, declarada en la doc de cada función que depende de N; O(n²) o peor, solo justificado; reglas propias para el heap de Node.js. Se comprueba con prueba de escala (N y 10·N, contando operaciones), prueba de heap, lint y revisión. Constitución 1.12.0 (Art. XIII), 015 FR-045, SC-015, T036 (partida por lenguaje) y ADR-0029; la regla está en `orchestrator`, los `expert-*`, `test-breaker` y `code-reviewer`. NC-015.6 y NC-015.7 esperan ratificación. Solo especificación y agentes: sin `make verify` (sin Docker).
- **Equipo de agentes (2026-12-26, pedido de Gerardo)**: `orchestrator` (Fable 5.1) se arranca como sesión principal con `claude --agent orchestrator`; reparte cada tarea entre ocho `expert-*` (Opus 5.5: core TS, migración, plugins TS, drivers Go, drivers Java, shell Rust, frontend Angular, plataforma), cada uno en `.claude/worktrees/<tarea>-<experto>` y rama `agent/*`; prueba con `verify-runner` y `test-breaker` (ahora Opus 5.5), devuelve hallazgos numerados al mismo experto, hace documentar con `doc-writer`, fusiona `--no-ff`, corre `make verify`, pide revisión a `code-reviewer` (ahora Fable 5.1) y decide. No escribe código de producto. Constitución 1.11.0 (Art. XX), 015 FR-044/T035, ADR-0028; NC-015.2 a 015.5 ratificadas por Gerardo (2026-12-26) y `.claude/settings.json` permite `Task(expert-*)`. Pendiente: probar el ciclo real con la primera tarea de producto. Solo especificación y agentes: sin `make verify` (sin Docker).
- **Tercera auditoría de la spec (2026-12-21, pedido de Gerardo)**: 64 hallazgos (0 N0, 11 N1, 33 N2, 20 N3) corregidos con la opción recomendada; resumen en ADR-0027. Lo principal: un cuelgue con lote en vuelo pasa a `commit_uncertain` sin reanudar (NC-001.14); TLS heredado de SQL Server en una instancia Go dedicada (NC-005.5, 011 T036); huella del destino por tabla en modo existente (NC-007.19, 007 T041; 019 T020 ya no está bloqueada); L0 en destino existente usa claves leídas del origen, no del ledger; la parada de emergencia es global (vale con modales e IME), por defecto `Ctrl+Shift+F12`, registrada por el shell; la lista de atajos pasa a `Shift+F1`; la clave maestra se entrega una vez por proceso `core`; `tla-ts`: fixture como prueba negativa y código 124; 010 T019 a la Etapa 1. `Makefile` con `test-tla` pendiente. Solo documentación: sin `make verify` completo (sin Docker).
- **Verificación formal con `tla-ts` (2026-12-20, pedido de Gerardo)**: SDD sobre la 015: FR-043, SC-013, T034 (fijar `tla-ts` 0.0.22, carpeta única `src/backend/tla-tsTest/`, `make test-tla` dentro de `make verify`, cómo evalúan y corrigen los agentes según el código de salida); ADR-0026 (Aceptado el 2026-12-26). Modelos solo donde hay intercalados reales: 007 FR-018/T040 (ledger y reanudación), 009 FR-013/T025 (parada de emergencia), 012 FR-018/T018 (muerte del shell y clave maestra), 016 FR-046/T074 (instancia única y señales), 017 FR-025/T042 (watermark). NC-015.1, NC-007.18, NC-009.8, NC-012.10, NC-016.17 y NC-017.11 ratificadas por Gerardo el 2026-12-26 y ADR-0026 Aceptado. Spike local: `tla-ts` corre en Node 22 (exit 12 con invariante violada, 13 con vivacidad, 0 en verde); T034 debe confirmar Node 24.21.0 y si la API `compile` exporta `.tla` para el respaldo con TLC. Solo documentación: sin `make verify` completo.
- **Atajos de teclado y pestañas numeradas (2026-12-19, pedido de Gerardo)**: SDD sobre la 010: historia 6, FR-012 (catálogo único de atajos, `Ctrl+1`…`Ctrl+9`, `Ctrl+Tab`, `Shift+F1` desde 2026-12-21; `AltGr` nunca dispara), FR-013 (organismo `dbm-tabs`, WAI-ARIA Tabs), SC-004/SC-005, T017 a T019; 002 T029, 003 T010 y 006 T009 lo adoptan. NC-010.5 a NC-010.7 ratificadas por Gerardo el 2026-12-26. La parada de emergencia usa `Ctrl+Shift+F12` por defecto (009 T011, ADR-0027). Solo documentación: sin `make verify` completo.
- **Reauditoría de la spec (2026-12-19, pedido de Gerardo)**: 49 hallazgos (Claude Doc «Reauditoría de la spec de DBMigrator por niveles») corregidos con la opción recomendada; resumen en ADR-0025 y fila en `documentation/DECISIONS.md`. Lo más importante: el ledger va dentro de la transacción del lote también en los sidecars (NC-011.7, mensaje `CommitState`); «estrategia destructiva» definida (NC-007.13) y 019 exige backup y congelar escrituras (NC-019.12); ninguna reanudación automática de `commit_uncertain`/`recovery_required` (NC-007.14); *capabilities* `transactionalWrites`/`supportsLedger` (NC-004.11); constitución 1.10.1. Las integraciones de CLI de 018 y 019 pasaron a 016 (T065 a T069). `make verify` corre `check-frozen` y Gradle solo en la raíz de cada build. 29 NC nuevas por ratificar; el código 130 de la CLI (NC-016.10) conviene confirmarlo.
- **Feature 019, mapeo a un destino existente (2026-12-19, pedido de Gerardo)**: check opcional en el paso de mapeo para emparejar tablas y columnas del origen con las de un destino que ya existe con otros nombres; pares 1:1 elegidos de la introspección real, sugerencia por nombre que el usuario confirma, tipos compatibles sin pérdida (NC-019.3, elegida por Gerardo), solo `append`/`upsert`/`truncate_and_load`. ADR-0024 aceptado y NC-019.1 a 019.11 ratificadas por Gerardo (2026-12-26); Etapa 12 en orden 018 → 019 → 016 → 017. La tarea T003 de 019 deja pendientes las enmiendas a 006, 007 y 008.
- **Constitución 1.10.0** (2026-12-19, pedido de Gerardo): Art. II, módulos genéricos y agnósticos en el backend, en la `lib` de cada lenguaje (TS, Go, Java, Rust), con reglas automáticas (015 FR-042, SC-012, T033; ADR-0023). Planes de 001, 011, 012 y 014 y `supersede.md` actualizados. T033 depende de 001 T005, 011 T015/T032, 014 T004 y 012 T001. El título «propuesta» de la estructura en `011/plan.md` es anterior y sigue sin revisar.
- **Constitución 1.9.0** (2026-12-19, pedido de Gerardo): el Art. XVIII exige **Atomic Design** en la UI (015 FR-041, SC-011, T032; 010 FR-011, T016) y nombra **Repository** y **Adapter** cuando son pertinentes (FR-037). Guía (secciones 1.2 a 1.4), lista de revisión, addendum del ADR-0017, `CLAUDE.md`, `code-reviewer` y `test-breaker`. Ojo: `010/tasks.md` repite el número T012 en tres tareas (no se tocó). Los `plan.md` re-verifican el Art. XVIII en su próximo `/speckit-plan`.
- **Mejoras sumadas a la spec (2026-12-19, pedido de Gerardo)**: features 016 (CLI `dbmigrator-cli`, programación, plantillas), 017 (incremental solo lectura) y 018 (comparador y estimador), ADR-0020 a 0022 en «Propuesto», Etapa 12 del ROADMAP (se cierra antes de la 11). 27 NC nuevas esperan ratificación; cada `spec.md` tiene una sección «Contradicciones encontradas» para revisar con Gerardo.
- **Reparación del análisis de riesgos (2026-12-19, pedido de Gerardo)**: 42 hallazgos corregidos. Constitución **1.8.1** con precedencia lineal (ADR-0019); `tasks.md` es la fuente del estado de cada tarea; NC-007.12 (ledger `dbm_batch_ledger`), NC-009.6 (parada en 10 s, `EMERGENCY_COMMIT_WAIT_MS`), NC-008.5 y `documentation/CANONICAL_ENCODING.md`, NC-012.9 (clave maestra en el shell); scripts, CI, `infra/` y spikes arreglados (detalle en `documentation/PROGRESS.md` y `documentation/DECISIONS.md`). 35 NC cerradas «por recomendación» esperan la ratificación de Gerardo (lista en DECISIONS.md).

- **Spec-kit (2026-12-19, pedido de Gerardo, 015 FR-040/T031)**: `specify-cli` 1.5.1 fijado con hash en la imagen `dev`, `make speckit-init` y skills `/speckit-*` versionadas en `.claude/skills/` y `.specify/`, adaptadas a `documentation/specs/`. Guía: `documentation/speckit.md`. Para usar los comandos no hace falta el CLI.
- **Constitución 1.8.0** (2026-12-19, pedido de Gerardo): Art. XIX, **SDD** para funcionalidad nueva y cambios de comportamiento o contrato; **ODD** (definido por el proyecto) para defectos: prueba que reproduce, fix mínimo, mismas puertas, registro breve; corte a SDD si toca más de un módulo o un contrato. 015 FR-038, lista de revisión, `code-reviewer`, `CLAUDE.md`, ADR-0018.
- **Constitución 1.7.1** (2026-12-18, pedido de Gerardo): el Art. XVIII nombra **Strategy** como el patrón a usar cuando un algoritmo o política tiene variantes intercambiables (composición, selección por *capabilities* o registro, *contract tests* compartidos). FR-037, `CLAUDE.md`, lista de revisión, `code-reviewer`, guía (sección 1.1) y addendum del ADR-0017.
- **Constitución 1.7.0** (2026-12-14, pedido de Gerardo): Art. XVIII, patrones de diseño elegidos por el problema (el agente elige el más acorde, o ninguno; formas prohibidas como el Singleton global). 015 FR-037, SC-010 y T029; guía `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`; ADR-0017. `make verify` de esta sesión quedó **pendiente por entorno** (el build de `dev` no llegó al proxy); `check-lessons` pasó fuera del contenedor. Los `plan.md` de 001–014 siguen verificados contra 1.6.2: re-verifican el Art. XVIII en su próximo `/speckit-plan`.
- Entorno Docker, `Makefile` y `documentation/docker-excepciones.md` (ver arriba). `infra/aws/.terraform.lock.hcl` versionado.
- `ci.yml`: `has-aws` exige además que el RPM de AWS Emulator esté fijado (sin `pendiente.invalid`).
- `CLAUDE.md`: sección «Git y flujo de ramas» (todo a `gerardo`) y lecciones L-002 a L-008; L-001 sube a 2.
- ADR-0005 a ADR-0015 nuevos; ADR-0002 con la validación por spikes; filas nuevas en `documentation/DECISIONS.md`, incluidas las decisiones abiertas para Gerardo.

## Qué falló y por qué

> Cada fila indica la **sección del proyecto** donde ocurrió la falla y el archivo afectado. Al actualizar este handoff, mantené ese formato. Si la causa de una falla se puede repetir, sumala también como lección en «Lecciones aprendidas» de `CLAUDE.md` (sin duplicar: si ya existe, sumale una vez). Si en la sesión no falló nada, escribí «Sin fallas en esta sesión» y dejá la tabla de pendientes.

| Sección del proyecto | Archivo o carpeta | Qué falló | Por qué | Qué hacer |
|---|---|---|---|---|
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

0. **Gerardo (persona)**: ratificar NC-015.6 y NC-015.7 (ADR-0029); ratificar NC-001.14, NC-005.5, NC-007.19 y los ajustes de ADR-0027 (y confirmar `Ctrl+Shift+F12` y `Shift+F1`); ratificar las 29 NC de la reauditoría (ADR-0025) y el código 130 de la CLI; ratificar ADR-0020 a 0022 y las NC de 016, 017 y 018, y decidir las tensiones de «Contradicciones encontradas» (en especial: aprobación desatendida frente a NC-003.1 y CDC por log en PostgreSQL, I-007 de `IDEAS.md`).
1. **Gerardo (persona)**: revisar y aceptar o corregir los ADR-0005 a 0015 y las decisiones abiertas de `documentation/DECISIONS.md` (formato Linux del updater, `Channel` core→UI, cargador de `ojdbc`, PAC del updater); fijar el RPM de AWS Emulator; correr los scripts de Windows, ARM64 y SQL Server 2008 R2 de `spikes/*/README.md`; revisión legal de JCC, Teradata y ojdbc; claves GPG y del updater; PC con Hyper-V.
2. **Agente, resto de la Etapa 0**: 015 T003 (noVNC), T004 (NSIS con `cargo-xwin`), T021 completa (fidelidad de publish/rollback/terraform contra el emulador), T024 (prueba de `verify-runner` con falla sembrada) y T028; `code-reviewer` sobre `docker/`, `Makefile` y `scripts/dev/`; zizmor dentro de `dev`.
3. Cerrar los ADR con los resultados que devuelva Gerardo y pasar la Etapa 0 a «cerrada» en `documentation/PROGRESS.md`.
4. Después, la Etapa 1 de `documentation/ROADMAP.md` (012 Fase 1 → 001 Fases 0–1 → 015 → 012 Fases 2–3).

## Recordatorios para agentes

- Las claves de firma, la clave del updater y la aprobación de releases son de una persona, nunca de un agente (NC-011.6).
- Delegá las tareas aisladas en subagentes (`verify-runner`, `Explore`, `test-breaker`, `code-reviewer`, `doc-writer`) y quedate con las conclusiones; solo vos escribís `documentation/handoff.md` y las lecciones (`CLAUDE.md`, «Delegación en subagentes»).
- Nunca enviar el email del usuario en el `User-Agent` ni en otra parte de una petición externa (`CLAUDE.md`).
- La documentación la escriben solo Haiku o Sonnet (`doc-writer`, `doc-writer-arquitectura`), nunca Opus ni Fable (Art. XVII).
- Flujo por tarea:
  1. Código con sus pruebas.
  2. Ciclo de autocorrección (`/autocorregir`): pruebas, logs y Chrome si toca la UI, hasta cero errores; máximo 5 intentos por falla. Si la solución sale mediocre, se descarta y se rehace desde cero (una vez por tarea; «Rigor, no parches» en `CLAUDE.md`).
  3. `test-breaker` intenta romperlo, y otra vez el ciclo sobre sus hallazgos.
  4. Documentación con `doc-writer` (antes de `verify`, porque `check:docs` la exige).
  5. `make verify` en Docker.
  6. Aprobación de `code-reviewer`.
  7. Entrada en `documentation/PROGRESS.md`.
  8. Fallas a la tabla de este archivo y lecciones a `CLAUDE.md` (memoria viva).
- Si encontrás una ambigüedad, no la resuelvas en silencio: `/speckit-clarify` y registrala en `documentation/DECISIONS.md`.
