#!/usr/bin/env bash
# Publica un release en S3 + CloudFront.
# Orden: primero los artefactos inmutables de la versión, al final el manifiesto del updater.
# Así ningún cliente ve un latest.json que apunte a archivos que todavía no existen.
# Uso:  publish-aws.sh            (publica dist/ como $VERSION)
#       publish-aws.sh --rollback (reapunta updater/latest.json a $VERSION, que ya existe)
set -euo pipefail

: "${BUCKET:?falta BUCKET}" "${DISTRIBUTION_ID:?falta DISTRIBUTION_ID}" "${VERSION:?falta VERSION}"
[[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Versión inválida: $VERSION" >&2; exit 1; }

readonly prefix="releases/${VERSION}"
readonly immutable="public, max-age=31536000, immutable"

invalidate_manifest() {
  aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
    --paths "/updater/latest.json" >/dev/null
}

if [[ "${1:-}" == "--rollback" ]]; then
  # El manifiesto de cada versión queda guardado junto a sus artefactos.
  aws s3api head-object --bucket "$BUCKET" --key "${prefix}/latest.json" >/dev/null
  aws s3 cp "s3://${BUCKET}/${prefix}/latest.json" "s3://${BUCKET}/updater/latest.json" \
    --cache-control "no-store" --content-type "application/json"
  invalidate_manifest
  echo "Rollback hecho: updater/latest.json apunta a ${VERSION}"
  exit 0
fi

# No se pisa una versión ya publicada: los releases son inmutables.
if aws s3api head-object --bucket "$BUCKET" --key "${prefix}/SHA256SUMS" >/dev/null 2>&1; then
  echo "La versión ${VERSION} ya está publicada; sacá un tag nuevo." >&2
  exit 1
fi

aws s3 cp dist "s3://${BUCKET}/${prefix}/" --recursive --cache-control "$immutable" \
  --exclude "latest.json"

# El manifiesto lo arma el build con las firmas del updater de Tauri (NC-012.7).
node scripts/ci/make-updater-manifest.mjs --dist dist --version "$VERSION" \
  --base-url "${RELEASES_BASE_URL:-}" --out dist/latest.json
aws s3 cp dist/latest.json "s3://${BUCKET}/${prefix}/latest.json" \
  --cache-control "$immutable" --content-type "application/json"
aws s3 cp dist/latest.json "s3://${BUCKET}/updater/latest.json" \
  --cache-control "no-store" --content-type "application/json"
invalidate_manifest
echo "Publicado ${VERSION}"
