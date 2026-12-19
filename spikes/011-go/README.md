# Spikes de la feature 011 (drivers nativos en Go)

Tareas: **T001** (TLS legacy con SQL Server), **T003** (mínimos de drivers Go) y **T024** (bombeo mixto vs. directo).
ADR: `Documentacion/adr/0011-spike-tls-sqlserver-2008r2.md`, `0012-spike-minimos-drivers-go.md`, `0013-spike-bombeo-mixto-vs-directo.md`.

## Qué hay

| Ruta | Qué es |
|---|---|
| `go.mod` | Un solo módulo, Go 1.25.0 fijado (`go-mssqldb` v1.12.0 y `pgx` v5.13.0 lo exigen). Versiones de drivers fijadas: ver `go.mod`. |
| `cmd/mssqltls/` | T001, lado Go: una conexión con `go-mssqldb`, registra TLS negociado y escribe una línea JSON. |
| `t001/node/probe.ts` | T001, lado Node: lo mismo con `tedious` 20.4.4 desde Node 24.21.0 (TypeScript «borrable», sin compilar). |
| `t001/run-t001.sh` / `run-t001.ps1` | **Los que corre la persona** contra su VM SQL Server 2008 R2 (Linux / Windows). |
| `t001/docker-mssql.sh`, `t001/validate-docker.sh` | Validación local con las imágenes Docker 2017/2019/2022/2025 (una por vez). |
| `cmd/minimos/`, `t003/run-t003.sh` | T003: MySQL 5.5/5.6/5.7 y MongoDB 4.0 en Docker con los drivers Go fijados. |
| `cmd/pumpbench/`, `internal/pump/`, `t024/` | T024: banco SQL Server → PostgreSQL (ruta mixta, directa binaria y directa texto). |
| `results/` | Salidas reales recortadas (JSONL y un resumen Markdown). Todo número de los ADR sale de acá. |

## Requisitos

- Go ≥ 1.25 (o red a `proxy.golang.org` con `GOTOOLCHAIN=auto`, que baja el toolchain solo).
- Node **24.21.0 exacto** (el del sidecar oficial) y npm.
- Docker solo para las validaciones locales.
- Nada de esto deja binarios en el repo: `bin/` y `node_modules/` están en `.gitignore`.

## T001 en la VM de SQL Server 2008 R2 (lo que tiene que correr la persona)

La contraseña **nunca** va por argumento: se pasa por variable de entorno. Se corre desde una máquina que llegue a la VM (puede ser la propia VM).

Linux:

```bash
cd spikes/011-go
export SPIKE_MSSQL_HOST=<host-o-ip-de-la-VM>   # obligatoria
export SPIKE_MSSQL_PASSWORD='<contraseña SQL>'  # obligatoria
export SPIKE_MSSQL_USER=sa SPIKE_MSSQL_PORT=1433
export SPIKE_LABEL=2008r2-sp3-win2008r2          # etiqueta libre: versión, SP y SO del servidor
# opcional: huella SHA-256 (hex) del certificado del servidor, para probar el fijado de NC-005.2
# export SPIKE_MSSQL_PIN_SHA256=<hex>
t001/run-t001.sh
```

Windows (PowerShell):

```powershell
cd spikes\011-go
$env:SPIKE_MSSQL_HOST = '<host-o-ip-de-la-VM>'
$env:SPIKE_MSSQL_PASSWORD = '<contraseña SQL>'
$env:SPIKE_MSSQL_USER = 'sa'; $env:SPIKE_MSSQL_PORT = '1433'
$env:SPIKE_LABEL = '2008r2-sp3-win2008r2'
.\t001\run-t001.ps1
```

Hay que correrlo **en Windows y en Linux** (el ADR lo pide por plataforma), y si se puede, en ARM64. Prerrequisitos que verifica el script: `go build` y `npm ci` (con red a `proxy.golang.org` y `registry.npmjs.org`) y Node 24.21.0 (avisa si no es exacto).

### Qué devolver

El archivo `spikes/011-go/results/t001-<etiqueta>-<so>-<fecha>.jsonl` que imprime el script (uno por plataforma), más estos datos a mano que el script no puede saber:

1. Versión exacta del servidor (`SELECT @@VERSION`, ya queda en el JSONL si conectó), Service Pack y SO del servidor.
2. Si el servidor tiene la actualización de TLS 1.2 instalada (sí/no) y qué protocolos tiene habilitados en el registro (`SCHANNEL\Protocols`).
3. Si el cliente (la máquina donde corrió) cambió algo de su política TLS.

### Formato del resultado (`dbm-spike-t001/v1`)

Una línea JSON por caso, idéntica para Go y Node. Campos: `schema`, `runtime` (`go`|`node`), `driver`, `case`, `runtime_version`, `os`, `arch`, `tls_min`, `godebug`, `ok`, `server_version`, `tds_version`, `tls_version`, `cipher_suite`, `error_class` (`none|tls_handshake|login|network|timeout|other`), `error`, `elapsed_ms`. No incluye contraseñas ni la cadena de conexión.

Casos que corre el script, y qué responde cada uno:

| Caso | Pregunta que responde |
|---|---|
| `go-control-noencrypt`, `node-control-noencrypt` | ¿Las credenciales y el puerto sirven? (separa un fallo de TLS de uno de login) |
| `go-default`, `node-default` | ¿Conecta sin relajar nada? (esperable: falla en 2008 R2 sin TLS 1.2) |
| `go-tlsmin10` | `tlsmin=1.0` solo |
| `go-tlsmin10-rsakex` | `tlsmin=1.0` + `GODEBUG=tlsrsakex=1` |
| `go-tlsmin10-rsakex-3des` | además `tls3des=1` |
| `go-tlsmin10-rsakex-negserial` | además `x509negativeserial=1` (certificados con serie negativa) |
| `go-tlsmin10-explicit-ciphers` | `tlsmin=1.0` + lista de suites fijada por conexión, sin `GODEBUG` (hipótesis; en Docker NO funcionó) |
| `go-tlsmin10-explicit-negserial` | lo anterior + `x509negativeserial=1` |
| `node-legacy` | `tedious` con `minVersion: 'TLSv1'` y `ciphers: 'DEFAULT@SECLEVEL=0'` (feature 005, §29.3) |

## T003 y T024 (locales, Linux + Docker)

```bash
export GOTOOLCHAIN=go1.25.0 PATH=<node-24.21.0>/bin:$PATH
t001/validate-docker.sh      # T001/T003: SQL Server 2017/2019/2022/2025 (una imagen por vez)
t003/run-t003.sh             # T003: MySQL 5.5/5.6/5.7 y MongoDB 4.0
WIDE_ROWS=1000000 LOB_ROWS=16000 RUNS=5 t024/run-t024.sh   # T024 (≈ 8 minutos)
```

Cada script baja sus contenedores al terminar (`docker rm -f`). Los de SQL Server usan ~2 GB: nunca corras dos a la vez.

## Convenciones

Código en inglés; comentarios, README y ADR en español de Argentina. Funciones con documentación (resumen, contrato, errores, efectos y porqué). Los secretos viajan solo por variables de entorno.
