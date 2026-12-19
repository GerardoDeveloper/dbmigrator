#!/bin/sh
# S3: compila el shell mínimo, corre 100 ciclos por variante matando el shell con SIGKILL y cuenta huérfanos.
# Corre dentro de la imagen con init real (para que los zombis se reapen):
#   DR_EXTRA=--init scripts/dr.sh scripts/s3-run.sh [ciclos]
# Requiere el driver Go ya compilado en s3-orphans/bin/s3-driver (host: `go build`, ver README).
set -eu
CYCLES="${1:-100}"
cd /work/s3-orphans
export DBM_NODE_BIN="$(command -v node)"   # el shell limpia el entorno del hijo: necesita ruta absoluta
export CARGO_TARGET_DIR=/cache/target-aux
cargo build --release 2>&1 | tail -1
SHELL_BIN=/cache/target-aux/release/s3-shell
ARGS="--shell $SHELL_BIN --sidecar-dir /work/s3-orphans/sidecar --driver /work/s3-orphans/bin/s3-driver"
echo "# node $(node --version), $(uname -r), $(. /etc/os-release; echo $PRETTY_NAME), $(nproc) núcleos"
mkdir -p /work/results/s3-cycles
# Cada corrida guarda una línea JSON por ciclo en results/s3-cycles/<nombre>.jsonl y muestra solo el resumen.
run() {
  NAME=$(echo "$*" | sed 's/--cycles [0-9]*//; s/--variant //; s/--//g; s/  */-/g; s/-$//')
  echo "## $*"
  node s3-cycles.mjs $ARGS "$@" > "/work/results/s3-cycles/$NAME.jsonl" || true
  tail -1 "/work/results/s3-cycles/$NAME.jsonl"
}
run --variant base --cycles "$CYCLES"
run --variant base --cycles "$CYCLES" --kill core
run --variant core-hung --cycles "$CYCLES"
run --variant core-hung --cycles 20 --no-pdeathsig
run --variant engine-hung --cycles 20
run --variant engine-hung-watchdog --cycles "$CYCLES"
