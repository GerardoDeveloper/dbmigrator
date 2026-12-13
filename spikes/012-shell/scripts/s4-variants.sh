#!/bin/sh
# S4: controles con compilaciones debug (el inspector SÍ debe existir: prueba que la sonda es sensible)
# y con la variante de capacidades que permite escuchar eventos (emitir sigue denegado).
# Corre dentro de la imagen: scripts/dr.sh scripts/s4-variants.sh
set -eu
export PATH="/cache/cargo/bin:$PATH" DISPLAY=:99
Xvfb :99 -screen 0 1280x800x24 >/dev/null 2>&1 &
sleep 1
cd /work/src-tauri
run() {  # $1=etiqueta  $2=exe
  echo "== $1 =="
  DBM_NODE_BIN=/usr/local/bin/node DBM_CORE_JS=/work/sidecar-dist-none dbus-run-session -- sh -c "
    tauri-driver --port 4444 >/dev/null 2>&1 &
    sleep 2; node /work/scripts/s4-variants.mjs $2; pkill tauri-driver" 2>&1 | grep -v dbus-daemon
}
/work/app/node_modules/.bin/tauri build --debug --no-bundle 2>&1 | grep -E 'Finished|error' || true
run "debug, capacidad mínima (inspector esperado: true)" /cache/target/debug/dbm-spike-shell
/work/app/node_modules/.bin/tauri build --debug --no-bundle --config '{"app":{"security":{"capabilities":["main-events"]}}}' 2>&1 | grep -E 'Finished|error' || true
run "debug, variante con core:event:allow-listen (listen OK, emit denegado esperado)" /cache/target/debug/dbm-spike-shell
