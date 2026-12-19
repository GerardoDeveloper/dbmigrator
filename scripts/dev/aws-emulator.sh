#!/usr/bin/env bash
# Maneja AWS Emulator en el anfitrión (015 T021): `up` lo levanta y `test` corre la prueba de humo y lo baja.
# Uso: aws-emulator.sh <up|test>
# Seguridad: fuerza AWS_ENDPOINT_URL al emulador y pasa por scripts/ci/aws-guard.sh; las credenciales de AWS del anfitrión
# no se reenvían (compose fija credenciales ficticias). Nunca toca una cuenta real.
# Salida: 0 si todo anda; distinto de cero si el emulador no levanta (por ejemplo, RPM sin fijar) o falla la prueba.
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)" || exit 1

export AWS_ENDPOINT_URL="https://127.0.0.1:9297"
# shellcheck source=../ci/aws-guard.sh
source scripts/ci/aws-guard.sh
aws_guard_require_safe_target

compose=(docker compose -f docker/compose.yaml --profile test-integration)

# up_emulator: construye (si hace falta) y levanta solo el servicio aws-emulator, esperando a que esté sano.
up_emulator() {
  "${compose[@]}" up -d --build --wait aws-emulator
}

# smoke_test: corre scripts/dev/aws-smoke.sh con la CLI de AWS dentro de un contenedor que comparte la red del emulador.
smoke_test() {
  "${compose[@]}" run --rm --no-deps aws-cli /work/scripts/dev/aws-smoke.sh
}

# stop_emulator: baja el emulador y descarta su estado (vive en memoria; FR-027).
stop_emulator() {
  "${compose[@]}" rm -sf -v aws-emulator >/dev/null 2>&1 || true
  # El volumen guarda el CA y la configuración del emulador: se borra para que la próxima corrida no use un CA viejo.
  docker volume rm dbmigrator_aws-emulator-state >/dev/null 2>&1 || true
}

case "${1:-}" in
  up) up_emulator; echo "AWS Emulator escucha en $AWS_ENDPOINT_URL (solo 127.0.0.1)" ;;
  test)
    trap stop_emulator EXIT
    up_emulator
    smoke_test ;;
  *) echo "Uso: aws-emulator.sh <up|test>" >&2; exit 2 ;;
esac
