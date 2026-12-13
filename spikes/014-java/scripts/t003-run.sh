#!/usr/bin/env bash
# T003 (014): compila y corre la prueba de aislamiento de dos ojdbc (JDK 25 en el PATH).
# Uso: scripts/t003-run.sh            -> solo aislamiento (sin base)
#      ORACLE_URL=... ORACLE_USER=... ORACLE_PASSWORD=... scripts/t003-run.sh --with-db
set -euo pipefail
cd "$(dirname "$0")/.."
RUNNER="$(ls jars/tools/junit-platform-console-standalone-*.jar)"
OUT=build/t003; rm -rf "$OUT"; mkdir -p "$OUT" results
javac --release 25 -d "$OUT" -cp "$RUNNER" $(find src -name '*.java' ! -name 'LoadDrivers.java')
SEL=(--select-class dbm.spike.OjdbcIsolationTest)
[[ "${1:-}" == "--with-db" ]] && SEL=(--select-class dbm.spike.OracleConnectionTest)
java -Djar.ojdbc19="$(ls jars/ojdbc-19/ojdbc8-*.jar)" -Djar.ojdbc23="$(ls jars/ojdbc-23/ojdbc11-*.jar)" \
  -Djar.hsqldb="$(ls jars/drivers/hsqldb-*.jar)" \
  -jar "$RUNNER" execute --class-path "$OUT" --disable-banner --details=tree "${SEL[@]}"
