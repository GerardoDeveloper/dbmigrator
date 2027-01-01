# Docker en DBMigrator

**Para quién**: quien corre o cambia el entorno de desarrollo y de pruebas.
**Qué supone**: saber qué es un contenedor, una imagen y un volumen.

Todo se desarrolla y se prueba dentro de Docker. Por qué: los toolchains quedan fijados por versión y *hash*, e iguales en tu PC y en CI. Las versiones salen de `docker/dev/tools.lock`.

La fuente de esta página es [`docker/compose.yaml`](../docker/compose.yaml), [`docker/dev/Dockerfile`](../docker/dev/Dockerfile) y el `Makefile`. Lo que **no** corre en Docker está en [excepciones de Docker](docker-excepciones.md).

## Cómo funciona el `Makefile`

Fuera del contenedor, la mayoría de los targets se reenvían a `docker compose -f docker/compose.yaml run --rm dev make <target>`. Adentro (`DBM_IN_CONTAINER=1`) corren directo.

Algunos corren en tu máquina porque necesitan Docker: `db-up`, `aws-emulator-up`, `test-aws` y `test-legacy-sqlserver` (este es para Windows con Hyper-V y está pendiente).

## Servicios y perfiles

El proyecto de compose se llama `dbmigrator`.

| Servicio | Perfil | Qué es | Qué target lo usa |
|---|---|---|---|
| `dev` | `dev` | Imagen `dbmigrator-dev:local`, comando `bash` | `verify`, `speckit-init`, `test-unit`, `test-integration`, `test-hardened`, `test-mutation`, `test-tla`, `bench`, `docs`, `build-linux`, `build-windows`, `dev`, `dev-web`, `dev-gallery` |
| `test-e2e` | `test-e2e` | Imagen `dbmigrator-e2e:local`: `dev` más Chromium fijado; `/dev/shm` de 1 GB | `test-e2e`, `test-e2e-web` |
| `test-unit`, `test-integration`, `test-hardened`, `docs`, `build-linux` | el mismo nombre | La imagen `dev` con el comando `make <perfil>` | Ninguno: el `Makefile` usa `dev` |
| `postgres` (17), `mysql` (8.4), `mariadb` (11.4), `sqlserver` (2022) | `test-integration`, `test-hardened` | Motores de prueba, fijados por *digest* | `db-up` |
| `aws-emulator` | `test-integration`, `test-hardened` | AWS Emulator, construido desde `docker/aws-emulator/` | `aws-emulator-up`, `test-aws` |
| `aws-cli` | `test-integration`, `test-hardened` | CLI de AWS, en la red del emulador | `test-aws` |

Targets que hoy fallan a propósito: `test-hardened`, `test-e2e`, `dev`, `build-linux`, `build-windows` y `test-legacy-sqlserver`. El mensaje dice qué tarea los habilita. `test-mutation` corre para TypeScript (el valor por defecto de `LANG_TARGET`) y falla solo con `LANG_TARGET=go`, `java` o `rust`, cada uno con su tarea. `docs` corre `check:docs` (TSDoc).

Los motores usan hoy la configuración por defecto de cada imagen. La configuración endurecida (TLS, mínimo privilegio, auditoría) llega con 015 T012 a T016.

## Puertos

Todos se publican **solo en `127.0.0.1`**.

| Puerto | Servicio | Cuándo |
|---|---|---|
| 4200 | Angular (`dev`) | Con `make dev-web` o `make dev-gallery` |
| 15432 | PostgreSQL | Después de `make db-up` |
| 13306 | MySQL | Ídem |
| 13307 | MariaDB | Ídem |
| 11433 | SQL Server | Ídem |
| 9297 | AWS Emulator | Con el emulador levantado |

## Volúmenes

| Volumen | Qué guarda |
|---|---|
| `dbm-cache` (montado en `/cache`) | Cachés de npm, cargo, Go y el `target` de Rust, plugins de Terraform y la base sin conexión de OSV-Scanner (`/cache/osv-scanner`, unos 220 MB) |
| `aws-emulator-state` | Credenciales ficticias y CA del emulador |

El repositorio se monta en `/work`. Compose no declara volúmenes para los datos de los motores.

## Red

Los servicios comparten la red privada `dbm-test` y se ven por nombre (`postgres`, `mysql`, `mariadb`, `sqlserver`, `aws-emulator`). No está declarada como `internal`.

Las credenciales de las bases son de prueba. Se cambian con `DBM_TEST_PASSWORD`. No uses una contraseña real.

## Usuario y permisos

- Los contenedores que corren código del repositorio usan `DBM_UID:DBM_GID`. El `Makefile` pasa tu uid y gid, así los archivos generados no quedan de `root`. Sin `make`, el valor por defecto es `1000:1000`.
- Esos contenedores corren con `cap_drop: ALL` y `no-new-privileges`.
- Los motores usan `no-new-privileges`. El emulador suma `cap_drop: ALL`, uid 1000 y 2 GiB de memoria.
- Chromium corre sin su sandbox: ver [excepciones](docker-excepciones.md#casos-parciales-corren-en-docker-con-salvedades).

## Dev Container

`.devcontainer/devcontainer.json` construye la misma imagen para tu editor. No entra en la red `dbm-test` ni define las variables de las bases de compose. Usa un volumen `dbm-cache` propio. No se probó para esta guía.

## Comandos útiles

```bash
make db-up                                                    # levanta los cuatro motores y espera a que estén sanos
docker compose -f docker/compose.yaml logs <servicio>         # logs de un servicio
docker compose -f docker/compose.yaml --profile test-integration down   # baja los motores
```

No agregues `-v` al `down` salvo que quieras borrar también las cachés.

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| El build falla al bajar herramientas detrás de un proxy | Definí `HTTPS_PROXY` y `NO_PROXY`. Si el proxy usa su propia CA, `DBM_EXTRA_CA_FILE=<ruta al .pem>` (dentro del build, como secreto). Con algunos proxies hace falta `DBM_BUILD_NETWORK=host`. |
| `make verify` falla en OSV-Scanner sin haber tocado dependencias | Sin red, OSV-Scanner no puede actualizar su base y falla a propósito (no da verde sin analizar). Con red, revisá la tabla del aviso. Si la base de `/cache/osv-scanner` está dañada, borrala y corré de nuevo. Ver [`scripts/README.md`](../scripts/README.md). |
| `make verify` dice que falta gitleaks u osv-scanner | La imagen `dev` no está al día: reconstruila. Las versiones y hashes salen de `docker/dev/tools.lock` (`GITLEAKS_VERSION`, `OSV_SCANNER_VERSION`). |
| `make test-aws` falla al construir | El RPM del emulador no está fijado. Lo completa una persona: [`docker/aws-emulator/README.md`](../docker/aws-emulator/README.md). |
| `docker compose --profile test-integration up` falla | Ese perfil incluye `aws-emulator`. Para las bases, usá `make db-up`. |
| Las pruebas de integración no ven las bases | Levantalas antes con `make db-up`. |
| Puerto 4200 ocupado | `dev-web` y `dev-gallery` no corren a la vez. |
| `No space left on device` | `docker system df` y `df -h /`. Borrá solo tus contenedores y volúmenes (L-008). |
| Un binario de Linux no arranca en una distribución vieja (`GLIBC_... not found`) | Compilalo dentro de `dev` (Ubuntu 22.04), no en tu máquina (L-002). |

Más sobre la prueba en navegador: [guía de pruebas](pruebas.md#prueba-web-en-chromium). Más sobre CI: [CI/CD](ci-cd.md).
