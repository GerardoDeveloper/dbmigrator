#!/usr/bin/env bash
# Prueba de humo de AWS Emulator (015 T021, FR-026/FR-027). Corre DENTRO del contenedor `aws-cli`, que comparte la red del emulador.
# Chequea: 1) salud en /__admin/health con el CA del emulador (AWS_CA_BUNDLE, nunca sin verificar TLS) y 2) crear, listar y
# borrar un bucket S3 con la CLI. La fidelidad completa (publish, rollback, terraform apply) es 015 T021, fuera de este alcance.
# Salida: 0 si todo pasa; 1 con el motivo si algo falla.
set -euo pipefail

STATE_DIR=/home/emulator/.aws/emulator
# El destino tiene que ser el emulador: misma guarda que usan los scripts de publicación.
# shellcheck source=../ci/aws-guard.sh
source /work/scripts/ci/aws-guard.sh
aws_guard_require_safe_target

# Nombre exacto del CA autofirmado que escribe el emulador en su directorio de estado (documentation/ci-cd.md, «AWS Emulator»).
readonly CA_NAME=ca.pem

# find_ca: imprime la ruta del CA del emulador. Exige exactamente un archivo llamado $CA_NAME bajo $STATE_DIR: con cero o
# con varios no adivina (podría elegir un certificado que no es el del emulador) y falla listando lo que hay.
find_ca() {
  local matches=()
  mapfile -t matches < <(find "$STATE_DIR" -type f -name "$CA_NAME" 2>/dev/null | sort)
  if [ "${#matches[@]}" -ne 1 ]; then
    echo "Esperaba exactamente un $CA_NAME en $STATE_DIR y hay ${#matches[@]}. Archivos presentes:" >&2
    find "$STATE_DIR" -type f >&2 2>/dev/null || echo "  (no se puede leer $STATE_DIR)" >&2
    return 1
  fi
  echo "${matches[0]}"
}

AWS_CA_BUNDLE=$(find_ca)
export AWS_CA_BUNDLE
echo "CA del emulador: $AWS_CA_BUNDLE"

echo "== salud"
# Sin `&& echo`: con set -e, una falla dentro de una lista && no corta el script; así curl fallido sí lo corta.
curl -fsS --cacert "$AWS_CA_BUNDLE" "$AWS_ENDPOINT_URL/__admin/health"
echo

bucket="dbm-smoke-$(date +%s)"
echo "== S3: crear, listar y borrar $bucket"
aws s3api create-bucket --bucket "$bucket" >/dev/null
names=$(aws s3api list-buckets --query 'Buckets[].Name' --output text | tr '\t' '\n')
grep -qx "$bucket" <<< "$names" \
  || { echo "El bucket $bucket no aparece en list-buckets" >&2; exit 1; }
aws s3api delete-bucket --bucket "$bucket"
echo "prueba de humo OK"
