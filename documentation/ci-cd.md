# CI/CD de DBMigrator

> Para quién: cualquiera que toque `.github/`, `infra/` o `scripts/ci/`. Si sos junior, leé primero «Cómo fluye un cambio»; si sos senior, «Controles de seguridad» y «Puesta en marcha».

CI repite los mismos targets de `make` que corren en el PC (`make verify`, `make test-integration`, `make test-aws`, `make test-e2e`). Es un espejo: nada exige GitHub Actions para validar un cambio. Una corrida en rojo, o salteada por falta de minutos, no bloquea el trabajo si la corrida local está en verde y registrada en `documentation/PROGRESS.md` (015 FR-036).

## Cómo fluye un cambio

```
agentes ──push──► gerardo ──CI en cada push──► PR gerardo → develop
                                                │ todo verde + code-reviewer + CODEOWNERS
                                                ▼  (lo fusiona Gerardo)
                                             develop ──CI en cada push──► PR develop → master
                                                                              ▼
master (estable, predeterminada) ──► CI + Security (CodeQL x5, OSV-Scanner, Scorecard)   ·   Nightly: mutación, benchmarks, SQL Server 2008–2016
        │
tag vX.Y.Z (lo crea una persona desde master) ──► Release: CI completo → build ×4 plataformas (firmado cuando exista el certificado; ver «Firma de los builds») → SBOM + procedencia SLSA
        │
        ▼  aprobación de una persona (environment «production»)
     Publicación en S3 + CloudFront (OIDC) → prueba de humo → GitHub Release
```

Flujo de ramas: los agentes empujan **siempre** a `gerardo`; Gerardo fusiona `gerardo` → `develop`; `master` es la rama estable y predeterminada; los tags de release `v*.*.*` los crea una persona desde `master`. CI corre en los PR y en cada push a `gerardo`, `develop` y `master`. El *rollback* se dispara desde un ref de tag. Los PR de Dependabot apuntan a `develop`.

**Gerardo: fusioná `gerardo` → `develop` → `master` con regularidad** (o cambiá la rama predeterminada del repositorio). Las ramas de hilo de los agentes (`claude/*`) salen de la rama predeterminada; si `master` tiene un `CLAUDE.md` viejo, la sesión arranca con rutas y reglas viejas. Mientras tanto, el paso 0 de `CLAUDE.md` hace que cada sesión parta de `origin/gerardo`.

Reglas de costo (detalle en «Presupuesto de minutos»): el job de Windows corre solo en `develop`, `master`, tags y a mano; `integration` y `e2e-linux` no corren en el push a `gerardo` (los cubre el PR `gerardo` → `develop`); un push nuevo a `gerardo` o un PR cancela la corrida anterior de la misma rama.

### Activación por job

Los jobs de `ci.yml` no dependen de un interruptor global: cada uno se **activa según sus propias entradas** con `hashFiles(...)` (por ejemplo, el job de Go corre si existe `src/backend/drivers/go/go.mod`). El job `detect` informa `has-code` y, mientras el repositorio tenga solo la especificación, devuelve `false`; los controles de seguridad sobre los workflows (`workflows-lint`, zizmor, secretos) corren igual. Al aparecer los archivos de cada pila, su job se activa solo, sin tocar el workflow. Así, un job con entradas faltantes se saltea; nunca falla por no encontrarlas.

## Workflows

| Archivo | Cuándo corre | Qué hace |
|---|---|---|
| `ci.yml` | PR, push a `gerardo`, `develop` y `master`, cola de merge; también lo llama `release.yml` | `make verify` en Docker, que en el job `verify` incluye `check:docs` (control de documentación TSDoc, 015 T008) y falla si algún workflow menciona `SKIP_DOCS` o pisa `CI` o `GITHUB_ACTIONS`; con `SKIP_DOCS=1` en CI el control falla (NC-015.9); después, una comprobación de que `documentation/TEST_MATRIX.md` quedó regenerado (si cambió, falla con el diff), integración contra servidores endurecidos por motor (la matriz corre `make db-up`; SQLite va sin servicio; Oracle queda afuera hasta que tenga servicio en Compose), E2E Linux (`make test-e2e` corre en el servicio `test-e2e` de Compose), pruebas en Windows (fuera de Docker; solo en `develop`, `master`, tags y a mano), búsqueda de secretos con gitleaks (`.gitleaks.toml`; en `make verify` es obligatoria y mira la historia y el árbol de trabajo, y el job `secrets-scan` mira la historia), revisión de dependencias y licencias, OSV-Scanner sobre cada `package-lock.json` con `scripts/dev/osv-scan.sh`, que valida también el contrato de cada `osv-scanner.toml` (falla ante cualquier vulnerabilidad sin excepción; de `security.yml` comparte solo esa regla, ver su fila) y, en CI, baja la base de OSV (unos 220 MB) en cada corrida, porque el volumen `dbm-cache` nace vacío, análisis de los workflows con zizmor 1.33.1 fijado por *hash*, Trivy sobre el repositorio **y sobre la imagen `dev` construida**; el trabajo `scan-images` también genera el SBOM CycloneDX del repositorio y lo guarda 30 días como artefacto `sbom-repositorio`; y `make verify` corre el análisis estático de las políticas IAM de `infra/aws/` (`scripts/iamcheck`, 015 T037) |
| `security.yml` | Push a `develop` y `master`, lunes 04:17 UTC, manual | CodeQL para Actions, TS, Go, Java y Rust; OSV-Scanner (acción oficial v2.8.1 en línea, `--recursive ./`: recorre todo el repo, `spikes/` incluido, con sus propios `osv-scanner.toml`; cualquier vulnerabilidad sin excepción falla; no valida los campos de las excepciones, a diferencia de `scripts/dev/osv-scan.sh`); OpenSSF Scorecard. CodeQL y la subida de SARIF corren solo si la variable `HAS_GHAS` es `true` o el repositorio es público; si no, quedan en *skipped* y Scorecard guarda su SARIF como artefacto |
| `nightly.yml` | Domingos 03:41 UTC (semanal), manual | Mutación por lenguaje (la matriz sale de `scripts/dev/test-mutation.sh --ready`, que imprime un par `ts <capa>` por cada capa de TypeScript con archivos mutables; hoy, solo TypeScript: el job `detect` arma la salida `mutation-jobs` con un trabajo por capa; cada trabajo tiene un tope de 300 minutos, que todavía no está medido en GitHub: la duración de una capa no se conoce en el runner, y el tope solo corta una corrida colgada), benchmarks en el hardware de referencia (runner `bench`) y SQL Server 2008–2016 en VMs Hyper-V (runner `hyperv`). Los jobs de `bench` y de `hyperv` se saltean hasta que una persona defina `HAS_BENCH_RUNNER=true` y `HAS_HYPERV_RUNNER=true` |
| `release.yml` | Tag `vX.Y.Z` | Build (firmado cuando exista el certificado; hasta entonces, sin firmar), SBOM CycloneDX, procedencia, aprobación humana, publicación, prueba de humo, GitHub Release |
| `rollback.yml` | Manual, lanzado desde un ref de tag (`refs/tags/v*`; desde otro ref no corre), con aprobación | Reapunta el manifiesto del updater a una versión ya publicada. Comparte el grupo de concurrencia `release` con `release.yml`: no corren a la vez |

### Job `secrets-scan` de `ci.yml`

Corre en `ubuntu-24.04`, con tope de 10 minutos y `fetch-depth: 0` (necesita toda la historia). Tiene dos pasos:

1. `bash scripts/dev/check-gitleaksignore.sh .gitleaksignore`: falla si `.gitleaksignore` tiene una huella sin commit.
2. gitleaks v8.30.1, fijado por digest, con `docker run`, sobre la historia completa con estas opciones:

   `git --config /repo/.gitleaks.toml --redact --no-banner --exit-code 1 --ignore-gitleaks-allow -i /repo "--log-opts=--full-history --all --diff-filter=tuxdb --text --no-textconv --no-ext-diff" /repo`

Son las mismas que usa `make verify` (`scripts/dev/secrets-scan.sh`), escritas a mano en el workflow. Por qué cada una:

- `--ignore-gitleaks-allow`: un comentario `gitleaks:allow` en el código no exceptúa nada. La excepción va en `.gitleaks.toml`.
- `--exit-code 1` e `-i /repo`: falla con hallazgos y toma el `.gitleaksignore` del repositorio, no uno de la carpeta de trabajo.
- `--log-opts`: recorre todas las ramas y todos los cambios de la historia, en modo texto y sin filtros de diferencias, para que un atributo de Git no esconda el contenido.

La diferencia con `make verify`: `verify` también analiza el árbol de trabajo (archivos versionados con cambios y archivos nuevos no ignorados), y el job solo mira la historia. `test-secrets-scan.sh` comprueba que las dos opciones clave (`--ignore-gitleaks-allow` y el `--log-opts`) y el paso de `.gitleaksignore` estén en `ci.yml` y en `secrets-scan.sh`.

### Variables del repositorio

Son variables (no secretos) en Settings → Secrets and variables → Actions → Variables. Las define una persona. Ninguna es obligatoria: sin ellas, los jobs afectados se saltean.

| Variable | Qué activa | Si no está |
|---|---|---|
| `HAS_GHAS` | CodeQL y `upload-sarif` en `security.yml`, cuando el repositorio es privado y tiene GitHub Advanced Security | Se saltean (en un repositorio público corren igual) |
| `HAS_BENCH_RUNNER` | Job de benchmarks de `nightly.yml` (runner `bench`) | Se saltea |
| `HAS_HYPERV_RUNNER` | Job de SQL Server 2008–2016 de `nightly.yml` (runner `hyperv`) | Se saltea |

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
| Identidad de nube por OIDC, sin claves fijas; el rol acepta solo `repo:<org>/<repo>:environment:production` | `infra/aws/main.tf`; `scripts/iamcheck` revisa la condición en `make verify` |
| Claves de firma solo en environments protegidos (`release-build`, `production`), limitados a tags `v*.*.*` | Configuración del repositorio (ver abajo) |
| Aprobación de una persona antes de publicar (NC-011.6) | Environment `production` con revisor obligatorio |
| Los scripts de `scripts/ci/` se niegan a correr salvo que `AWS_ENDPOINT_URL` apunte a AWS Emulator o que corran en GitHub Actions bajo el environment `production` (015 T021). La guarda también rechaza `AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=true` y cualquier endpoint por servicio (`AWS_ENDPOINT_URL_<SERVICIO>`) que no apunte al emulador | `scripts/ci/aws-guard.sh` al inicio de cada script; pruebas en `scripts/ci/test-aws-guard.sh` |
| SBOM, procedencia firmada y verificación de la procedencia antes de publicar | `anchore/sbom-action`, `attest-build-provenance`, `gh attestation verify` |
| Releases inmutables: no se pisa una versión publicada. `publish-aws.sh` genera `latest.json` **antes** de subir nada, escribe cada objeto con escritura condicional (`--if-none-match '*'`), pone la marca `SHA256SUMS` al final de los artefactos y recién después actualiza el manifiesto del updater. Un reintento completa una publicación parcial (los objetos idénticos se saltean; uno distinto falla) | `scripts/ci/publish-aws.sh` |
| La política del bucket niega `PutObject` sobre `releases/*` si falta `if-none-match` | `infra/aws/main.tf`; se verifica con análisis estático de la política (`scripts/iamcheck`, en `make verify`). El emulador no evalúa IAM |
| Identificación de secretos: lista blanca por ruta **y** valor exacto (no por huella suelta); reemplaza a `.gitleaksignore` | `.gitleaks.toml` |
| Vulnerabilidades conocidas en dependencias: cualquier aviso sin excepción hace fallar; las excepciones las decide una persona en un `osv-scanner.toml` junto al lock, con `ignoreUntil` y `reason` | `scripts/dev/osv-scan.sh` en `make verify` (base sin conexión) y `security.yml` (acción de OSV) |
| Bucket privado, cifrado, versionado, solo TLS; CloudFront con OAC, HSTS y cabeceras de seguridad | `infra/aws/main.tf` |
| El rol de publicación no puede borrar objetos | Política IAM sin `s3:DeleteObject`; análisis estático en `scripts/iamcheck`, dentro de `make verify` |
| Endurecimiento del runner con auditoría de tráfico saliente | `step-security/harden-runner` (pasar a `egress-policy: block` con lista de dominios cuando haya código) |

### Cadena de suministro de npm

Las dependencias se instalan con `npm ci --ignore-scripts`: ningún paquete corre código al instalarse.
Lo hace `scripts/dev/npm-run.sh`, que usan `make verify` y `make test-unit` dentro de Docker, y también el
CI (su paso corre `make verify` en el contenedor `dev`). El script exige el lock exacto y solo ejecuta los
scripts de instalación de los paquetes listados en `scripts/dev/npm-install-scripts.allow`, con `npm rebuild`.
Un paquete con scripts que no está en esa lista genera un aviso y queda instalado sin correrlos. Hoy la lista
está vacía. Agregar un paquete exige que sin su script no funcione, y va en el mismo commit que lo suma a
`package.json`, con su porqué en un comentario del archivo.

En el host, un `npm ci` común sí corre los scripts de instalación y el `prepare` de `package.json` (`husky`,
que instala los hooks de git). Por eso se recomienda usar `make`, que pasa por el script.

`npm run test:inventory` corre dentro de `make verify` y reescribe `documentation/TEST_MATRIX.md` entre sus
marcas. Cuando cambien las pruebas, regenerá la matriz y commitéala junto con el cambio. El job `verify` de `ci.yml`
compara la tabla con lo generado y falla si quedó vieja.

## Puesta en marcha (la hace una persona)

1. **Infraestructura**: copiá `infra/aws/backend.tf.example` como `backend.tf` y `terraform.tfvars.example` como `terraform.tfvars`, completalos y corré `terraform init && terraform plan && terraform apply`. Los dos archivos completos no se suben al repositorio.
2. **Environment `production`** (Settings → Environments): revisor obligatorio (vos u otra persona), «Prevent self-review», ramas y tags permitidos solo `v*.*.*`. Variables (no secretos), con las salidas de Terraform: `AWS_RELEASE_ROLE_ARN`, `AWS_REGION`, `RELEASES_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`, `RELEASES_BASE_URL`.
3. **Environment `release-build`**: tags permitidos solo `v*.*.*`. Secretos: `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `WINDOWS_SIGNING_CONFIG` (firma en la nube con HSM, por ejemplo eSigner; nunca un `.pfx` en el repositorio) y `LINUX_GPG_PRIVATE_KEY`. `WINDOWS_SIGNING_CONFIG` se carga recién cuando se compre el certificado (ver «Firma de los builds»). **Pendiente para cuando exista `build-release.sh`**: los secretos de firma se le dan solo a un paso de firma separado, no al paso de compilación, para que el código del build nunca los vea.
4. **Reglas de las ramas `develop` y `master`** (rulesets; `master` es la predeterminada): PR obligatorio con una aprobación, revisión de CODEOWNERS, checks de `CI` obligatorios, historial lineal, commits firmados, sin *force push*. `gerardo` no tiene ruleset: es la rama de trabajo de los agentes. Reemplazá `@REEMPLAZAR-USUARIO` en `.github/CODEOWNERS`.
5. **Tags**: ruleset que solo deja crear tags `v*` a la persona responsable, siempre desde `master`.
6. **Ajustes de Actions**: solo acciones permitidas explícitamente, «Require approval for all outside collaborators», `GITHUB_TOKEN` de solo lectura por defecto.
7. **Seguridad del repositorio**: Dependabot alerts, secret scanning con *push protection* y code scanning activados.
8. **Runners propios** (`hyperv`, `bench`): efímeros (una VM nueva por job), en una red sin acceso a producción, asignados solo a este repositorio. Son PC del usuario (Windows 11 Pro trae Hyper-V); el de benchmarks necesita dos equipos en red de 1 Gbps (NC-007.9). Solo los usa `nightly.yml`. Windows ARM64 usa runners ARM64 alojados por GitHub cuando haga falta.
9. **Variables del repositorio** (ver «Variables del repositorio»): `HAS_GHAS` al contratar GitHub Advanced Security; `HAS_BENCH_RUNNER` y `HAS_HYPERV_RUNNER` cuando el runner correspondiente esté registrado.

## Firma de los builds

Hasta el primer release público, el build sale **sin firmar**. Es válido para pruebas. Los pasos de firma de `release.yml` deben correr sin certificado: si `WINDOWS_SIGNING_CONFIG` no existe, `scripts/ci/build-release.sh` omite la firma de Authenticode y deja el instalador sin firmar. Ese script todavía no existe (Etapa 1), así que esta regla es el comportamiento requerido. Las claves GPG y del updater (`gpg`, `tauri signer`) son gratuitas, y las crea una persona (NC-011.6).

Cuando se compre el certificado, una persona carga `WINDOWS_SIGNING_CONFIG` en el environment `release-build` (punto 3 de «Puesta en marcha»). El workflow no cambia. Antes del primer release público, la firma se verifica con el certificado real.

## Presupuesto de minutos (repo privado, ~2.000/mes)

El plan de GitHub da unos 2.000 minutos por mes al repositorio privado. Se gasta así:

- Cada job consume minutos según su duración. Los jobs en Windows consumen el doble.
- Los runners propios (`bench`, `hyperv`) no consumen minutos. Por eso los benchmarks y SQL Server 2008–2016 corren ahí.
- `nightly.yml` corre una vez por semana (domingo 03:41 UTC), no todos los días.
- El job de Windows solo corre en `develop`, `master`, tags y a mano. No corre en PR ni en `gerardo`.
- `integration` y `e2e-linux` no corren en el push a `gerardo`. Los cubre el PR `gerardo` → `develop`.
- Un push nuevo a `gerardo` cancela la corrida anterior. Un PR también la cancela.

**Cómo estimar**: minutos por corrida de cada job, sumados, por la cantidad de corridas esperadas en el mes. Los jobs de Windows se cuentan dobles. Antes de activar un job nuevo, anotá su duración promedio y multiplicala por sus corridas esperadas.

**Quién decide**: si el consumo mensual se acerca al límite, una persona decide qué recortar. Los agentes no disparan corridas manuales: `gh workflow run` está denegado para ellos.

## Pruebas contra AWS Emulator

Las pruebas de CI que llaman a AWS no usan una cuenta real: corren contra **AWS Emulator**, el emulador local oficial de AWS (015 FR-026 a FR-028). Cubren `publish-aws.sh` (publicación sin pisar versiones, reintento sobre una publicación parcial y el manifiesto al final), `--rollback`, `smoke-release.sh` y `terraform apply` de `infra/aws/`. La guarda de endpoint (`aws-guard.sh`) tiene sus propias pruebas en `scripts/ci/test-aws-guard.sh`.

```bash
make aws-emulator-up                          # construye y levanta el servicio aws-emulator
make test-aws                                 # publica, hace rollback, prueba de humo y terraform apply contra el emulador
export AWS_ENDPOINT_URL=https://aws-emulator:9297
export AWS_CA_BUNDLE=/emulator/ca.pem         # el CA que genera el emulador; nunca desactives TLS
# T021 confirma que el certificado vale para el nombre aws-emulator; si no, se ajusta el endpoint
```

Ojo: el emulador no evalúa las políticas de IAM como AWS. Los controles de esta página que dependen de IAM, como «el rol de publicación no puede borrar objetos», se verifican con análisis estático de la política (`scripts/iamcheck`, en `make verify`) y en la cuenta real, que comprueba una persona. El emulador no los verifica.

## Cambiar de nube

Los workflows de build no dependen de AWS. Para otra nube: reemplazá `infra/aws/` por su equivalente (bucket privado + CDN + federación OIDC), escribí `scripts/ci/publish-<nube>.sh` con el mismo orden (artefactos primero, manifiesto al final, sin pisar versiones) y cambiá en `release.yml` y `rollback.yml` el paso de credenciales (`azure/login` o `google-github-actions/auth`, también por OIDC).

## Entradas que faltan crear con el código

Los jobs se activan solos cuando aparece cada entrada (ver «Activación por job»). Hasta entonces se saltean. Cada una tiene una tarea dueña:

| Entrada | La crea | Job que se activa |
|---|---|---|
| `.nvmrc` | 001 T002 | Node, lint, tipos, pruebas TS |
| `src/backend/drivers/go/go.mod` | 011 (T015) | Go: `go vet`, `golangci-lint`, `go test`, `govulncheck` |
| `src/backend/shell/rust-toolchain.toml` | 012 | Rust: `cargo clippy`, `cargo test`, `cargo audit` |
| `documentation/docker-excepciones.md` | 015 T005 | Verificación de excepciones de Docker |
| `scripts/ci/build-release.sh` | Etapa 1 (release; 001 T038) | Build firmado de `release.yml` |
| `scripts/ci/verify-windows.ps1` | 015 T011 (su parte Windows, cuando haya un PC o runner Windows) | Pruebas en Windows de `ci.yml`; se activa con `.nvmrc`, `rust-toolchain.toml` y este script |
| `scripts/ci/legacy-sqlserver.ps1` | 015 T028 | SQL Server 2008–2016 en `nightly.yml` |
| `scripts/ci/make-updater-manifest.mjs` | 012 T021 | Manifiesto del updater en `release.yml`; `publish-aws.sh` lo exige y lo corre **antes** de subir nada (si falta, falla sin subir) |
| `make test-hardened` deja de ser un aviso de `pending.sh`, y existe `src/backend/shell/Cargo.toml` | 015 T012 a T016 (target) y 012 T001 (`Cargo.toml`) | Integración contra servidores endurecidos |
| `make test-e2e` deja de ser un aviso de `pending.sh`, y existe `src/backend/shell/Cargo.toml` | 015 T011 y T022 (target) y 012 T001 (`Cargo.toml`) | E2E Linux |

El job de Windows ya no necesita `src/backend/drivers/go/go.mod`, que es de la Etapa 3. Go se instala ahí solo si ese `go.mod` existe (ajustado 2026-12-29, tercer Analyze, TA-16 y TA-17).

Ya existen `scripts/ci/publish-aws.sh`, `scripts/ci/smoke-release.sh`, `scripts/ci/aws-guard.sh` y sus pruebas `scripts/ci/test-aws-guard.sh`.
