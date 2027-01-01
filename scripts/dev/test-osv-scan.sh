#!/usr/bin/env bash
# Prueba de scripts/dev/osv-scan.sh (015 T027): una dependencia con una vulnerabilidad conocida sembrada en un lock de
# prueba hace fallar OSV-Scanner; la versión corregida pasa (control positivo); una excepción vigente pasa y una vencida
# falla; una excepción fuera del contrato (clave no permitida) falla; sin base, sin permiso de escritura sobre ella, sin red
# para actualizarla (aun con una base vieja en caché), sin la herramienta o con un lock ausente falla con su mensaje. Corre en `make verify`.
# Determinista: usa una base local de ejemplo con un aviso inventado (DBM-TEST-0001) sobre un paquete inventado
# (dbm-fixture-vulnerable); no depende de qué vulnerabilidades existan hoy ni de la red. Las fechas de las excepciones son
# 2000 y 2999, lejos de cualquier reloj real.
# Salida: 0 si todos los casos se comportan como se espera; 1 si alguno no.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
scan=$here/osv-scan.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0

# Base de ejemplo con el formato que OSV-Scanner guarda al bajarla: <carpeta>/osv-scalibr/<ecosistema>/all.zip con un JSON
# OSV por aviso. Vulnerable: dbm-fixture-vulnerable < 1.0.1.
db=$tmp/db
mkdir -p "$db/osv-scalibr/npm"
python3 -I - "$db/osv-scalibr/npm/all.zip" <<'PY'
import json, sys, zipfile
advisory = {
    "schema_version": "1.6.0", "id": "DBM-TEST-0001", "modified": "2026-01-01T00:00:00Z",
    "summary": "Aviso inventado para la prueba de osv-scan.sh",
    "affected": [{"package": {"ecosystem": "npm", "name": "dbm-fixture-vulnerable"},
                  "ranges": [{"type": "SEMVER", "events": [{"introduced": "0"}, {"fixed": "1.0.1"}]}]}],
    "database_specific": {"severity": "MODERATE"},
}
with zipfile.ZipFile(sys.argv[1], "w") as z:
    z.writestr("DBM-TEST-0001.json", json.dumps(advisory))
PY

# lock <carpeta> <versión>: escribe un package-lock.json (v3) con dbm-fixture-vulnerable en esa versión.
# Parámetros: $1 carpeta (se crea si falta), $2 versión del paquete. Retorno: el de mkdir y cat (0 salvo error de disco).
# Efectos: escribe $1/package-lock.json. Sin él, los casos no tendrían un lock que analizar.
lock() {
  mkdir -p "$1"
  cat > "$1/package-lock.json" <<JSON
{"name":"fixture","version":"0.0.0","lockfileVersion":3,"requires":true,"packages":{
 "":{"name":"fixture","version":"0.0.0","devDependencies":{"dbm-fixture-vulnerable":"$2"}},
 "node_modules/dbm-fixture-vulnerable":{"version":"$2","dev":true}}}
JSON
}

# expect <nombre> <código esperado> <texto esperado> <comando...>: corre el comando y compara código y mensaje.
# Parámetros: $1 nombre del caso, $2 código de salida esperado, $3 texto que debe aparecer en la salida combinada, y el
# comando a correr. Retorno: ninguno (la función siempre vuelve 0). Efectos: suma 1 a `fails` si el caso no se
# comporta como se espera y escribe «ok» o «FALLA» en stdout. Por qué no corta en el primer fallo: así se ven todos.
expect() {
  local name=$1 code=$2 text=$3 out rc; shift 3
  out=$("$@" 2>&1); rc=$?
  if [ "$rc" -ne "$code" ] || ! grep -qF -- "$text" <<< "$out"; then
    echo "FALLA: $name (código $rc, esperado $code; se esperaba «$text»)"; echo "    ${out//$'\n'/$'\n'    }"
    fails=$((fails + 1))
  else
    echo "ok: $name"
  fi
}

lock "$tmp/vuln" 1.0.0
lock "$tmp/fixed" 1.0.1
expect "dependencia vulnerable sembrada falla" 1 "vulnerabilidades conocidas sin exceptuar" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/vuln/package-lock.json"
expect "la tabla nombra el aviso y el paquete" 1 "DBM-TEST-0001" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/vuln/package-lock.json"
expect "versión corregida pasa (control positivo)" 0 "No issues found" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/fixed/package-lock.json"
expect "un lock limpio y uno vulnerable juntos fallan" 1 "vulnerabilidades conocidas sin exceptuar" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/fixed/package-lock.json" "$tmp/vuln/package-lock.json"

# Excepciones: las decide una persona en osv-scanner.toml junto al lock; vencida, vuelve a fallar.
lock "$tmp/ignored" 1.0.0
printf '[[IgnoredVulns]]\nid = "DBM-TEST-0001"\nignoreUntil = 2999-01-01T00:00:00Z\nreason = "prueba"\n' \
  > "$tmp/ignored/osv-scanner.toml"
lock "$tmp/expired" 1.0.0
printf '[[IgnoredVulns]]\nid = "DBM-TEST-0001"\nignoreUntil = 2000-01-01T00:00:00Z\nreason = "prueba"\n' \
  > "$tmp/expired/osv-scanner.toml"
expect "excepción vigente en osv-scanner.toml pasa" 0 "DBM-TEST-0001" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/ignored/package-lock.json"
expect "excepción vencida falla" 1 "vulnerabilidades conocidas sin exceptuar" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/expired/package-lock.json"

# Excepción fuera del contrato: falla con el motivo y analiza sin ninguna excepción, aunque el lock esté limpio.
lock "$tmp/clave-rara" 1.0.1
printf '[[IgnoredVulns]]\nid = "X"\nignoreUntil = 2999-01-01\nreason = "x"\nsevero = 1\n' > "$tmp/clave-rara/osv-scanner.toml"
expect "clave no permitida en IgnoredVulns falla aunque el lock esté limpio" 1 "clave «severo» no permitida" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/clave-rara/package-lock.json"
lock "$tmp/mixto" 1.0.0; cp "$tmp/ignored/osv-scanner.toml" "$tmp/mixto/"
expect "con un osv-scanner.toml fuera del contrato no se aplica ninguna excepción, tampoco las válidas" 1 \
  "vulnerabilidades conocidas sin exceptuar" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/mixto/package-lock.json" "$tmp/clave-rara/package-lock.json"

# Base que el usuario no puede escribir (de otro uid o de solo lectura): lo dice, sin culpar a la red. /proc/1 no se puede
# escribir ni siendo root.
expect "base sin permiso de escritura falla y lo dice" 1 "no se puede escribir con el usuario" \
  env DBM_OSV_DB_DIR=/proc/1 bash "$scan" "$tmp/fixed/package-lock.json"

# Sin base o sin red: nunca un verde. La red se corta con un proxy a un puerto cerrado (sin depender del entorno).
mkdir -p "$tmp/empty"
expect "sin base de vulnerabilidades falla" 1 "no pudo completar el análisis" \
  env DBM_OSV_DB_DIR="$tmp/empty" bash "$scan" --cached-db "$tmp/fixed/package-lock.json"
nonet=(env HTTPS_PROXY=http://127.0.0.1:9 https_proxy=http://127.0.0.1:9 HTTP_PROXY=http://127.0.0.1:9 NO_PROXY= no_proxy=)
expect "sin red para actualizar la base falla aunque haya una vieja en caché" 1 "no pudo completar el análisis" \
  "${nonet[@]}" DBM_OSV_DB_DIR="$db" bash "$scan" "$tmp/fixed/package-lock.json"

expect "lock ausente falla" 1 "no existe el lock" \
  env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db "$tmp/no-existe/package-lock.json"
expect "sin argumentos es error de uso" 2 "Uso:" bash "$scan"
# Sin osv-scanner el control falla (no se omite en silencio): PATH con solo lo básico.
nobin=$tmp/bin; mkdir -p "$nobin"
for t in bash mkdir mktemp rm; do ln -s "$(command -v "$t")" "$nobin/$t"; done
expect "sin osv-scanner falla" 1 "osv-scanner no está instalado" \
  env PATH="$nobin" bash "$scan" --cached-db "$tmp/fixed/package-lock.json"

if [ "$fails" -gt 0 ]; then echo "test-osv-scan: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-osv-scan: todos los casos pasaron"
