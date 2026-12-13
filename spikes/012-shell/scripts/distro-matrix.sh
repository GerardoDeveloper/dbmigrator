#!/bin/sh
# S1: instala el paquete (deb o rpm) en otras distribuciones y mide arranque + latido bajo Xvfb.
# Pensado para correr donde SÍ haya acceso a los repositorios de la distro (acá deb.debian.org y los espejos
# de Fedora están bloqueados por el proxy: queda como pendiente de persona).
# Requisito: haber compilado con la imagen de glibc más viejo (BASE=ubuntu:22.04, ver README) y exportado los
# paquetes: scripts/export-packages.sh <volumen de caché> -> ./dist/
# Uso: scripts/distro-matrix.sh [imagen ...]   (por defecto: ubuntu:22.04 ubuntu:24.04 debian:12 debian:13 fedora:latest)
set -eu
HERE="$(cd "$(dirname "$0")/.." && pwd)"
IMAGES="${*:-ubuntu:22.04 ubuntu:24.04 debian:12 debian:13 fedora:latest}"
mkdir -p "$HERE/results"
for IMG in $IMAGES; do
  SAFE=$(echo "$IMG" | tr ':/' '__')
  case "$IMG" in
    fedora*) PREP='dnf install -y webkit2gtk4.1 gtk3 xorg-x11-server-Xvfb dbus-daemon dbus-x11 python3 procps-ng pkgconf-pkg-config'; PKG=$(ls "$HERE"/dist/*.rpm | head -1) ;;
    *) PREP='apt-get update && apt-get install -y --no-install-recommends libwebkit2gtk-4.1-0 libgtk-3-0 xvfb dbus dbus-x11 python3 procps pkg-config ca-certificates'; PKG=$(ls "$HERE"/dist/*.deb | head -1) ;;
  esac
  echo "=== $IMG"
  # shellcheck disable=SC2086
  docker run --rm --privileged --network host -e HTTPS_PROXY -e https_proxy -e NO_PROXY -e no_proxy \
    -v "$HERE/scripts":/work/scripts:ro -v "$HERE/dist":/dist:ro -w /work "$IMG" \
    sh -c "$PREP && sh /work/scripts/s1-startup.sh 10 /dist/$(basename "$PKG")" 2>&1 | tee "$HERE/results/s1-distro-$SAFE.txt" | tail -14
done
