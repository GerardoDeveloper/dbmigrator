# Handoff entre sesiones

> Ayuda memoria para el próximo agente. Leelo **antes** que cualquier otro archivo y actualizalo **al terminar** cada sesión: reescribí las secciones con el estado nuevo (no agregues historia; la historia va en `REVISION.md` y `docs/PROGRESS.md`). Mantenelo en una pantalla.

**Última actualización**: 2026-12-13 · **Fase del proyecto**: especificación completa y auditada; todavía no hay código.

## Objetivo

DBMigrator: app de escritorio para migrar bases de datos entre motores, con trazabilidad, verificación de integridad y protecciones para producción. Se desarrolla **completa, por etapas y sin MVP**, con todos sus motores y los cuatro lenguajes:

- **Rust**: shell de Tauri 2 y PDF.
- **TypeScript**: Node 24 en `core` y `engine`; Angular 22 para la UI.
- **Go** y **Java 25**: sidecars de drivers.

Todo en español de Argentina (`es-AR`, con voseo): UI, comentarios y documentación. El código va en inglés. La especificación sigue el formato de GitHub Spec-kit (SDD).

## Dónde me quedé

- Especificación cerrada: features 001 a 015, **constitución 1.6.2** y 99 aclaraciones (`NC-x.y`) todas resueltas.
- **Auditoría integral hecha (2026-12-13)** y aplicadas sus correcciones: detalle en `REVISION.md` (última sección) y `docs/DECISIONS.md`.
- `ROADMAP.md` reordenado por dependencias reales; MongoDB obligatorio en la Etapa 10; Etapa 11 con tareas propias.
- CI/CD corregido (ramas, `release.yml`, nightly, activación por job, `test-aws`, guarda de AWS). actionlint, zizmor, shellcheck y `terraform validate` pasan, corridos **fuera** del contenedor `dev` (todavía no existe).
- **Costo cero y validación local** (decisión del usuario): todo corre en su PC; GitHub solo versiona (rama `gerardo`) y Actions es un espejo con ~2.000 min/mes (015 FR-036, `docs/ci-cd.md`). Certificado y cuenta de AWS recién antes del primer release público.
- **Próxima etapa: la 0 de `ROADMAP.md`**. El hilo «Arrancar la Etapa 0» trabaja en `docker/`, `Makefile` y spikes.

## Archivos en uso

| Archivo | Para qué |
|---|---|
| `ESTADO-VIGENTE.md` | Lo que rige hoy, en una página. Punto de entrada |
| `.specify/memory/constitution.md` | Reglas no negociables (Arts. I–XVII), versión 1.6.2 |
| `.claude/` | Agentes (`verify-runner`, `test-breaker`, `code-reviewer`, `doc-writer*`), comando `/autocorregir` y permisos |
| `.specify/memory/supersede.md` | Índice de precedencia: qué texto viejo quedó reemplazado |
| `ROADMAP.md` | Etapas, orden y criterios de salida |
| `CLAUDE.md` | Reglas para agentes |
| `docs/DECISIONS.md` | Índice de ADRs (0002 Tauri, 0003 Java, 0004 CI/CD, 0005 enmiendas 1.6.x) y decisiones de alcance |
| `docs/PROGRESS.md` | Bitácora con la salida real de `make verify` (vacía) |
| `docs/ci-cd.md` | Workflows, controles de seguridad y puesta en marcha |
| `specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md` | Qué lenguaje va en cada componente y motor |
| `REVISION.md` | Historial de cambios a la especificación, solo para agregar al final |

**Congelados (no se editan)**: los cinco originales de `docs/` (`00-` a `04-`), `.specify/memory/anexos/` y los `research`, `implementation-details`, `contracts` y `data-model` que llevan la cabecera «Texto sin modificar». Si algo de esos archivos cambia, se registra en `supersede.md`.

## Qué cambió (última sesión)

- **Auditoría**: ≈95 hallazgos entre features, constitución, ROADMAP, `CLAUDE.md` y CI. Se aplicaron los que no cambian el objetivo.
- **Constitución 1.6.2** (parche de redacción, ADR-0016): Java/Javadoc en el Art. IX, regla de privacidad en el Art. V, precedencia aclarada.
- **Ramas**: los agentes suben a `gerardo`; Gerardo fusiona a `develop`; `master` es estable y de ahí salen los tags. CI escucha las tres.
- **Privacidad**: la regla del `User-Agent` rige para agentes y para la app (015 FR-035, T026).
- **015**: tareas nuevas T025 (FR-034), T026 (FR-035) y T027 (secretos y escáneres); T002 suma `db-up`, `docs` y `build-linux`.
- **Features 001–014**: sin MVP, sin restos de Electron, Rust-driver, `tedious` ni OCI; «Salida» por fase; tareas de MongoDB y dBase/FoxPro en 013; 001 T055–T058 para la Etapa 11.
- **CI/CD**: ver la fila 2026-12-13 de `docs/DECISIONS.md`; nuevo `scripts/ci/aws-guard.sh`, `.github/actionlint.yaml` y `.gitignore`.

## Qué falló y por qué

> Cada fila indica la **sección del proyecto** donde ocurrió la falla y el archivo afectado. Al actualizar este handoff, mantené ese formato. Si la causa de una falla se puede repetir, sumala también como lección en «Lecciones aprendidas» de `CLAUDE.md` (sin duplicar: si ya existe, sumale una vez). Si en la sesión no falló nada, escribí «Sin fallas en esta sesión» y dejá la tabla de pendientes.

| Sección del proyecto | Archivo o carpeta | Qué falló | Por qué | Qué hacer |
|---|---|---|---|---|
| CI/CD: validación de workflows | `.github/workflows/*.yml` | actionlint marcaba las etiquetas `bench` y `hyperv` | Son runners propios y no estaban declarados | Resuelto con `.github/actionlint.yaml`. Repetir actionlint y zizmor dentro del contenedor `dev` al cerrar la Etapa 0 (L-001) |
| Infraestructura (AWS) | `infra/aws/*.tf` | `terraform init` no llegaba a `registry.terraform.io` | La red del entorno del agente lo bloquea | Validado con un espejo local del provider (aws 6.75.0): válido. Repetir dentro de `dev` y versionar `.terraform.lock.hcl` en la Etapa 0 |
| CI/CD: release | `.github/workflows/release.yml` | Llamaba a CI con `uses: $/…` (ruta inválida) y los triggers usaban `main`, que no existe | Error de redacción al crear los workflows | Corregido; no queda acción |
| Permisos de agentes | `.claude/settings.json` | El modo automático bloqueó ampliar los permisos | Un agente no cambia sus propios permisos sin aprobación | Aprobado por Gerardo el 2026-12-13 y aplicado; no queda acción |
| CI/CD: release | `scripts/ci/` | Faltan `build-release.sh`, `verify-windows.ps1`, `legacy-sqlserver.ps1` y `make-updater-manifest.mjs` | Dependen del código real | Crearlos en la Etapa 1 (tabla de entradas faltantes en `docs/ci-cd.md`) |
| CI/CD: seguridad | `.github/workflows/security.yml` | CodeQL de Go, Java y Rust va a fallar mientras no haya código | No tiene activación por lenguaje | Agregar `detect` por lenguaje cuando se active en la Etapa 0 |

**Secciones sin fallas** (verificadas en la última sesión):
- Workflows: actionlint 1.7.12 y zizmor 1.33.1 sin hallazgos.
- Scripts de CI: `bash -n` y shellcheck sin hallazgos; `aws-guard.sh` probado (rechaza destino real y `localhost.evil.com`, acepta emulador y `production`).
- Terraform: `terraform validate` válido.
- Especificación: enlaces relativos de todos los `.md` resuelven (0 rotos); ningún archivo congelado modificado.

## Siguientes pasos

1. **Persona responsable (no un agente)**:
   - Aplicar `infra/aws/` con Terraform.
   - Crear los environments `production` (con revisor obligatorio) y `release-build` (con las claves de firma).
   - Reemplazar `@REEMPLAZAR-USUARIO` en `.github/CODEOWNERS`.
   - Etapa 0 sin costo: crear las claves GPG y del updater, preparar la PC con Hyper-V (SQL Server Developer/Express e ISOs de evaluación) y registrar las PCs propias como runners. El certificado Authenticode y la cuenta de AWS de `infra/aws/` se compran o abren antes del primer release público.
2. **Etapa 0, entorno**: 015 T001–T005 y T021 (AWS Emulator; confirmar CloudFront y RDS). Crea `docker/dev/Dockerfile`, `docker/compose.yaml` con sus perfiles y el `Makefile` con `verify`, `test-unit`, `test-integration`, `test-hardened`, `test-e2e`, `test-mutation`, `test-aws`, `aws-emulator-up`, `dev-web` y `bench`.
3. **Etapa 0, spikes**: 012 S1–S7; 011 T001, T003 y T024; 014 T002 y T003. Cada uno se cierra con un ADR en `docs/DECISIONS.md`.
4. Repetir actionlint, zizmor y `terraform validate` dentro del contenedor `dev` (L-001).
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
