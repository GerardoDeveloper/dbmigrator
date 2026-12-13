#!/usr/bin/env bash
# Spike T024 (Linux): ruta MIXTA (Go lee -> marcos por stdout -> Node/TS escribe)
# frente a bombeo DIRECTO (Go lee y escribe con pgx COPY), SQL Server -> PostgreSQL.
#
# Levanta SQL Server 2019 (sustituto de 2008: ver limitaciones en el ADR-0013) y
# PostgreSQL 16 en Docker, de a uno cada servicio, siembra dos tablas, corre las
# rutas intercaladas y baja los contenedores al terminar.
#
# Variables opcionales: WIDE_ROWS (200000), LOB_ROWS (6000), RUNS (5).
# Requiere: Docker, Go >= 1.25, Node 24.21.0 en el PATH.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
WIDE_ROWS="${WIDE_ROWS:-200000}"; LOB_ROWS="${LOB_ROWS:-6000}"; RUNS="${RUNS:-5}"
export SPIKE_MSSQL_HOST=127.0.0.1 SPIKE_MSSQL_PORT=14330 SPIKE_MSSQL_USER=sa
export SPIKE_MSSQL_PASSWORD="${SPIKE_MSSQL_PASSWORD:-Spike_Passw0rd!2026}"
export SPIKE_PG_URL="postgres://postgres:spike_pw@127.0.0.1:15432/postgres?sslmode=disable"
OUT="$ROOT/results/t024-runs.jsonl"
BIN="$ROOT/bin/pumpbench"

# Baja ambos contenedores; se llama siempre al salir.
cleanup() {
  docker rm -f dbm-spike-pg >/dev/null 2>&1 || true
  "$ROOT/t001/docker-mssql.sh" down || true
}
trap cleanup EXIT

# Levanta PostgreSQL 16 con ajustes que evitan medir el disco (solo para el banco).
start_pg() {
  docker rm -f dbm-spike-pg >/dev/null 2>&1 || true
  docker run -d --name dbm-spike-pg -p 127.0.0.1:15432:5432 -e POSTGRES_PASSWORD=spike_pw postgres:16 \
    -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_wal_size=8GB -c shared_buffers=512MB >/dev/null
  for _ in $(seq 1 30); do docker exec dbm-spike-pg pg_isready -U postgres >/dev/null 2>&1 && return 0; sleep 1; done
  return 1
}

main() {
  (cd "$ROOT" && GOTOOLCHAIN="${GOTOOLCHAIN:-auto}" go build -o "$BIN" ./cmd/pumpbench)
  (cd "$HERE/node" && npm ci --ignore-scripts --no-audit --no-fund >/dev/null)
  start_pg
  "$ROOT/t001/docker-mssql.sh" up 2019 modern
  mkdir -p "$ROOT/results"; : > "$OUT"
  "$BIN" seed -table spike_wide -rows "$WIDE_ROWS"
  "$BIN" seed -table spike_lobs -rows "$LOB_ROWS"
  (cd "$HERE/node" && node bench.ts --pumpbench "$BIN" --out "$OUT" --runs "$RUNS" --tables spike_wide:44,spike_lobs:5)
  (cd "$HERE/node" && node summarize.ts "$OUT")
}
main
