#!/bin/sh
# Corre un comando confiando en la CA del proxy solo mientras dura (secreto de build opcional `extra_ca`).
# Sin secreto (por ejemplo en CI) o con un secreto vacío, corre el comando tal cual.
# Uso: with-ca.sh <comando> [args...]
# Efecto: copia la CA a /usr/local/share/ca-certificates y la quita al terminar; nunca queda en la imagen.
set -eu
CA_SRC=/run/secrets/extra_ca
CA_DST=/usr/local/share/ca-certificates/proxy-ca.crt
if [ -s "$CA_SRC" ]; then
  cp "$CA_SRC" "$CA_DST"
  update-ca-certificates >/dev/null 2>&1 || true
  export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
  export CARGO_HTTP_CAINFO="$SSL_CERT_FILE" NODE_EXTRA_CA_CERTS="$CA_SRC" GIT_SSL_CAINFO="$SSL_CERT_FILE"
  trap 'rm -f "$CA_DST"; update-ca-certificates --fresh >/dev/null 2>&1 || true' EXIT
fi
"$@"
