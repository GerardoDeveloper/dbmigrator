#!/bin/sh
# S1/SC-004: «máquina limpia»: una imagen Ubuntu pelada instala el .deb solo con lo que declara el paquete
# (Depends) y arranca bajo Xvfb. Mide el arranque (corre scripts/s1-startup.sh dentro).
# Uso: scripts/clean-machine.sh <imagen> [paquete.deb en ./dist]      ej.: scripts/clean-machine.sh ubuntu:22.04
# Si hay HTTPS_PROXY (este entorno), pasa apt a https y confía la CA del proxy solo dentro del contenedor.
set -eu
HERE="$(cd "$(dirname "$0")/.." && pwd)"
IMG="${1:?imagen}"; PKG="${2:-$(ls "$HERE"/dist/*.deb | head -1 | xargs basename)}"
CA="${EXTRA_CA:-/root/.ccr/ca-bundle.crt}"
PROXY=""; PREP=":"
if [ -n "${HTTPS_PROXY:-}" ]; then
  PROXY="--network host -e HTTPS_PROXY -e https_proxy -v $CA:/tmp/ca.crt:ro"
  PREP='for f in /etc/apt/sources.list /etc/apt/sources.list.d/ubuntu.sources; do [ -f $f ] && sed -i "s#http://archive.ubuntu.com#https://archive.ubuntu.com#; s#http://security.ubuntu.com#https://security.ubuntu.com#" $f; done; printf "Acquire::https::CaInfo \"/tmp/ca.crt\";\n" > /etc/apt/apt.conf.d/99ca'
fi
# shellcheck disable=SC2086
docker run --rm --privileged $PROXY -v "$HERE/scripts":/work/scripts:ro -v "$HERE/dist":/dist:ro "$IMG" sh -c "
  $PREP
  apt-get update >/dev/null 2>&1
  . /etc/os-release; echo \"imagen limpia: \$PRETTY_NAME\"
  command -v node >/dev/null && echo 'ATENCIÓN: hay node en la imagen' || echo 'sin Node del sistema (el sidecar trae el suyo)'
  apt-get install -y --no-install-recommends /dist/$PKG xvfb dbus dbus-x11 python3 procps >/tmp/apt.log 2>&1 || { tail -5 /tmp/apt.log; exit 1; }
  echo \"instalado: \$(dpkg-query -W -f='\${Package} \${Version}' db-migrator-spike) con dependencias: \$(dpkg-query -W -f='\${Depends}' db-migrator-spike)\"
  sh /work/scripts/s1-startup.sh 10 /dist/$PKG
"
