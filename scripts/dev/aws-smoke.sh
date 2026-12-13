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

# find_ca: imprime la ruta del CA autofirmado que escribió el emulador, o falla listando lo que hay.
find_ca() {
  local ca
  ca=$(find "$STATE_DIR" -type f \( -name '*ca*.pem' -o -name '*ca*.crt' -o -name 'ca*' \) 2>/dev/null | sort | head -1)
  if [ -z "$ca" ]; then
    echo "No encontré el CA del emulador en $STATE_DIR. Archivos presentes:" >&2
    find "$STATE_DIR" -type f 2>/dev/null >&2 || true
    return 1
  fi
  echo "$ca"
}

AWS_CA_BUNDLE=$(find_ca)
export AWS_CA_BUNDLE
echo "CA del emulador: $AWS_CA_BUNDLE"

echo "== salud"
curl -fsS --cacert "$AWS_CA_BUNDLE" "$AWS_ENDPOINT_URL/__admin/health" && echo

bucket="dbm-smoke-$(date +%s)"
echo "== S3: crear, listar y borrar $bucket"
aws s3api create-bucket --bucket "$bucket" >/dev/null
names=$(aws s3api list-buckets --query 'Buckets[].Name' --output text | tr '\t' '\n')
grep -qx "$bucket" <<< "$names" \
  || { echo "El bucket $bucket no aparece en list-buckets" >&2; exit 1; }
aws s3api delete-bucket --bucket "$bucket"
echo "prueba de humo OK"
