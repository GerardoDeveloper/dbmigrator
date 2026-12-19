#!/usr/bin/env bash
# Guarda de destino de AWS (015 FR-026, T021). Se carga con `source` desde los scripts que tocan AWS.
#
# Contrato: termina el proceso con código 3 salvo que se cumpla una de estas dos condiciones:
#   1. Todos los endpoints que la CLI y los SDK de AWS pueden usar apuntan a AWS Emulator en la máquina local o en la red
#      de Docker (localhost, 127.0.0.1 o el servicio `aws-emulator` de docker/compose.yaml):
#        - AWS_ENDPOINT_URL está definido y apunta al emulador;
#        - cada AWS_ENDPOINT_URL_<SERVICIO> definido (tienen prioridad sobre el global) también apunta al emulador;
#        - nada pide ignorar los endpoints configurados: ni AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=true ni
#          `ignore_configured_endpoint_urls = true` en el archivo de configuración (AWS_CONFIG_FILE o ~/.aws/config).
#      El `endpoint_url` de un perfil del archivo de configuración no puede saltear la guarda: según la precedencia de la
#      CLI, las variables de entorno le ganan. Lo único que no se puede controlar desde acá es un `--endpoint-url` explícito
#      en la línea de comandos: los scripts del repo no lo usan y code-reviewer lo rechaza.
#   2. Corre en GitHub Actions dentro del environment protegido `production`
#      (GITHUB_ACTIONS=true y DBM_DEPLOY_ENVIRONMENT=production, que fijan release.yml y rollback.yml).
# Por qué: las pruebas y los agentes nunca deben tocar una cuenta real. Es una red de seguridad,
# no el límite de seguridad: el límite real es la confianza OIDC atada al environment `production`
# (infra/aws/main.tf), que exige un revisor humano. Prueba: scripts/ci/test-aws-guard.sh.

# aws_guard_is_emulator <url>: 0 si la URL apunta a AWS Emulator (localhost, 127.0.0.1 o aws-emulator), 1 si no.
aws_guard_is_emulator() {
  [[ "$1" =~ ^https?://(localhost|127\.0\.0\.1|aws-emulator)(:[0-9]+)?(/.*)?$ ]]
}

# aws_guard_bypass_reason: imprime por qué la configuración saltearía los endpoints del emulador; nada si no hay motivo.
# Lee AWS_IGNORE_CONFIGURED_ENDPOINT_URLS, cada AWS_ENDPOINT_URL_<SERVICIO> y el archivo de configuración de la CLI.
aws_guard_bypass_reason() {
  local name config="${AWS_CONFIG_FILE:-${HOME:-/nonexistent}/.aws/config}"
  if [[ "${AWS_IGNORE_CONFIGURED_ENDPOINT_URLS:-}" =~ ^[Tt][Rr][Uu][Ee]$ ]]; then
    echo "AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=true haría que la CLI ignore el endpoint del emulador"
    return 0
  fi
  if [[ -f "$config" ]] && grep -Eiq '^[[:space:]]*ignore_configured_endpoint_urls[[:space:]]*=[[:space:]]*true' "$config"; then
    echo "${config} tiene ignore_configured_endpoint_urls = true"
    return 0
  fi
  while IFS= read -r name; do
    [[ -n "${!name}" ]] || continue
    aws_guard_is_emulator "${!name}" || { echo "${name} apunta fuera del emulador"; return 0; }
  done < <(compgen -e | grep -E '^AWS_ENDPOINT_URL_[A-Z0-9_]+$' || true)
}

# aws_guard_require_safe_target: aplica el contrato del encabezado. Retorna 0 si el destino es seguro; si no, sale con 3.
aws_guard_require_safe_target() {
  local reason
  if [[ "${GITHUB_ACTIONS:-}" == "true" && "${DBM_DEPLOY_ENVIRONMENT:-}" == "production" ]]; then
    return 0
  fi
  if aws_guard_is_emulator "${AWS_ENDPOINT_URL:-}"; then
    reason=$(aws_guard_bypass_reason)
    [[ -z "$reason" ]] && return 0
    echo "Destino de AWS no permitido: ${reason}." >&2
  fi
  echo "Destino de AWS no permitido: usá AWS Emulator (make test-aws) o el environment production de GitHub Actions." >&2
  exit 3
}
