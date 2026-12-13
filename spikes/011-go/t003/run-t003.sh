#!/usr/bin/env bash
# Spike T003 (Linux): MySQL 5.5/5.6/5.7 y MongoDB 4.0 con los drivers Go fijados.
# Levanta cada contenedor de a uno, corre `minimos` y lo baja. Guarda
# results/t003-<motor>-<versión>.jsonl (esquema dbm-spike-t003/v1).
# Requiere Docker y Go >= 1.25. Contraseñas de prueba solo para estos contenedores.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
export SPIKE_DB_PASSWORD="spike_pw_2026"
BIN="$ROOT/bin/minimos"
PORT=13306
NAME="dbm-spike-t003"
(cd "$ROOT" && GOTOOLCHAIN="${GOTOOLCHAIN:-auto}" go build -o "$BIN" ./cmd/minimos) || exit 1
mkdir -p "$ROOT/results"

# Espera hasta 90 s a que el puerto del contenedor responda a un `minimos`.
wait_port() {
  for _ in $(seq 1 45); do
    (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && return 0
    sleep 2
  done
  return 1
}

# Genera un certificado RSA 2048 autofirmado (clave en formato PKCS#1, el que
# aceptan los MySQL 5.5/5.6 con yaSSL) para habilitar TLS en los MySQL viejos,
# cuyas imágenes oficiales no traen certificados. Directorio en $CERT_DIR.
make_certs() {
  CERT_DIR="$(mktemp -d)"; chmod 755 "$CERT_DIR"
  openssl genrsa -traditional -out "$CERT_DIR/key.pem" 2048 2>/dev/null
  openssl req -new -x509 -key "$CERT_DIR/key.pem" -sha256 -days 30 -subj "/CN=dbm-spike-mysql" -out "$CERT_DIR/cert.pem"
  chmod 644 "$CERT_DIR"/*.pem
}

# Corre un motor: run_one <mysql|mongo> <imagen> <versión> <comando extra del contenedor>
run_one() {
  local engine="$1" image="$2" ver="$3" inner="$4" out="$ROOT/results/t003-$1-$3.jsonl"
  docker rm -f "$NAME" >/dev/null 2>&1
  if [ "$engine" = mysql ]; then
    docker run -d --name "$NAME" -p "127.0.0.1:$PORT:$inner" -e MYSQL_ROOT_PASSWORD="$SPIKE_DB_PASSWORD" \
      -v "$CERT_DIR:/certs:ro" "$image" --ssl-ca=/certs/cert.pem --ssl-cert=/certs/cert.pem --ssl-key=/certs/key.pem >/dev/null
  else
    docker run -d --name "$NAME" -p "127.0.0.1:$PORT:$inner" "$image" >/dev/null
  fi
  wait_port && sleep "${READY_SLEEP:-20}"
  "$BIN" "$engine" -port "$PORT" > "$out"; echo "$engine $ver rc=$?"
  if [ "$engine" = mysql ]; then
    # Segunda pasada reactivando las suites con intercambio de clave RSA (Go >= 1.22 las apaga).
    GODEBUG="tlsrsakex=1" "$BIN" "$engine" -port "$PORT" > "${out%.jsonl}-rsakex.jsonl"; echo "$engine $ver rsakex rc=$?"
  fi
  docker rm -f "$NAME" >/dev/null 2>&1
}

main() {
  make_certs
  for v in 5.5 5.6 5.7; do run_one mysql "mysql:$v" "$v" 3306; done
  run_one mongo mongo:4.0 4.0 27017
}
main
