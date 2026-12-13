#!/usr/bin/env bash
# Guarda de destino de AWS (015 FR-026, T021). Se carga con `source` desde los scripts que tocan AWS.
#
# Contrato: termina el proceso con código 3 salvo que se cumpla una de estas dos condiciones:
#   1. AWS_ENDPOINT_URL apunta a AWS Emulator en la máquina local o en la red de Docker
#      (localhost, 127.0.0.1 o el servicio `aws-emulator` de docker/compose.yaml), o
#   2. corre en GitHub Actions dentro del environment protegido `production`
#      (GITHUB_ACTIONS=true y DBM_DEPLOY_ENVIRONMENT=production, que fijan release.yml y rollback.yml).
# Por qué: las pruebas y los agentes nunca deben tocar una cuenta real. Es una red de seguridad,
# no el límite de seguridad: el límite real es la confianza OIDC atada al environment `production`
# (infra/aws/main.tf), que exige un revisor humano.

aws_guard_require_safe_target() {
  local endpoint="${AWS_ENDPOINT_URL:-}"
  if [[ "$endpoint" =~ ^https?://(localhost|127\.0\.0\.1|aws-emulator)(:[0-9]+)?(/.*)?$ ]]; then
    return 0
  fi
  if [[ "${GITHUB_ACTIONS:-}" == "true" && "${DBM_DEPLOY_ENVIRONMENT:-}" == "production" ]]; then
    return 0
  fi
  echo "Destino de AWS no permitido: usá AWS Emulator (make test-aws) o el environment production de GitHub Actions." >&2
  exit 3
}
