#!/bin/sh
# S2: con el .deb instalado, el Node empaquetado carga better-sqlite3 (ruta real de instalación) y
# la AppImage lleva (o no) WebKitGTK adentro. Corre dentro de la imagen.
set -eu
dpkg -i "$(ls /cache/target/release/bundle/deb/*.deb | head -1)" >/dev/null 2>&1 || true
echo "== sidecar instalado (/usr/bin/dbm-node + recursos)"
timeout 3 /usr/bin/dbm-node /usr/lib/DBMigratorSpike/sidecar/core.js </dev/zero | head -2
echo "== dbm-node no depende de libs fuera de glibc/libstdc++:"
ldd /usr/bin/dbm-node | awk '{print $1}' | tr '\n' ' '; echo
echo "== AppImage: ¿lleva WebKitGTK adentro?"
cd /tmp && rm -rf squashfs-root && "$(ls /cache/target/release/bundle/appimage/*.AppImage | head -1)" --appimage-extract >/dev/null 2>&1
find squashfs-root -name 'libwebkit2gtk-4.1*' | head -3
du -sh squashfs-root | awk '{print "AppImage extraída:", $1}'
echo "== runtime de AppImage usado"; sha256sum /cache/runtime-x86_64 | awk '{print $1}'
