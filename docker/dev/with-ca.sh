#!/bin/sh
# Corre un comando confiando en la CA del proxy solo mientras dura (secreto de build opcional `extra_ca`).
# Sin secreto (por ejemplo en CI) o con un secreto vacío, corre el comando tal cual: ese caso se decide por `-s` y no
# necesita update-ca-certificates.
# Uso: with-ca.sh <comando> [args...]
# Efecto: copia la CA a /usr/local/share/ca-certificates y la quita al terminar; nunca queda en la imagen.
# Errores: si update-ca-certificates falla al agregar la CA, corta con un mensaje (antes se tragaba el error y el comando
# fallaba después con un TLS oscuro); si falla al quitarla, sale con 1 aunque el comando haya andado, porque la CA quedaría
# en el almacén de la imagen.
set -eu
CA_SRC=/run/secrets/extra_ca
CA_DST=/usr/local/share/ca-certificates/proxy-ca.crt

# remove_ca: quita la CA del proxy y regenera el almacén. Corre en el trap EXIT; si falla, fuerza el código de salida 1.
remove_ca() {
  rm -f "$CA_DST"
  if ! update-ca-certificates --fresh >/dev/null 2>&1; then
    echo "with-ca.sh: no pude quitar la CA del proxy del almacén (update-ca-certificates --fresh); la imagen no es válida" >&2
    exit 1
  fi
}

if [ -s "$CA_SRC" ]; then
  command -v update-ca-certificates >/dev/null \
    || { echo "with-ca.sh: falta update-ca-certificates (paquete ca-certificates) para usar la CA del proxy" >&2; exit 1; }
  cp "$CA_SRC" "$CA_DST"
  trap remove_ca EXIT
  if ! update-ca-certificates >/dev/null 2>&1; then
    echo "with-ca.sh: update-ca-certificates no pudo agregar la CA del proxy ($CA_SRC); revisá que sea un PEM válido" >&2
    exit 1
  fi
  export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
  export CARGO_HTTP_CAINFO="$SSL_CERT_FILE" NODE_EXTRA_CA_CERTS="$CA_SRC" GIT_SSL_CAINFO="$SSL_CERT_FILE"
fi
"$@"
