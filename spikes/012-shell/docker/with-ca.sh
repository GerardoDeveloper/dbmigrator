#!/bin/sh
# Ejecuta un comando con la CA del proxy confiada solo mientras dura.
# Si no hay secreto `extra_ca` (por ejemplo en CI) corre el comando tal cual.
# Uso: with-ca.sh <comando> [args...]
set -eu
CA_SRC=/run/secrets/extra_ca
CA_DST=/usr/local/share/ca-certificates/proxy-ca.crt
if [ -f "$CA_SRC" ]; then
  cp "$CA_SRC" "$CA_DST"
  update-ca-certificates >/dev/null 2>&1 || true
  export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
  export CARGO_HTTP_CAINFO="$SSL_CERT_FILE" NODE_EXTRA_CA_CERTS="$CA_SRC"
  trap 'rm -f "$CA_DST"; update-ca-certificates --fresh >/dev/null 2>&1 || true' EXIT
fi
"$@"
