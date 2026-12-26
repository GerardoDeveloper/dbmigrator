#!/bin/sh
# S6: compila la app del updater (v0.0.1 y v0.0.2) con una clave de firma DE PRUEBA generada acá mismo.
# La clave privada vive solo en /tmp de este contenedor (--rm la descarta al salir). Nunca se usa ni se toca
# la clave real del proyecto: esa es de una persona (ADR-0010).
# Corre dentro de la imagen base (necesita red por el proxy para bajar crates y herramientas del AppImage):
#   scripts/dr.sh scripts/s6-build-updater.sh
# Salida en /cache/s6-artifacts/{v0.0.1,v0.0.2}/ (instaladores y .sig), bin/ (binarios sueltos) y pubkey.
set -eu
export CARGO_TARGET_DIR=/cache/target-s6 LDAI_RUNTIME_FILE=/cache/runtime-x86_64 XDG_CACHE_HOME=/cache/xdg
OUT=/cache/s6-artifacts
TAURI=/work/app/node_modules/.bin/tauri
cd /work/s6-updater/src-tauri
# Reutiliza (con enlaces duros, sin copiar bytes) las dependencias ya compiladas del shell del spike.
if [ ! -d /cache/target-s6/release ]; then
  mkdir -p /cache/target-s6/release
  for d in $(ls /cache/target/release | grep -v '^bundle$'); do cp -al "/cache/target/release/$d" /cache/target-s6/release/; done
fi
mkdir -p "$OUT/bin" binaries
$TAURI signer generate --ci -w /tmp/s6-test.key >/tmp/s6-signer.txt 2>&1 || { cat /tmp/s6-signer.txt; exit 1; }
PUB=$(cat /tmp/s6-test.key.pub)
echo "$PUB" > "$OUT/pubkey"
export TAURI_SIGNING_PRIVATE_KEY="$(cat /tmp/s6-test.key)" TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""

# Crea el «sidecar» de juguete y la marca de versión que se empaquetan (se reemplazan con la actualización).
mark() {
  printf '#!/bin/sh\necho "dbm-fake-node sidecar %s"\n' "$1" > binaries/dbm-fake-node-x86_64-unknown-linux-gnu
  chmod +x binaries/dbm-fake-node-x86_64-unknown-linux-gnu
  echo "marker-$1" > marker.txt
}
# Compila los paquetes de una versión y los deja en $OUT/v<ver>.
bundle() {
  VER=$1
  mark "$VER"
  CFG="{\"version\":\"$VER\",\"plugins\":{\"updater\":{\"pubkey\":\"$PUB\"}}}"
  $TAURI build --bundles deb,rpm,appimage --config "$CFG" 2>&1 | grep -E "Finished|Bundling|Signing|error|Error|warning: unused" | head -20
  mkdir -p "$OUT/v$VER"
  cp /cache/target-s6/release/bundle/deb/*.deb /cache/target-s6/release/bundle/deb/*.deb.sig \
     /cache/target-s6/release/bundle/rpm/*.rpm /cache/target-s6/release/bundle/rpm/*.rpm.sig \
     /cache/target-s6/release/bundle/appimage/*.AppImage /cache/target-s6/release/bundle/appimage/*.AppImage.sig "$OUT/v$VER/"
  rm -rf /cache/target-s6/release/bundle
  ls -l "$OUT/v$VER"
}
bundle 0.0.2
bundle 0.0.1
# Binarios sueltos para las pruebas de TLS: uno por pila (rustls con verificador de la plataforma y native-tls/OpenSSL).
CFG="{\"version\":\"0.0.1\",\"plugins\":{\"updater\":{\"pubkey\":\"$PUB\"}}}"
mark 0.0.1
TAURI_CONFIG="$CFG" cargo build --release 2>&1 | tail -1
cp /cache/target-s6/release/dbm-s6-updater "$OUT/bin/updater-rustls"
TAURI_CONFIG="$CFG" cargo build --release --no-default-features --features tls-native 2>&1 | tail -1
cp /cache/target-s6/release/dbm-s6-updater "$OUT/bin/updater-native-tls"
ls -l "$OUT/bin"; du -sh /cache/target-s6 "$OUT"
rm -f /tmp/s6-test.key /tmp/s6-test.key.pub   # clave de prueba descartada
