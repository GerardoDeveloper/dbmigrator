#!/usr/bin/env bash
# Publica un release en S3 + CloudFront.
# Orden (cada paso corre solo si el anterior terminó bien):
#   1. Genera dist/latest.json ANTES de subir nada: si falta el generador o falla, no queda ninguna subida a medias.
#   2. Sube los artefactos y el latest.json de la versión a releases/<versión>/ con escritura condicional
#      (--if-none-match '*'): nunca pisa un objeto. Si ya existe (reintento tras una falla parcial), exige que sea idéntico.
#   3. Escribe la marca releases/<versión>/SHA256SUMS («versión completa»), también condicional.
#   4. Recién ahí actualiza updater/latest.json e invalida CloudFront: ningún cliente ve un manifiesto que apunte a
#      archivos que todavía no existen.
# Reintento: volver a correrlo después de una falla en cualquier paso completa la publicación sin pisar nada. Si la marca
# ya existe con el mismo SHA256SUMS, salta las subidas y solo rehace el paso 4; con otro contenido, falla (sacá un tag nuevo).
# Nunca reintenta solo (CLAUDE.md, fallas ambiguas): una falla corta el script y la decide una persona.
# Uso:  publish-aws.sh            (publica dist/ como $VERSION)
#       publish-aws.sh --rollback (reapunta updater/latest.json a $VERSION, que ya existe completa)
set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
readonly script_dir
# shellcheck source=scripts/ci/aws-guard.sh
source "${script_dir}/aws-guard.sh"
aws_guard_require_safe_target

: "${BUCKET:?falta BUCKET}" "${DISTRIBUTION_ID:?falta DISTRIBUTION_ID}" "${VERSION:?falta VERSION}"
[[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Versión inválida: $VERSION" >&2; exit 1; }

readonly prefix="releases/${VERSION}"
readonly marker_key="${prefix}/SHA256SUMS"
readonly version_manifest_key="${prefix}/latest.json"
readonly immutable="public, max-age=31536000, immutable"
readonly manifest_tool="${script_dir}/make-updater-manifest.mjs"
work=$(mktemp -d)
readonly work
trap 'rm -rf "$work"' EXIT

# invalidate_manifest: invalida en CloudFront solo el manifiesto del updater (lo único mutable).
# Errores: corta el script (set -e) si la API rechaza la invalidación.
invalidate_manifest() {
  aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
    --paths "/updater/latest.json" >/dev/null
}

# object_exists <clave>: 0 si el objeto existe en el bucket, 1 si no (o si no se puede leer).
# Por qué alcanza: si un error de lectura lo hace parecer ausente, la escritura condicional posterior igual rechaza pisarlo.
object_exists() {
  aws s3api head-object --bucket "$BUCKET" --key "$1" >/dev/null 2>&1
}

# same_as_remote <archivo> <clave>: 0 si el objeto remoto tiene exactamente el contenido del archivo local, 1 si difiere.
# Efecto: baja el objeto a un temporal. Por qué: decidir si un objeto existente es el mismo de un intento anterior.
same_as_remote() {
  local copy="${work}/remote"
  aws s3api get-object --bucket "$BUCKET" --key "$2" "$copy" >/dev/null
  cmp -s "$1" "$copy"
}

# content_type <archivo>: imprime el tipo MIME con el que se sirve el objeto según su nombre.
content_type() {
  case "$1" in
    *.json) echo "application/json" ;;
    */SHA256SUMS | *.sig | *.asc | *.txt) echo "text/plain" ;;
    *) echo "application/octet-stream" ;;
  esac
}

# put_immutable <archivo> <clave>: sube el archivo sin pisar nunca un objeto (escritura condicional --if-none-match '*').
# Si el objeto ya existe y es idéntico (reintento), no hace nada; si difiere, falla: los releases son inmutables.
# Errores: 1 si el objeto existe con otro contenido; el de la CLI si S3 rechaza la escritura (por ejemplo, una carrera).
put_immutable() {
  local file=$1 key=$2
  if object_exists "$key"; then
    if same_as_remote "$file" "$key"; then echo "ya estaba (idéntico): ${key}"; return 0; fi
    echo "El objeto ${key} ya existe con otro contenido: los releases son inmutables, sacá un tag nuevo." >&2
    return 1
  fi
  aws s3api put-object --bucket "$BUCKET" --key "$key" --body "$file" --cache-control "$immutable" \
    --content-type "$(content_type "$file")" --if-none-match '*' >/dev/null
}

# generate_manifest: arma dist/latest.json con las firmas del updater de Tauri (NC-012.7) antes de cualquier subida.
# Errores: 1 con un mensaje si falta el generador (lo crea la Etapa 1) o si falta dist/SHA256SUMS.
generate_manifest() {
  if [[ ! -f "$manifest_tool" ]]; then
    echo "Falta scripts/ci/make-updater-manifest.mjs: lo crea la Etapa 1 (documentation/ci-cd.md, «Entradas que faltan" \
      "crear con el código»). No se subió nada." >&2
    exit 1
  fi
  [[ -f dist/SHA256SUMS ]] || { echo "Falta dist/SHA256SUMS (lo arma release.yml antes de publicar). No se subió nada." >&2; exit 1; }
  node "$manifest_tool" --dist dist --version "$VERSION" \
    --base-url "${RELEASES_BASE_URL:?falta RELEASES_BASE_URL}" --out dist/latest.json
}

# upload_artifacts: sube cada archivo de dist/ (salvo la marca y el manifiesto) a releases/<versión>/, sin pisar nada.
upload_artifacts() {
  local file
  while IFS= read -r -d '' file; do
    put_immutable "$file" "${prefix}/${file#dist/}"
  done < <(find dist -type f ! -path dist/SHA256SUMS ! -path dist/latest.json -print0 | sort -z)
}

# publish_version_manifest: sube dist/latest.json a releases/<versión>/. Si un intento anterior ya lo subió, adopta esa
# copia como la canónica (el manifiesto lleva la fecha de generación y cambia entre corridas) para que updater/ apunte a ella.
publish_version_manifest() {
  if object_exists "$version_manifest_key"; then
    aws s3api get-object --bucket "$BUCKET" --key "$version_manifest_key" dist/latest.json >/dev/null
    echo "ya estaba: ${version_manifest_key} (se usa esa copia)"
  else
    put_immutable dist/latest.json "$version_manifest_key"
  fi
}

# point_updater <archivo>: reapunta updater/latest.json (mutable, sin caché) al manifiesto dado e invalida CloudFront.
point_updater() {
  aws s3 cp "$1" "s3://${BUCKET}/updater/latest.json" --cache-control "no-store" --content-type "application/json"
  invalidate_manifest
}

# rollback: reapunta el updater a una versión anterior; exige que esa versión esté completa (marca y manifiesto).
rollback() {
  object_exists "$marker_key" || { echo "La versión ${VERSION} no está publicada completa (falta ${marker_key})." >&2; exit 1; }
  aws s3api get-object --bucket "$BUCKET" --key "$version_manifest_key" "${work}/latest.json" >/dev/null
  point_updater "${work}/latest.json"
  echo "Rollback hecho: updater/latest.json apunta a ${VERSION}"
}

# publish: publica dist/ como $VERSION en el orden del encabezado; ver ahí el comportamiento ante un reintento.
publish() {
  generate_manifest
  if object_exists "$marker_key"; then
    same_as_remote dist/SHA256SUMS "$marker_key" \
      || { echo "La versión ${VERSION} ya está publicada con otro contenido; sacá un tag nuevo." >&2; exit 1; }
    echo "La versión ${VERSION} ya estaba completa (mismo SHA256SUMS): solo se rehace updater/latest.json."
    aws s3api get-object --bucket "$BUCKET" --key "$version_manifest_key" dist/latest.json >/dev/null
  else
    upload_artifacts
    publish_version_manifest
    # La marca va última entre los objetos de la versión: con --if-none-match una carrera entre dos publicaciones falla.
    put_immutable dist/SHA256SUMS "$marker_key"
  fi
  point_updater dist/latest.json
  echo "Publicado ${VERSION}"
}

if [[ "${1:-}" == "--rollback" ]]; then rollback; else publish; fi
