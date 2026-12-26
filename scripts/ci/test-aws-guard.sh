#!/usr/bin/env bash
# Prueba de scripts/ci/aws-guard.sh (015 FR-026): cada caso corre la guarda con un entorno limpio y compara el código de
# salida (0 permitido, 3 rechazado). No llama a AWS ni al emulador.
# Salida: 0 si todos los casos se comportan como se espera; 1 y el detalle si alguno no.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
guard="$here/aws-guard.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failures=0
readonly EMU=https://127.0.0.1:9297

# expect <nombre> <código esperado> [VAR=valor...]: corre la guarda con solo esas variables (más HOME y PATH) y compara.
expect() {
  local name=$1 want=$2 code=0; shift 2
  env -i PATH="$PATH" HOME="$tmp/home" "$@" bash -c 'source "$1" && aws_guard_require_safe_target' _ "$guard" \
    >/dev/null 2>&1 || code=$?
  if [ "$code" -ne "$want" ]; then echo "FALLA: caso '$name' dio $code, se esperaba $want" >&2; failures=$((failures + 1)); fi
}

mkdir -p "$tmp/home/.aws"
printf '[default]\nignore_configured_endpoint_urls = true\n' > "$tmp/ignore.config"
printf '[default]\nregion = us-east-1\n' > "$tmp/ok.config"

expect emulador 0 AWS_ENDPOINT_URL="$EMU"
expect servicio-compose 0 AWS_ENDPOINT_URL=https://aws-emulator:9297
expect localhost 0 AWS_ENDPOINT_URL=http://localhost:9297/
expect sin-endpoint 3
expect aws-real 3 AWS_ENDPOINT_URL=https://s3.amazonaws.com
expect sufijo-engañoso 3 AWS_ENDPOINT_URL=https://127.0.0.1.evil.example
expect produccion-en-actions 0 GITHUB_ACTIONS=true DBM_DEPLOY_ENVIRONMENT=production
expect produccion-fuera-de-actions 3 DBM_DEPLOY_ENVIRONMENT=production
expect ignorar-endpoints 3 AWS_ENDPOINT_URL="$EMU" AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=true
expect ignorar-endpoints-mayusculas 3 AWS_ENDPOINT_URL="$EMU" AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=TRUE
expect no-ignorar-endpoints 0 AWS_ENDPOINT_URL="$EMU" AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=false
expect servicio-s3-real 3 AWS_ENDPOINT_URL="$EMU" AWS_ENDPOINT_URL_S3=https://s3.amazonaws.com
expect servicio-sts-emulador 0 AWS_ENDPOINT_URL="$EMU" AWS_ENDPOINT_URL_STS="$EMU"
expect servicio-vacio 0 AWS_ENDPOINT_URL="$EMU" AWS_ENDPOINT_URL_S3=
expect config-ignora 3 AWS_ENDPOINT_URL="$EMU" AWS_CONFIG_FILE="$tmp/ignore.config"
expect config-normal 0 AWS_ENDPOINT_URL="$EMU" AWS_CONFIG_FILE="$tmp/ok.config"
cp "$tmp/ignore.config" "$tmp/home/.aws/config"
expect config-del-home-ignora 3 AWS_ENDPOINT_URL="$EMU"

if [ "$failures" -ne 0 ]; then echo "test-aws-guard: $failures caso(s) fallaron" >&2; exit 1; fi
echo "test-aws-guard: todos los casos se comportan como se espera"
