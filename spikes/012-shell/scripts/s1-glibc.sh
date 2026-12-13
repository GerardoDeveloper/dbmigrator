#!/bin/sh
# S1: glibc mínimo que exige el binario del shell (objdump) y si el .deb de otro build instala y arranca acá.
# Uso: scripts/dr.sh scripts/s1-glibc.sh [ruta .deb extra a probar]
set -eu
echo "$(. /etc/os-release; echo $PRETTY_NAME) glibc $(ldd --version | head -1 | awk '{print $NF}') webkit2gtk-4.1 $(pkg-config --modversion webkit2gtk-4.1)"
B=$(ls -t /cache/target/release/dbm-spike-shell | head -1)
echo "glibc máximo requerido por $B: $(objdump -T $B | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -1)"
echo "glibc máximo requerido por Node oficial: $(objdump -T /usr/local/bin/node | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -1)"
if [ -n "${1:-}" ]; then
  dpkg -x "$1" /tmp/x && ldd /tmp/x/usr/bin/dbm-spike-shell 2>&1 | grep -E 'not found|GLIBC' | head -3 || true
  /tmp/x/usr/bin/dbm-spike-shell 2>&1 | head -2 || true
fi
