#!/usr/bin/env bash
# Spike T001 (Linux): corre el binario Go (go-mssqldb) y el script TS (tedious,
# Node 24.21.0) contra UN servidor SQL Server y guarda el resultado en JSONL.
#
# Requisitos: Go >= 1.25 (o GOTOOLCHAIN=auto con red a proxy.golang.org),
# Node 24.21.0 exacto y npm. No hace falta Docker.
#
# Variables de entorno (la contraseña NUNCA va por argumento):
#   SPIKE_MSSQL_HOST       host o IP del servidor              (obligatoria)
#   SPIKE_MSSQL_PASSWORD   contraseña del usuario SQL          (obligatoria)
#   SPIKE_MSSQL_PORT       puerto, por defecto 1433
#   SPIKE_MSSQL_USER       usuario, por defecto sa
#   SPIKE_LABEL            etiqueta del servidor, p. ej. 2008r2-sp3-win2008r2
#   SPIKE_MSSQL_PIN_SHA256 huella SHA-256 (hex) del certificado, opcional (solo Go)
# Salida: results/t001-<etiqueta>-<so>-<fecha UTC>.jsonl (una línea por caso).
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
: "${SPIKE_MSSQL_HOST:?falta SPIKE_MSSQL_HOST}"
: "${SPIKE_MSSQL_PASSWORD:?falta SPIKE_MSSQL_PASSWORD}"
export SPIKE_MSSQL_PASSWORD
PORT="${SPIKE_MSSQL_PORT:-1433}"
USER_NAME="${SPIKE_MSSQL_USER:-sa}"
LABEL="${SPIKE_LABEL:-unlabeled}"
PIN="${SPIKE_MSSQL_PIN_SHA256:-}"
OUT="$ROOT/results/t001-$LABEL-linux-$(date -u +%Y%m%dT%H%M%SZ).jsonl"
GOBIN_PATH="$ROOT/bin/mssqltls"
mkdir -p "$ROOT/results" "$ROOT/bin"

# Compila el binario Go y prepara tedious (npm ci respeta package-lock.json).
build_all() {
  (cd "$ROOT" && GOTOOLCHAIN="${GOTOOLCHAIN:-auto}" go build -o "$GOBIN_PATH" ./cmd/mssqltls) || return 1
  (cd "$HERE/node" && npm ci --ignore-scripts --no-audit --no-fund >/dev/null) || return 1
}

# Corre un caso Go: run_go <caso> <tlsmin> <encrypt> <GODEBUG> [ciphers: default|explicit]
run_go() {
  GODEBUG="$4" "$GOBIN_PATH" -case "$1" -host "$SPIKE_MSSQL_HOST" -port "$PORT" -user "$USER_NAME" \
    -tlsmin "$2" -encrypt "$3" -pin "$PIN" -ciphers "${5:-default}" >> "$OUT" || true
}

# Corre un caso Node: run_node <caso> [flags de probe.ts]
run_node() {
  local name="$1"; shift
  node "$HERE/node/probe.ts" --case "$name" --host "$SPIKE_MSSQL_HOST" --port "$PORT" --user "$USER_NAME" "$@" >> "$OUT" || true
}

main() {
  node -e 'if (process.version !== "v24.21.0") { console.error("AVISO: Node " + process.version + " distinto de v24.21.0 (el sidecar oficial)"); }'
  build_all || { echo "falló la preparación (go build / npm ci)" >&2; exit 1; }
  run_go go-control-noencrypt   1.2 false ""
  run_go go-default             1.2 true  ""
  run_go go-tlsmin10            1.0 true  ""
  run_go go-tlsmin10-rsakex     1.0 true  "tlsrsakex=1"
  run_go go-tlsmin10-rsakex-3des 1.0 true "tlsrsakex=1,tls3des=1"
  run_go go-tlsmin10-rsakex-negserial 1.0 true "tlsrsakex=1,x509negativeserial=1"
  run_go go-tlsmin10-explicit-ciphers 1.0 true "" explicit
  run_go go-tlsmin10-explicit-negserial 1.0 true "x509negativeserial=1" explicit
  run_node node-control-noencrypt --no-encrypt
  run_node node-default
  run_node node-legacy --legacy
  echo "Resultado: $OUT ($(wc -l < "$OUT") líneas). Devolvé ese archivo."
}
main
