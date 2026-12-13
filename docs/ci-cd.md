# CI/CD de DBMigrator

> Para quién: cualquiera que toque `.github/`, `infra/` o `scripts/ci/`. Si sos junior, leé primero «Cómo fluye un cambio»; si sos senior, «Controles de seguridad» y «Puesta en marcha».

## Cómo fluye un cambio

```
agentes ──push──► gerardo ──CI en cada push──► PR gerardo → develop
                                                │ todo verde + code-reviewer + CODEOWNERS
                                                ▼  (lo fusiona Gerardo)
                                             develop ──CI en cada push──► PR develop → master
                                                                              ▼
master (estable, predeterminada) ──► CI + Security (CodeQL x5, OSV-Scanner, Scorecard)   ·   Nightly: mutación, benchmarks, SQL Server 2008–2016
        │
tag vX.Y.Z (lo crea una persona desde master) ──► Release: CI completo → build firmado ×4 plataformas → SBOM + procedencia SLSA
        │
        ▼  aprobación de una persona (environment «production»)
     Publicación en S3 + CloudFront (OIDC) → prueba de humo → GitHub Release
```

Flujo de ramas: los agentes empujan **siempre** a `gerardo`; Gerardo fusiona `gerardo` → `develop`; `master` es la rama estable y predeterminada; los tags de release `v*.*.*` los crea una persona desde `master`. CI corre en los PR y en cada push a `gerardo`, `develop` y `master`. El *rollback* se dispara desde un ref de tag. Los PR de Dependabot apuntan a `develop`.

### Activación por job

Los jobs de `ci.yml` no dependen de un interruptor global: cada uno se **activa según sus propias entradas** con `hashFiles(...)` (por ejemplo, el job de Go corre si existe `drivers/go/go.mod`). El job `detect` informa `has-code` y, mientras el repositorio tenga solo la especificación, devuelve `false`; los controles de seguridad sobre los workflows (`workflows-lint`, zizmor, secretos) corren igual. Al aparecer los archivos de cada pila, su job se activa solo, sin tocar el workflow. Así, un job con entradas faltantes se saltea; nunca falla por no encontrarlas.

## Workflows

| Archivo | Cuándo corre | Qué hace |
|---|---|---|
| `ci.yml` | PR, push a `gerardo`, `develop` y `master`, cola de merge; también lo llama `release.yml` | `make verify` en Docker, integración contra servidores endurecidos por motor, E2E Linux, pruebas en Windows (fuera de Docker), búsqueda de secretos, revisión de dependencias y licencias, análisis de los workflows con zizmor, Trivy |
| `security.yml` | Push a `develop` y `master`, lunes 04:17 UTC, manual | CodeQL para Actions, TS, Go, Java y Rust; OSV-Scanner; OpenSSF Scorecard |
| `nightly.yml` | Todos los días 03:41 UTC, manual | Mutación por lenguaje, benchmarks en el hardware de referencia y SQL Server 2008–2016 en VMs Hyper-V |
| `release.yml` | Tag `vX.Y.Z` | Build firmado, SBOM CycloneDX, procedencia, aprobación humana, publicación, prueba de humo, GitHub Release |
| `rollback.yml` | Manual, lanzado desde un ref de tag, con aprobación | Reapunta el manifiesto del updater a una versión ya publicada |

## Controles de seguridad

| Práctica | Dónde |
|---|---|
| Permisos del `GITHUB_TOKEN` en cero por defecto y mínimos por job | `permissions: {}` arriba de cada workflow |
| Acciones de terceros fijadas por SHA de commit completo, con la versión en un comentario | Todos los `uses:`; Dependabot las actualiza con 7 días de espera |
| `release.yml` llama a CI con la ruta estándar `./.github/workflows/ci.yml`, que usa el mismo commit que corre | `release.yml` |
| Sin credenciales persistidas tras el checkout | `persist-credentials: false` en cada `actions/checkout` |
| Sin `pull_request_target` ni expresiones `${{ }}` del evento dentro de `run:` (inyección de comandos) | Los valores pasan por `env:` y se citan en el script |
| Runners propios solo en `nightly` y solo sobre `master` | Un PR de un fork nunca llega a esas máquinas |
| Sin caché en el build de release | Evita el envenenamiento de caché entre ramas |
| Identidad de nube por OIDC, sin claves fijas; el rol acepta solo `repo:<org>/<repo>:environment:production` | `infra/aws/main.tf` |
| Claves de firma solo en environments protegidos (`release-build`, `production`), limitados a tags `v*.*.*` | Configuración del repositorio (ver abajo) |
| Aprobación de una persona antes de publicar (NC-011.6) | Environment `production` con revisor obligatorio |
| Los scripts de `scripts/ci/` se niegan a correr salvo que `AWS_ENDPOINT_URL` apunte a AWS Emulator o que corran en GitHub Actions bajo el environment `production` (015 T021) | Guarda de endpoint al inicio de cada script |
| SBOM, procedencia firmada y verificación de la procedencia antes de publicar | `anchore/sbom-action`, `attest-build-provenance`, `gh attestation verify` |
| Releases inmutables: no se pisa una versión publicada; el manifiesto se sube último | `scripts/ci/publish-aws.sh` |
| Bucket privado, cifrado, versionado, solo TLS; CloudFront con OAC, HSTS y cabeceras de seguridad | `infra/aws/main.tf` |
| El rol de publicación no puede borrar objetos | Política IAM sin `s3:DeleteObject` |
| Endurecimiento del runner con auditoría de tráfico saliente | `step-security/harden-runner` (pasar a `egress-policy: block` con lista de dominios cuando haya código) |

## Puesta en marcha (la hace una persona)

1. **Infraestructura**: copiá `infra/aws/backend.tf.example` como `backend.tf` y `terraform.tfvars.example` como `terraform.tfvars`, completalos y corré `terraform init && terraform plan && terraform apply`. Los dos archivos completos no se suben al repositorio.
2. **Environment `production`** (Settings → Environments): revisor obligatorio (vos u otra persona), «Prevent self-review», ramas y tags permitidos solo `v*.*.*`. Variables (no secretos), con las salidas de Terraform: `AWS_RELEASE_ROLE_ARN`, `AWS_REGION`, `RELEASES_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`, `RELEASES_BASE_URL`.
3. **Environment `release-build`**: tags permitidos solo `v*.*.*`. Secretos: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `WINDOWS_SIGNING_CONFIG` (preferentemente firma en la nube con HSM, como Azure Trusted Signing; nunca un `.pfx` en el repositorio) y `LINUX_GPG_PRIVATE_KEY`. **Pendiente para cuando exista `build-release.sh`**: los secretos de firma se le dan solo a un paso de firma separado, no al paso de compilación, para que el código del build nunca los vea.
4. **Reglas de las ramas `develop` y `master`** (rulesets; `master` es la predeterminada): PR obligatorio con una aprobación, revisión de CODEOWNERS, checks de `CI` obligatorios, historial lineal, commits firmados, sin *force push*. `gerardo` no tiene ruleset: es la rama de trabajo de los agentes. Reemplazá `@REEMPLAZAR-USUARIO` en `.github/CODEOWNERS`.
5. **Tags**: ruleset que solo deja crear tags `v*` a la persona responsable, siempre desde `master`.
6. **Ajustes de Actions**: solo acciones permitidas explícitamente, «Require approval for all outside collaborators», `GITHUB_TOKEN` de solo lectura por defecto.
7. **Seguridad del repositorio**: Dependabot alerts, secret scanning con *push protection* y code scanning activados.
8. **Runners propios** (`hyperv`, `bench`): efímeros (una VM nueva por job), en una red sin acceso a producción, asignados solo a este repositorio.

## Pruebas contra AWS Emulator

Las pruebas de CI que llaman a AWS no usan una cuenta real: corren contra **AWS Emulator**, el emulador local oficial de AWS (015 FR-026 a FR-028). Cubren `publish-aws.sh` (publicación sin pisar versiones y el manifiesto al final), `--rollback`, `smoke-release.sh` y `terraform apply` de `infra/aws/`.

```bash
make aws-emulator-up                          # construye y levanta el servicio aws-emulator
make test-aws                                 # publica, hace rollback, prueba de humo y terraform apply contra el emulador
export AWS_ENDPOINT_URL=https://aws-emulator:9297
export AWS_CA_BUNDLE=/emulator/ca.pem         # el CA que genera el emulador; nunca desactives TLS
# T021 confirma que el certificado vale para el nombre aws-emulator; si no, se ajusta el endpoint
```

Ojo: el emulador no evalúa las políticas de IAM como AWS. Los controles de esta página que dependen de IAM, como «el rol de publicación no puede borrar objetos», se verifican con análisis estático de la política y en la cuenta real, no con el emulador.

## Cambiar de nube

Los workflows de build no dependen de AWS. Para otra nube: reemplazá `infra/aws/` por su equivalente (bucket privado + CDN + federación OIDC), escribí `scripts/ci/publish-<nube>.sh` con el mismo orden (artefactos primero, manifiesto al final, sin pisar versiones) y cambiá en `release.yml` y `rollback.yml` el paso de credenciales (`azure/login` o `google-github-actions/auth`, también por OIDC).

## Entradas que faltan crear con el código

Los jobs se activan solos cuando aparece cada entrada (ver «Activación por job»). Hasta entonces se saltean. Cada una tiene una tarea dueña:

| Entrada | La crea | Job que se activa |
|---|---|---|
| `.nvmrc` | 001 T002 | Node, lint, tipos, pruebas TS |
| `drivers/go/go.mod` | 011 (T015) | Go: `go vet`, `golangci-lint`, `go test`, `govulncheck` |
| `src-tauri/rust-toolchain.toml` | 012 | Rust: `cargo clippy`, `cargo test`, `cargo audit` |
| `docs/docker-excepciones.md` | 015 T005 | Verificación de excepciones de Docker |
| `scripts/ci/build-release.sh` | Etapa 1 (release; 001 T038) | Build firmado de `release.yml` |
| `scripts/ci/verify-windows.ps1` | Etapa 1 | Pruebas en Windows de `ci.yml` |
| `scripts/ci/legacy-sqlserver.ps1` | Etapa 1 | SQL Server 2008–2016 en `nightly.yml` |
| `scripts/ci/make-updater-manifest.mjs` | Etapa 1 | Manifiesto del updater en `release.yml` |

Ya existen `scripts/ci/publish-aws.sh` y `scripts/ci/smoke-release.sh`.
