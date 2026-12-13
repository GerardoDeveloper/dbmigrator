#!/bin/sh
# Corre un comando dentro de la imagen dbm-spike012 con red por el proxy del entorno,
# el repo montado en /work y el caché (target/, cargo, npm, node_modules) en volúmenes de Docker.
# Uso: scripts/dr.sh <comando...>   (variables DR_EXTRA="-p 4444:4444 ..." opcionales)
set -eu
HERE="$(cd "$(dirname "$0")/.." && pwd)"
CA="${EXTRA_CA:-/root/.ccr/ca-bundle.crt}"
PROXY_ARGS=""
if [ -n "${HTTPS_PROXY:-}" ]; then
  PROXY_ARGS="-e HTTPS_PROXY -e https_proxy -e NO_PROXY -e no_proxy --network host \
    -v $CA:/usr/local/share/ca-certificates/proxy-ca.crt:ro \
    -e SSL_CERT_FILE=/usr/local/share/ca-certificates/proxy-ca.crt \
    -e CARGO_HTTP_CAINFO=/usr/local/share/ca-certificates/proxy-ca.crt \
    -e NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/proxy-ca.crt \
    -e GIT_SSL_CAINFO=/usr/local/share/ca-certificates/proxy-ca.crt"
fi
# shellcheck disable=SC2086
exec docker run --rm $PROXY_ARGS ${DR_EXTRA:-} \
  -v "$HERE":/work \
  -v "${DR_CACHE:-dbm-spike012-cache}":/cache \
  -v dbm-spike012-nm:/work/app/node_modules \
  -v dbm-spike012-npm:/root/.npm \
  -w /work "${DR_IMAGE:-dbm-spike012}" "$@"
