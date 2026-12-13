#!/bin/sh
# S1: `cargo check` del shell para los targets de Windows (x64 y ARM64) desde Linux. NO ejecuta nada:
# solo prueba que el código Rust (incluida la sonda de WebView2) compila contra esos targets.
# Corre dentro de la imagen: scripts/dr.sh scripts/s1-windows-check.sh
# Necesita llvm-rc: se instala con apt (acá, por https vía el proxy del entorno).
set -eu
sed -i "s#http://archive.ubuntu.com#https://archive.ubuntu.com#; s#http://security.ubuntu.com#https://security.ubuntu.com#" /etc/apt/sources.list.d/ubuntu.sources
cp /usr/local/share/ca-certificates/proxy-ca.crt /tmp/ca.crt 2>/dev/null && chmod 644 /tmp/ca.crt
APT="-o Acquire::https::CaInfo=/tmp/ca.crt"
apt-get $APT update >/dev/null 2>&1; apt-get $APT install -y --no-install-recommends llvm clang lld >/dev/null 2>&1
ln -sf "$(ls /usr/bin/llvm-rc-* | head -1)" /usr/local/bin/llvm-rc
rustup target add x86_64-pc-windows-msvc aarch64-pc-windows-msvc 2>&1 | tail -1
cd /work/src-tauri
for T in x86_64-pc-windows-msvc aarch64-pc-windows-msvc; do
  touch "binaries/dbm-node-$T.exe"   # el build.rs exige que exista el externalBin; es un archivo vacío solo para el check
  echo "== cargo check --target $T"
  CARGO_TARGET_DIR=/cache/target-win cargo check --target "$T" 2>&1 | grep -E "^(error|warning)|Finished|-->" | head -8
  rm -f "binaries/dbm-node-$T.exe"
done
