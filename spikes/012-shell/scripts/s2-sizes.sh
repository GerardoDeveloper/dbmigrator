#!/bin/sh
# S2: tamaños del sidecar y de los bundles (corre dentro de la imagen, después de build-app.sh).
set -eu
T=/cache/target/release
echo "== binarios =="
ls -l "$T/dbm-spike-shell" | awk '{print $5, $9}'
file -b /work/src-tauri/binaries/dbm-node-x86_64-unknown-linux-gnu | cut -c1-120
ls -l /work/src-tauri/binaries/dbm-node-x86_64-unknown-linux-gnu | awk '{print $5, $9}'
echo "== node strip (informativo; cambia el hash del binario oficial) =="
cp /work/src-tauri/binaries/dbm-node-x86_64-unknown-linux-gnu /tmp/node-strip && strip --strip-all /tmp/node-strip && ls -l /tmp/node-strip | awk '{print $5, "node stripped"}'
echo "== sidecar-dist (core.js + better-sqlite3) =="
du -sb /work/src-tauri/sidecar-dist | awk '{print $1, $2}'
du -sb /work/src-tauri/sidecar-dist/node_modules/better-sqlite3/prebuilds/*.node | awk '{print $1, $2}'
echo "== bundles =="
ls -l $T/bundle/deb/*.deb $T/bundle/rpm/*.rpm $T/bundle/appimage/*.AppImage | awk '{print $5, $9}'
echo "== deb: contenido =="
dpkg -c $T/bundle/deb/*.deb | awk '{print $3, $6}' | sort -rn | head -12
dpkg -I $T/bundle/deb/*.deb | grep -E 'Depends|Installed-Size|Package'
echo "== rpm =="
rpm -qp --queryformat 'size=%{SIZE} name=%{NAME}\n' $T/bundle/rpm/*.rpm
rpm -qpR $T/bundle/rpm/*.rpm | head -12
