#!/usr/bin/env bash
# Pruebas adversariales de scripts/dev/osv-scan.sh (015 T027, test-breaker): excepciones que no cumplen el contrato del
# script (id, ignoreUntil y reason), bases y locks dañados, códigos de salida de OSV-Scanner que no son 0 ni 1, variables
# de entorno, y que el override de minimatch de package.json sea el que aplica package-lock.json.
# Determinista y sin red: base local de ejemplo con un aviso inventado (DBM-TEST-0001) sobre dbm-fixture-vulnerable < 1.0.1,
# y un osv-scanner de mentira para los códigos de salida.
# Salida: 0 si todos los casos se comportan como se espera; 1 si alguno no.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
scan=$here/osv-scan.sh
repo=$here/../..
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0

# zip_db <carpeta> <ecosistema> <contenido json o vacío>: arma una base con el formato que guarda OSV-Scanner.
zip_db() {
  mkdir -p "$1/osv-scalibr/$2"
  python3 -I - "$1/osv-scalibr/$2/all.zip" "$3" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as z:
    if sys.argv[2]:
        z.writestr("DBM-TEST-0001.json", sys.argv[2])
PY
}
advisory='{"schema_version":"1.6.0","id":"DBM-TEST-0001","modified":"2026-01-01T00:00:00Z","affected":[{"package":
{"ecosystem":"npm","name":"dbm-fixture-vulnerable"},"ranges":[{"type":"SEMVER","events":[{"introduced":"0"},
{"fixed":"1.0.1"}]}]}]}'
db=$tmp/db; zip_db "$db" npm "$advisory"

# lock <carpeta> <versión>: package-lock.json (v3) con dbm-fixture-vulnerable en esa versión.
lock() {
  mkdir -p "$1"
  printf '{"name":"f","version":"0.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"f","version":"0.0.0",%s' \
    "\"devDependencies\":{\"dbm-fixture-vulnerable\":\"$2\"}},\"node_modules/dbm-fixture-vulnerable\":{\"version\":\"$2\"}}}" \
    > "$1/package-lock.json"
}

# expect <nombre> <código> <texto> <comando...>: corre el comando y compara código y mensaje.
expect() {
  local name=$1 code=$2 text=$3 out rc; shift 3
  out=$("$@" 2>&1); rc=$?
  if [ "$rc" -ne "$code" ] || ! grep -qF -- "$text" <<< "$out"; then
    echo "FALLA: $name (código $rc, esperado $code; se esperaba «$text»)"; echo "    ${out//$'\n'/$'\n'    }" | tail -n 4
    fails=$((fails + 1))
  else
    echo "ok: $name"
  fi
}
cached=(env DBM_OSV_DB_DIR="$db" bash "$scan" --cached-db)
vuln_msg="vulnerabilidades conocidas sin exceptuar"

# --- Excepciones fuera del contrato: el script dice «[[IgnoredVulns]] con id, ignoreUntil y reason» ---
lock "$tmp/sin-vencimiento" 1.0.0; printf '[[IgnoredVulns]]\nid = "DBM-TEST-0001"\n' > "$tmp/sin-vencimiento/osv-scanner.toml"
expect "excepción sin ignoreUntil ni reason (para siempre) falla" 1 "$vuln_msg" \
  "${cached[@]}" "$tmp/sin-vencimiento/package-lock.json"
lock "$tmp/sin-motivo" 1.0.0
printf '[[IgnoredVulns]]\nid = "DBM-TEST-0001"\nignoreUntil = 2999-01-01T00:00:00Z\nreason = ""\n' > "$tmp/sin-motivo/osv-scanner.toml"
expect "excepción con reason vacío falla" 1 "$vuln_msg" "${cached[@]}" "$tmp/sin-motivo/package-lock.json"
lock "$tmp/paquete-ignorado" 1.0.0
printf '[[PackageOverrides]]\nname = "dbm-fixture-vulnerable"\necosystem = "npm"\nignore = true\n' \
  > "$tmp/paquete-ignorado/osv-scanner.toml"
expect "PackageOverrides con ignore = true (sin vencimiento) no oculta el aviso" 1 "$vuln_msg" \
  "${cached[@]}" "$tmp/paquete-ignorado/package-lock.json"
lock "$tmp/ecosistema-ignorado" 1.0.0
printf '[[PackageOverrides]]\necosystem = "npm"\nignore = true\n' > "$tmp/ecosistema-ignorado/osv-scanner.toml"
expect "PackageOverrides que ignora todo el ecosistema npm no oculta el aviso" 1 "$vuln_msg" \
  "${cached[@]}" "$tmp/ecosistema-ignorado/package-lock.json"
lock "$tmp/vuln-ignorada" 1.0.0
printf '[[PackageOverrides]]\nname = "dbm-fixture-vulnerable"\nvulnerability.ignore = true\n' \
  > "$tmp/vuln-ignorada/osv-scanner.toml"
expect "PackageOverrides con vulnerability.ignore no oculta el aviso" 1 "$vuln_msg" \
  "${cached[@]}" "$tmp/vuln-ignorada/package-lock.json"

# --- Lo que aguanta: excepción en otra carpeta, toml roto, id en otra caja ---
lock "$tmp/padre/hijo" 1.0.0
printf '[[IgnoredVulns]]\nid = "DBM-TEST-0001"\nignoreUntil = 2999-01-01T00:00:00Z\nreason = "x"\n' > "$tmp/padre/osv-scanner.toml"
expect "osv-scanner.toml en la carpeta padre no exceptúa" 1 "$vuln_msg" "${cached[@]}" "$tmp/padre/hijo/package-lock.json"
lock "$tmp/toml-roto" 1.0.0; printf 'no es toml [[[\n' > "$tmp/toml-roto/osv-scanner.toml"
expect "osv-scanner.toml ilegible no da verde" 1 "FALLA" "${cached[@]}" "$tmp/toml-roto/package-lock.json"
lock "$tmp/minusculas" 1.0.0
printf '[[IgnoredVulns]]\nid = "dbm-test-0001"\nignoreUntil = 2999-01-01T00:00:00Z\nreason = "x"\n' > "$tmp/minusculas/osv-scanner.toml"
expect "id de la excepción en minúsculas no exceptúa" 1 "$vuln_msg" "${cached[@]}" "$tmp/minusculas/package-lock.json"

# --- Bases dañadas o de otro ecosistema: nunca un verde ---
lock "$tmp/v" 1.0.0; v=$tmp/v/package-lock.json
zip_db "$tmp/otro-eco" PyPI "$advisory"
expect "base solo de otro ecosistema falla" 1 "no pudo completar" env DBM_OSV_DB_DIR="$tmp/otro-eco" bash "$scan" --cached-db "$v"
mkdir -p "$tmp/trunc/osv-scalibr/npm"; head -c 60 "$db/osv-scalibr/npm/all.zip" > "$tmp/trunc/osv-scalibr/npm/all.zip"
expect "base truncada (bajada a medias) falla" 1 "no pudo completar" env DBM_OSV_DB_DIR="$tmp/trunc" bash "$scan" --cached-db "$v"
mkdir -p "$tmp/cero/osv-scalibr/npm"; : > "$tmp/cero/osv-scalibr/npm/all.zip"
expect "base de 0 bytes falla" 1 "no pudo completar" env DBM_OSV_DB_DIR="$tmp/cero" bash "$scan" --cached-db "$v"

# --- Locks raros ---
mkdir -p "$tmp/l1"; printf '{"name":"f","lockfileVersion":1,"requires":true,"dependencies":{"dbm-fixture-vulnerable":%s' \
  '{"version":"1.0.0"}}}' > "$tmp/l1/package-lock.json"
expect "lock v1 con la dependencia vulnerable falla" 1 "DBM-TEST-0001" "${cached[@]}" "$tmp/l1/package-lock.json"
mkdir -p "$tmp/l0"; printf '{"name":"f","lockfileVersion":3,"packages":{"":{"name":"f"}}}' > "$tmp/l0/package-lock.json"
expect "lock sin paquetes no da verde" 1 "no pudo completar" "${cached[@]}" "$tmp/l0/package-lock.json"
mkdir -p "$tmp/lv"; : > "$tmp/lv/package-lock.json"
expect "lock de 0 bytes no da verde" 1 "no pudo completar" "${cached[@]}" "$tmp/lv/package-lock.json"
mkdir -p "$tmp/lj"; printf '{"packages":' > "$tmp/lj/package-lock.json"
expect "lock truncado no da verde" 1 "no pudo completar" "${cached[@]}" "$tmp/lj/package-lock.json"
mkdir -p "$tmp/ws"; printf '{"name":"f","lockfileVersion":3,"packages":{"":{"name":"f","workspaces":["a"]},%s' \
  '"node_modules/a":{"resolved":"a","link":true},"a/node_modules/dbm-fixture-vulnerable":{"version":"1.0.0"}}}' \
  > "$tmp/ws/package-lock.json"
expect "dependencia vulnerable anidada en un workspace falla" 1 "DBM-TEST-0001" "${cached[@]}" "$tmp/ws/package-lock.json"
mkdir -p "$tmp/alias"; printf '{"name":"f","lockfileVersion":3,"packages":{"":{"name":"f"},%s' \
  '"node_modules/otro-nombre":{"name":"dbm-fixture-vulnerable","version":"1.0.0"}}}' > "$tmp/alias/package-lock.json"
expect "dependencia vulnerable instalada con alias de npm falla" 1 "DBM-TEST-0001" "${cached[@]}" "$tmp/alias/package-lock.json"
mkdir -p "$tmp/dir-lock/package-lock.json"
expect "un directorio con nombre de lock falla" 1 "no existe el lock" "${cached[@]}" "$tmp/dir-lock/package-lock.json"

# --- Entorno: variables de la herramienta no cambian la base ni la configuración ---
mkdir -p "$tmp/vacia"
expect "OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY no reemplaza la base" 1 "$vuln_msg" \
  env OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY="$tmp/vacia" OSV_SCALIBR_LOCAL_DB_CACHE_DIRECTORY="$tmp/vacia" \
  "${cached[@]}" "$v"

# --- Propiedad: todo código de salida de OSV-Scanner distinto de 0 es falla (1) del control ---
fake=$tmp/fake-bin; mkdir -p "$fake"
cat > "$fake/osv-scanner" <<'SH'
#!/usr/bin/env bash
exit "$FAKE_RC"
SH
chmod +x "$fake/osv-scanner"
bad=0
for rc in 1 2 3 64 126 127 128 129 130 137 143 255; do
  FAKE_RC=$rc PATH="$fake:$PATH" DBM_OSV_DB_DIR="$tmp/vacia" bash "$scan" "$v" >/dev/null 2>&1; got=$?
  [ "$got" -eq 1 ] || { echo "FALLA: osv-scanner con código $rc -> el control devolvió $got (esperado 1)"; bad=1; }
done
FAKE_RC=0 PATH="$fake:$PATH" DBM_OSV_DB_DIR="$tmp/vacia" bash "$scan" "$v" >/dev/null 2>&1; got=$?
[ "$got" -eq 0 ] || { echo "FALLA: osv-scanner con código 0 -> el control devolvió $got (esperado 0)"; bad=1; }
if [ "$bad" -eq 0 ]; then echo "ok: todo código distinto de 0 de osv-scanner es falla; 0 es verde"; else fails=$((fails + 1)); fi

# --- El override de package.json es el que aplica el lock (minimatch, T027) ---
if python3 -I - "$repo/package.json" "$repo/package-lock.json" <<'PY'
import json, sys
pkg = json.load(open(sys.argv[1])); lock = json.load(open(sys.argv[2]))["packages"]
want = pkg["overrides"]["@stryker-mutator/core"]["minimatch"]
# La copia que resuelve @stryker-mutator/core: la anidada si existe, si no la de la raíz.
got = (lock.get("node_modules/@stryker-mutator/core/node_modules/minimatch") or lock["node_modules/minimatch"])["version"]
copies = sorted({v["version"] for k, v in lock.items() if k.split("node_modules/")[-1] == "minimatch"})
bad = [f"stryker resuelve {got}, override {want}"] if got != want else []
if copies != [want]:
    bad.append(f"copias de minimatch en el lock: {copies}")
print("; ".join(bad) or f"minimatch {want} en todo el lock")
sys.exit(1 if bad else 0)
PY
then echo "ok: el override de minimatch es el que aplica el lock"
else echo "FALLA: el override de minimatch no coincide con el lock"; fails=$((fails + 1)); fi

if [ "$fails" -gt 0 ]; then echo "test-osv-scan-adversarial: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-osv-scan-adversarial: todos los casos pasaron"
