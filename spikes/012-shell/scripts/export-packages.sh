#!/bin/sh
# Copia los paquetes y la AppImage del volumen de caché de Docker a ./dist/ (ignorado por git).
# Uso: scripts/export-packages.sh [volumen]   (por defecto dbm-spike012-cache; para el build de 22.04: dbm-spike012-cache-jammy)
set -eu
HERE="$(cd "$(dirname "$0")/.." && pwd)"
VOL="${1:-dbm-spike012-cache}"
mkdir -p "$HERE/dist"
docker run --rm -v "$VOL":/cache -v "$HERE/dist":/out alpine sh -c 'cp /cache/target/release/bundle/deb/*.deb /cache/target/release/bundle/rpm/*.rpm /out/ 2>/dev/null; cp /cache/target/release/bundle/appimage/*.AppImage /out/ 2>/dev/null; ls -l /out'
