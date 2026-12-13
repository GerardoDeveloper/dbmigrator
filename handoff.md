# Handoff entre sesiones

> Ayuda memoria para el próximo agente. Leelo **antes** que cualquier otro archivo y actualizalo **al terminar** cada sesión: reescribí las secciones con el estado nuevo (no agregues historia; la historia va en `REVISION.md` y `docs/PROGRESS.md`). Mantenelo en una pantalla.

**Última actualización**: 2026-12-13 · **Fase del proyecto**: especificación completa; todavía no hay código.

## Objetivo

DBMigrator: app de escritorio para migrar bases de datos entre motores, con trazabilidad, verificación de integridad y protecciones para producción. Se desarrolla **completa, por etapas y sin MVP**, con todos sus motores y los cuatro lenguajes:

- **Rust**: shell de Tauri 2 y PDF.
- **TypeScript**: Node 24 en `core` y `engine`; Angular 22 para la UI.
- **Go** y **Java 25**: sidecars de drivers.

Todo en español de Argentina (`es-AR`, con voseo): UI, comentarios y documentación. El código va en inglés. La especificación sigue el formato de GitHub Spec-kit (SDD).

## Dónde me quedé

- Especificación cerrada: features 001 a 015, constitución 1.6.1 y 99 aclaraciones (`NC-x.y`) **todas resueltas**.
- Hecha la revisión general del proyecto y aplicadas sus correcciones (secciones 1 y 2).
- Creados `ROADMAP.md` (etapas 0 a 11) y `ESTADO-VIGENTE.md`.
- CI/CD listo en `.github/workflows/`, con publicación en AWS S3 + CloudFront.
- Las pruebas que tocan AWS usan **AWS Emulator** (015 FR-026 a FR-028, tarea T021).
- **Próxima etapa: la 0 de `ROADMAP.md`** (spikes, entorno Docker y compras), que todavía no empezó.

## Archivos en uso

| Archivo | Para qué |
|---|---|
| `ESTADO-VIGENTE.md` | Lo que rige hoy, en una página. Punto de entrada |
| `.specify/memory/constitution.md` | Reglas no negociables (Arts. I–XVII) |
| `.specify/memory/supersede.md` | Índice de precedencia: qué texto viejo quedó reemplazado |
| `ROADMAP.md` | Etapas, orden y criterios de salida |
| `CLAUDE.md` | Reglas para agentes |
| `docs/DECISIONS.md` | Índice de ADRs (0002 Tauri, 0003 Java, 0004 CI/CD) y decisiones de alcance |
| `docs/PROGRESS.md` | Bitácora con la salida real de `make verify` (vacía) |
| `docs/ci-cd.md` | Workflows, controles de seguridad y puesta en marcha |
| `specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md` | Qué lenguaje va en cada componente y motor |
| `REVISION.md` | Historial de cambios a la especificación, solo para agregar al final |

**Congelados (no se editan)**: los cinco originales de `docs/` (`00-` a `04-`), `.specify/memory/anexos/` y los `research`, `implementation-details`, `contracts` y `data-model` que llevan la cabecera «Texto sin modificar». Si algo de esos archivos cambia, se registra en `supersede.md`.

## Qué cambió (última sesión)

- **Matriz de lenguajes**: SQL Server, en todas sus versiones, pasó a Go (con HANA y Firebird). Oracle 12.1+ va en TS (Thin) y las versiones anteriores a 12.1 en Java (`ojdbc8`). Se corrigieron los planes de 004 y 005.
- **`make verify`**, dentro de Docker, es el comando paraguas. `npm run verify` es solo su parte TS/Angular.
- **Constitución**: la tabla de restricciones ahora lista Go, Java, Rust, TS 6.0, Docker y CI/CD. Las enmiendas ya quedaron registradas en `DECISIONS.md`.
- **`supersede.md`** se movió de la carpeta 012 a `.specify/memory/`. En la ruta vieja queda un aviso.
- **Archivos nuevos**: `ROADMAP.md`, `ESTADO-VIGENTE.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/adr/0004-ci-cd-y-despliegue.md`, `docs/ci-cd.md` y este `handoff.md`.
- **CI/CD**:
  - Workflows `ci`, `security`, `nightly`, `release` y `rollback`, más `dependabot.yml` y `CODEOWNERS`.
  - Terraform en `infra/aws/`.
  - Scripts `scripts/ci/publish-aws.sh` y `smoke-release.sh`.

## Qué falló y por qué

> Cada fila indica la **sección del proyecto** donde ocurrió la falla y el archivo afectado. Al actualizar este handoff, mantené ese formato. Si la causa de una falla se puede repetir, sumala también como lección en «Lecciones aprendidas» de `CLAUDE.md` (sin duplicar: si ya existe, sumale una vez). Si en la sesión no falló nada, escribí «Sin fallas en esta sesión» y dejá la tabla de pendientes.

| Sección del proyecto | Archivo o carpeta | Qué falló | Por qué | Qué hacer |
|---|---|---|---|---|
| CI/CD: validación de workflows | `.github/workflows/*.yml` | No se corrió actionlint | El entorno bloqueó la descarga del binario | Correrlo localmente: `actionlint .github/workflows/*.yml` |
| Infraestructura (AWS) | `infra/aws/*.tf` | No se corrió `terraform validate` | Terraform no estaba instalado en el entorno | `cd infra/aws && terraform init -backend=false && terraform validate` |
| CI/CD: jobs de código | `.github/workflows/ci.yml` (job `detect`) | Los jobs de lint, pruebas, Windows y Trivy se saltean | **A propósito**: `detect` exige `Makefile` y `docker/compose.yaml`, que todavía no existen | Se activan solos cuando se crean en la Etapa 0 (015 T001–T002) |
| CI/CD: release | `scripts/ci/` | Faltan `build-release.sh`, `verify-windows.ps1`, `legacy-sqlserver.ps1` y `make-updater-manifest.mjs`, que llaman los workflows | Dependen del código real, que todavía no existe | Crearlos en la Etapa 1 |

**Secciones sin fallas** (verificadas en la última sesión):
- Workflows: YAML válido y zizmor 1.33 sin hallazgos.
- Scripts de CI: `bash -n` sin errores.
- Especificación: 99 aclaraciones definidas y ninguna referencia huérfana.
- Enlaces internos del README y de los documentos nuevos: sin enlaces rotos.

## Siguientes pasos

1. **Persona responsable (no un agente)**:
   - Aplicar `infra/aws/` con Terraform.
   - Crear los environments `production` (con revisor obligatorio) y `release-build` (con las claves de firma).
   - Reemplazar `@REEMPLAZAR-USUARIO` en `.github/CODEOWNERS`.
   - Gestionar las compras de la Etapa 0: certificado Authenticode, GPG, runner Hyper-V, cuentas de nube y *jars* de licencia.
2. **Etapa 0, entorno**: 015 T001–T005 y T021 (AWS Emulator; confirmar CloudFront y RDS). Crea `docker/dev/Dockerfile`, `docker/compose.yaml` con sus perfiles y el `Makefile` con `verify`, `test-unit`, `test-integration`, `test-hardened`, `test-e2e`, `test-mutation`, `test-aws`, `aws-emulator-up`, `dev-web` y `bench`.
3. **Etapa 0, spikes**: 012 S1–S7; 011 T001, T003 y T024; 014 T002 y T003. Cada uno se cierra con un ADR en `docs/DECISIONS.md`.
4. Correr actionlint y `terraform validate`, y corregir lo que aparezca.
5. Al cerrar la Etapa 0, seguir con la Etapa 1 de `ROADMAP.md` (001 + 012 + 015).

## Recordatorios para agentes

- Las claves de firma, la clave del updater y la aprobación de releases son de una persona, nunca de un agente (NC-011.6).
- Delegá las tareas aisladas en subagentes (`verify-runner`, `Explore`, `test-breaker`, `code-reviewer`, `doc-writer`) y quedate con las conclusiones; solo vos escribís `handoff.md` y las lecciones (`CLAUDE.md`, «Delegación en subagentes»).
- Nunca enviar el email del usuario en el `User-Agent` ni en otra parte de una petición externa (`CLAUDE.md`).
- La documentación la escriben solo Haiku o Sonnet (`doc-writer`, `doc-writer-arquitectura`), nunca Opus ni Fable (Art. XVII).
- Flujo por tarea:
  1. Código con sus pruebas.
  2. Ciclo de autocorrección (`/autocorregir`): pruebas, logs y Chrome si toca la UI, hasta cero errores; máximo 5 intentos por falla. Si la solución sale mediocre, se descarta y se rehace desde cero (una vez por tarea; «Rigor, no parches» en `CLAUDE.md`).
  3. `test-breaker` intenta romperlo, y otra vez el ciclo sobre sus hallazgos.
  4. `make verify` en Docker.
  5. Aprobación de `code-reviewer`.
  6. Documentación con `doc-writer`.
  7. Entrada en `docs/PROGRESS.md`.
  8. Fallas a la tabla de este archivo y lecciones a `CLAUDE.md` (memoria viva).
- Si encontrás una ambigüedad, no la resuelvas en silencio: `/speckit-clarify` y registrala en `docs/DECISIONS.md`.
