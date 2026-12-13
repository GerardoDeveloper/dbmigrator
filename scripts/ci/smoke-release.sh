#!/usr/bin/env bash
# Prueba de humo después de publicar: el manifiesto responde por HTTPS, anuncia la versión
# recién subida y los checksums publicados coinciden con los locales.
set -euo pipefail
: "${BASE_URL:?falta BASE_URL}" "${VERSION:?falta VERSION}"

manifest="$(curl --fail --silent --show-error --proto '=https' --tlsv1.2 "${BASE_URL}/updater/latest.json")"
announced="$(jq -r '.version' <<<"$manifest")"
[[ "v${announced#v}" == "$VERSION" ]] || { echo "El manifiesto anuncia ${announced}, se esperaba ${VERSION}" >&2; exit 1; }

curl --fail --silent --show-error --proto '=https' "${BASE_URL}/releases/${VERSION}/SHA256SUMS" -o /tmp/remote-sums
diff -u dist/SHA256SUMS /tmp/remote-sums
echo "Prueba de humo OK para ${VERSION}"
