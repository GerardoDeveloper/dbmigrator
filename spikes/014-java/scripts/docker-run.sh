#!/usr/bin/env bash
# Corre un comando del spike dentro de eclipse-temurin:25-jdk con el repo montado.
# Uso: scripts/docker-run.sh scripts/t002-linux.sh linux-x64 11
# Variables: DOCKER_NETWORK (por defecto "none"; usá "host" para llegar a Oracle en 127.0.0.1),
#            y las ORACLE_* se pasan tal cual al contenedor si están definidas.
set -euo pipefail
SPIKE="$(cd "$(dirname "$0")/.." && pwd)"
exec docker run --rm --network "${DOCKER_NETWORK:-none}" -v "${SPIKE}:/spike" -w /spike \
  -e JAVA_TOOL_OPTIONS= -e _JAVA_OPTIONS= -e ORACLE_URL -e ORACLE_USER -e ORACLE_PASSWORD \
  eclipse-temurin:25-jdk "$@"
