# Handoff entre sesiones

> Ayuda memoria para el próximo agente. Leelo **antes** que cualquier otro archivo y actualizalo **al terminar** cada sesión: reescribí las secciones con el estado nuevo (no agregues historia; la historia va en `documentation/REVISION.md` y `documentation/PROGRESS.md`). Mantenelo en una pantalla.

**Última actualización**: 2026-12-29 (correcciones del segundo Analyze de Spec-kit, ADR-0031) · **Fase del proyecto**: Etapa 0 en curso; entorno Docker y spikes hechos en Linux x64, todavía sin código de producto.

## Objetivo

DBMigrator: app de escritorio para migrar bases de datos entre motores, con trazabilidad, verificación de integridad y protecciones para producción. Se desarrolla **completa, por etapas y sin MVP**, con todos sus motores y los cuatro lenguajes:

- **Rust**: shell de Tauri 2 y PDF.
- **TypeScript**: Node 24 en `core` y `engine`; Angular 22 para la UI.
- **Go** y **Java 25**: sidecars de drivers.

Todo en español de Argentina (`es-AR`, con voseo): UI, comentarios y documentación. El código va en inglés. La especificación sigue el formato de GitHub Spec-kit (SDD).

## Dónde me quedé

- Especificación cerrada y reauditada (constitución 1.12.2, ADR-0031). Rama de trabajo: **`gerardo`** (regla en `CLAUDE.md`, «Git y flujo de ramas»).
- **Entorno (015 T001, T002, T005)**: contenedor `dev` (Ubuntu 22.04, toolchains con hash en `docker/dev/tools.lock`), `docker/compose.yaml` con sus siete perfiles, `Makefile` con todos los targets de T002 (los que necesitan código todavía fallan a propósito diciendo qué tarea los habilita) y `documentation/docker-excepciones.md` con el sustituto local de cada excepción (FR-036).
- **`make verify` en Docker**: la última corrida completa terminó con código 2 por entorno (el build de `dev` no llega al proxy del agente, L-001); antes había pasado con un espejo local de terraform. Falta una corrida completa en la PC de Gerardo o en CI. Ahora incluye `check-frozen` (archivos congelados intactos).
- **Spikes hechos en Linux x64**: 012 S1–S6 (ADR-0005 a 0010; S7 = sección «Validación por spikes» en ADR-0002), 011 T001/T003/T024 (ADR-0011 a 0013), 014 T002/T003 (ADR-0014, 0015). Todos «Propuesto»: falta que Gerardo los acepte y las corridas de Windows, ARM64 y SQL Server 2008 R2 (scripts listos en cada `spikes/*/README.md`).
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

- **Segundo Analyze de Spec-kit y sus correcciones (2026-12-29, pedido de Gerardo)**: 48 hallazgos y los menores, corregidos con la opción recomendada (informe: https://claude.ai/artifact/Pj2La3rHFdkypdDvVgKr5U; resumen en ADR-0031). Lo principal:
  - Datos: rollback con una regla por estrategia y aviso si hay filas posteriores (NC-007.25); autoría probada con intención y resultado (NC-007.20); identidad del servidor comprobada al arrancar y al reanudar (NC-006.4); validación por lote en tablas con datos previos (NC-008.11); estados y límites de la cadena incremental (NC-017.13 a 017.16).
  - 10 tareas nuevas (entre ellas 007 T049, los casos de uso y canales `run:*`) y varias partidas por etapa para que ninguna dependa de otra posterior: ver `documentation/ROADMAP.md`.
  - Constitución 1.12.2 (parche, sin cambio de reglas).
  - Una auditoría independiente del diff encontró 42 observaciones, corregidas en la misma entrega.
  - Solo especificación, `CLAUDE.md` y textos de agentes: sin `make verify` completo (sin Docker). `make verify SKIP_DOCS=1` **todavía no existe** (015 T008).
- Lo anterior (primer Analyze y ADR-0030, equipo de agentes, eficiencia algorítmica, `tla-ts`, auditorías, features 016 a 019 y constituciones 1.7 a 1.12.1) está en `documentation/REVISION.md`, `documentation/PROGRESS.md` y sus ADR.

## Qué falló y por qué

> Cada fila indica la **sección del proyecto** donde ocurrió la falla y el archivo afectado. Al actualizar este handoff, mantené ese formato. Si la causa de una falla se puede repetir, sumala también como lección en «Lecciones aprendidas» de `CLAUDE.md` (sin duplicar: si ya existe, sumale una vez). Si en la sesión no falló nada, escribí «Sin fallas en esta sesión» y dejá la tabla de pendientes.

| Sección del proyecto | Archivo o carpeta | Qué falló | Por qué | Qué hacer |
|---|---|---|---|---|
| Especificación (007, 017, 019) | `documentation/specs/` | Las correcciones del primer Analyze metieron cinco errores nuevos | Se escribió la regla del caso normal sin simular corte, reanudación y rollback | Al cambiar una regla de integridad, simular esos tres casos y hacer auditar el diff por un agente que no lo escribió |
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

0. **Gerardo (persona)**: ratificar las 29 NC de los dos Analyze (ADR-0030 y ADR-0031; lista en `documentation/DECISIONS.md`), primero NC-007.25, NC-007.20, NC-017.14, NC-016.18 y NC-015.9; aceptar ADR-0031; ratificar NC-015.6 y NC-015.7 (ADR-0029); ratificar NC-001.14, NC-005.5, NC-007.19 y los ajustes de ADR-0027 (y confirmar `Ctrl+Shift+F12` y `Shift+F1`); ratificar las 28 NC de la reauditoría (ADR-0025) y el código 130 de la CLI; ratificar ADR-0020 a 0022 y las NC de 016, 017 y 018, y decidir las tensiones de «Contradicciones encontradas» (en especial: aprobación desatendida frente a NC-003.1 y CDC por log en PostgreSQL, I-007 de `IDEAS.md`).
1. **Gerardo (persona)**: revisar y aceptar o corregir los ADR-0005 a 0015 y las decisiones abiertas de `documentation/DECISIONS.md` (formato Linux del updater, `Channel` core→UI, cargador de `ojdbc`, PAC del updater); fijar el RPM de AWS Emulator; correr los scripts de Windows, ARM64 y SQL Server 2008 R2 de `spikes/*/README.md`; revisión legal de JCC, Teradata y ojdbc; claves GPG y del updater; PC con Hyper-V.
2. **Agente, resto de la Etapa 0**: 015 T003 (noVNC), T004 (NSIS con `cargo-xwin`), T021 completa (fidelidad de publish/rollback/terraform contra el emulador), T024 (prueba de `verify-runner` con falla sembrada) y T028; `code-reviewer` sobre `docker/`, `Makefile` y `scripts/dev/`; zizmor dentro de `dev`.
3. Cerrar los ADR con los resultados que devuelva Gerardo y pasar la Etapa 0 a «cerrada» en `documentation/PROGRESS.md`.
4. Después, la Etapa 1 de `documentation/ROADMAP.md` (orden en ese archivo: empieza por 001 Fase 1 y sigue con los controles de 015, antes de cualquier código TS de producto).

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
