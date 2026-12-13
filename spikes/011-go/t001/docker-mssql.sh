#!/usr/bin/env bash
# Levanta UN contenedor SQL Server de prueba para el spike T001 (Linux).
#
# Uso:  t001/docker-mssql.sh up <2017|2019|2022|2025> <modern|legacy-tls10|legacy-tls11>
#       t001/docker-mssql.sh down
#
# - modern:        configuración por defecto de la imagen.
# - legacy-tls11:  igual pero TLS 1.1.
# - legacy-tls10:  fuerza TLS 1.0 y la suite RSA-kex AES128-SHA (sustituto
#                  imperfecto de un 2008 R2: solo prueba la pila TLS del cliente,
#                  NO el motor 2008). Usa mssql.conf [network] tlsprotocols/tlsciphers.
# Exporta el puerto 14330 en 127.0.0.1. Contraseña de prueba solo para este contenedor.
set -euo pipefail

NAME="dbm-spike-mssql"
PORT="14330"
SA_PASSWORD="${SPIKE_MSSQL_PASSWORD:-Spike_Passw0rd!2026}"
CONF_DIR="$(mktemp -d)"

# Escribe mssql.conf para el modo pedido en $CONF_DIR (legacy-tls10 o legacy-tls11).
write_conf() {
  local proto="${1#legacy-tls}"   # 10 -> 1.0, 11 -> 1.1
  printf '[network]\ntlsprotocols = 1.%s\ntlsciphers = AES128-SHA\nforceencryption = 1\n' "${proto#1}" > "$CONF_DIR/mssql.conf"
}

# Espera hasta 120 s a que el motor avise «ready for client connections».
# Se lee el log y no se usa sqlcmd: en modo legacy-tls10 sqlcmd (TLS >= 1.2) no conecta.
wait_ready() {
  for _ in $(seq 1 60); do
    if docker logs "$NAME" 2>&1 | grep -q "ready for client connections"; then
      return 0
    fi
    sleep 2
  done
  echo "SQL Server no quedó listo" >&2; docker logs --tail 20 "$NAME" >&2; return 1
}

case "${1:-}" in
  up)
    MOUNT=()
    if [ "${3:-modern}" != "modern" ]; then
      write_conf "${3}"
      chmod 644 "$CONF_DIR/mssql.conf"; chmod 755 "$CONF_DIR"
      MOUNT=(-v "$CONF_DIR/mssql.conf:/var/opt/mssql/mssql.conf:ro")
    fi
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker run -d --name "$NAME" -p "127.0.0.1:$PORT:1433" \
      -e ACCEPT_EULA=Y -e "MSSQL_SA_PASSWORD=$SA_PASSWORD" -e MSSQL_MEMORY_LIMIT_MB=1536 \
      "${MOUNT[@]}" \
      "mcr.microsoft.com/mssql/server:${2:-2019}-latest" >/dev/null
    wait_ready ;;
  down) docker rm -f "$NAME" >/dev/null 2>&1 || true ;;
  *) echo "uso: $0 up <versión> <modern|legacy-tls10|legacy-tls11> | down" >&2; exit 2 ;;
esac
