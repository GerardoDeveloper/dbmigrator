#!/usr/bin/env bash
# Valida T001/T003 en Linux contra las imágenes SQL Server que SÍ existen
# (2017, 2019, 2022, 2025), de a UNA por vez (cada una usa ~2 GB de RAM), y baja
# el contenedor al terminar cada una. Guarda un JSONL por servidor en results/.
# Requiere: Docker, Go >= 1.25, Node 24.21.0 en el PATH.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export SPIKE_MSSQL_HOST=127.0.0.1 SPIKE_MSSQL_PORT=14330
export SPIKE_MSSQL_PASSWORD="${SPIKE_MSSQL_PASSWORD:-Spike_Passw0rd!2026}"

# Servidores a probar: <versión>:<modo>
TARGETS=(2017:modern 2017:legacy-tls10 2017:legacy-tls11 2019:modern 2019:legacy-tls10 2022:modern 2025:modern)

for t in "${TARGETS[@]}"; do
  ver="${t%%:*}"; mode="${t##*:}"
  echo "== SQL Server $ver ($mode)"
  if "$HERE/docker-mssql.sh" up "$ver" "$mode"; then
    SPIKE_LABEL="docker$ver-$mode" "$HERE/run-t001.sh"
  else
    echo "no arrancó $ver/$mode" >&2
  fi
  "$HERE/docker-mssql.sh" down
done
