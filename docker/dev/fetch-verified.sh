#!/bin/sh
# Descarga una URL por https y verifica su SHA-256 antes de entregarla.
# Uso: fetch-verified.sh <url> <sha256> <destino>
# Falla (código 1) si el hash no coincide: el archivo no se conserva. Por qué: FR-014 exige toolchains fijados por hash.
set -eu
[ "$#" -eq 3 ] || { echo "Uso: fetch-verified.sh <url> <sha256> <destino>" >&2; exit 2; }
url=$1; sha=$2; dest=$3
curl -fsSL --proto =https --tlsv1.2 --retry 3 -o "$dest" "$url"
if ! echo "$sha  $dest" | sha256sum -c - >/dev/null 2>&1; then
  echo "SHA-256 no coincide para $url (esperado $sha, obtenido $(sha256sum "$dest" | cut -d' ' -f1))" >&2
  rm -f "$dest"
  exit 1
fi
