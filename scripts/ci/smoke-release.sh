#!/usr/bin/env bash
# Prueba de humo después de publicar: el manifiesto responde por HTTPS, anuncia la versión
# recién subida, los checksums publicados coinciden con los locales y un artefacto descargado
# coincide con su checksum. Contra AWS Emulator, exportá CURL_CA_BUNDLE con la CA del emulador
# (curl la respeta; no lee AWS_CA_BUNDLE).
set -euo pipefail

# shellcheck source=scripts/ci/aws-guard.sh
source "$(dirname "${BASH_SOURCE[0]}")/aws-guard.sh"
aws_guard_require_safe_target
: "${BASE_URL:?falta BASE_URL}" "${VERSION:?falta VERSION}"

manifest="$(curl --fail --silent --show-error --proto '=https' --tlsv1.2 "${BASE_URL}/updater/latest.json")"
announced="$(jq -r '.version' <<<"$manifest")"
[[ "v${announced#v}" == "$VERSION" ]] || { echo "El manifiesto anuncia ${announced}, se esperaba ${VERSION}" >&2; exit 1; }

curl --fail --silent --show-error --proto '=https' "${BASE_URL}/releases/${VERSION}/SHA256SUMS" -o /tmp/remote-sums
diff -u dist/SHA256SUMS /tmp/remote-sums

# Comparar la lista no prueba nada sobre los archivos: se baja el primer artefacto y se verifica.
read -r expected_hash first_artifact < /tmp/remote-sums
first_artifact="${first_artifact#./}"
curl --fail --silent --show-error --proto '=https' \
  "${BASE_URL}/releases/${VERSION}/${first_artifact}" -o /tmp/smoke-artifact
read -r actual_hash _ < <(sha256sum /tmp/smoke-artifact)
[[ "$actual_hash" == "$expected_hash" ]] || { echo "Checksum distinto en ${first_artifact}" >&2; exit 1; }
echo "Prueba de humo OK para ${VERSION}"
