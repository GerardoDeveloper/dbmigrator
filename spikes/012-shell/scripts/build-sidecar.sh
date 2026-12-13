#!/bin/sh
# Arma el sidecar del spike: Node oficial como externalBin + core.js + better-sqlite3 como recursos.
# Corre dentro de la imagen (scripts/dr.sh scripts/build-sidecar.sh). Salida: src-tauri/binaries y src-tauri/sidecar-dist.
# Parámetros opcionales: triple de destino (x86_64-unknown-linux-gnu) y clave de prebuild de
# better-sqlite3 (linux-x64). better-sqlite3 13.x trae los .node de las 8 plataformas dentro del paquete npm.
set -eu
case "$(uname -m)" in
  x86_64) DEF_TRIPLE=x86_64-unknown-linux-gnu; DEF_PLATFORM=linux-x64 ;;
  aarch64) DEF_TRIPLE=aarch64-unknown-linux-gnu; DEF_PLATFORM=linux-arm64 ;;
  *) echo "arquitectura no soportada: $(uname -m)" >&2; exit 1 ;;
esac
TRIPLE="${1:-$DEF_TRIPLE}"
PLATFORM="${2:-$DEF_PLATFORM}"
# SPIKE_MARKER (opcional): agrega una marca a VERSION y al final del Node empaquetado, solo para la prueba de
# reinstalación (el binario resultante deja de ser el oficial: nunca se usa fuera de ese test).
ROOT=/work
BUILD=/cache/sidecar-npm
OUT="$ROOT/src-tauri/sidecar-dist"
BIN="$ROOT/src-tauri/binaries"

mkdir -p "$BUILD" "$BIN"
cd "$BUILD"
[ -f package.json ] || npm init -y >/dev/null
# better-sqlite3 se instala con el MISMO Node 24.21.0 que se empaqueta (regla del CLAUDE.md).
npm install --no-audit --no-fund better-sqlite3 2>&1 | tail -3
node -e "const D=require('better-sqlite3');const d=new D(':memory:');console.log('better-sqlite3 OK, sqlite',d.prepare('select sqlite_version() v').get().v)"

rm -rf "$OUT" && mkdir -p "$OUT/node_modules/better-sqlite3/prebuilds"
cp "$ROOT/sidecar/core.js" "$OUT/core.js"
SRC="$BUILD/node_modules"
cp -r "$SRC/better-sqlite3/lib" "$SRC/better-sqlite3/package.json" "$OUT/node_modules/better-sqlite3/"
cp "$SRC/better-sqlite3/prebuilds/$PLATFORM.node" "$OUT/node_modules/better-sqlite3/prebuilds/"

# Node oficial (el de la imagen sale de nodejs.org con SHA-256 verificado) con sufijo de target triple.
cp "$(command -v node)" "$BIN/dbm-node-$TRIPLE"
chmod +x "$BIN/dbm-node-$TRIPLE"
if [ -n "${SPIKE_MARKER:-}" ]; then
  echo "$SPIKE_MARKER" > "$OUT/VERSION"; printf '%s' "$SPIKE_MARKER" >> "$BIN/dbm-node-$TRIPLE"
fi
du -sh "$OUT" "$BIN/dbm-node-$TRIPLE"
