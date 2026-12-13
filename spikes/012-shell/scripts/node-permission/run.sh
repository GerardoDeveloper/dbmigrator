#!/bin/sh
# S4: evalúa `node --permission` (Node 24.21.0) para el proceso engine. Corre dentro de la imagen.
# Uso: scripts/dr.sh scripts/node-permission/run.sh
set -eu
D=/work/scripts/node-permission
export PROBE_SQLITE_DIR=/cache/sidecar-npm
ESC=/var/tmp/native-escape-probe.db
BASE="--permission --allow-fs-read=$D --allow-fs-read=$PROBE_SQLITE_DIR"
echo "node $(node --version)"

# $1 = etiqueta, resto = banderas extra
run() {
  label="$1"; shift
  rm -f "$ESC"
  echo "--- $label"
  # shellcheck disable=SC2086
  node $BASE "$@" $D/engine-probe.js 2>/dev/null
  if [ -f "$ESC" ]; then echo ">>> archivo creado FUERA de las listas por el addon nativo: $ESC"; else echo ">>> sin archivo nativo fuera de las listas"; fi
  rm -f "$ESC"
}
run "A: lectura de la carpeta del script y del módulo (sin worker, sin hijos, sin addons)"
run "B: A + --allow-worker" --allow-worker
run "C: B + --allow-addons (better-sqlite3)" --allow-worker --allow-addons
run "D: C + --allow-child-process (engine lanza drivers)" --allow-worker --allow-addons --allow-child-process
run "E: D + --allow-fs-write=/tmp" --allow-fs-write=/tmp --allow-worker --allow-addons --allow-child-process
