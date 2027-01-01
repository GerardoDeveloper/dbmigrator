#!/usr/bin/env bash
# Vulnerabilidades conocidas en las dependencias con OSV-Scanner (015 T027, FR-018). Lo corre `make verify` sobre cada
# package-lock.json del producto; el job programado de .github/workflows/security.yml usa la misma regla: falla ante
# cualquier vulnerabilidad conocida que no esté exceptuada. Las excepciones las decide una persona en un osv-scanner.toml
# junto al lock ([[IgnoredVulns]] con id, ignoreUntil y reason); este script no agrega ninguna y rechaza las que no
# cumplen ese contrato (check_configs): si alguna no lo cumple, falla y analiza sin ninguna excepción, para mostrar todo.
#
# Uso: osv-scan.sh [--cached-db] <lock>...
#   --cached-db  usa la base que ya está en la carpeta de la base, sin actualizarla. Solo para las pruebas
#                (scripts/dev/test-osv-scan.sh, con una base de ejemplo); make verify no lo pasa.
# Entorno: DBM_OSV_DB_DIR, carpeta de la base sin conexión (por defecto /cache/osv-scanner, el volumen de caché del
#   contenedor; sin /cache, una carpeta temporal que se borra al salir).
#
# Por qué la base sin conexión y no la API de osv.dev: la consulta en línea manda nombres y versiones de cada paquete; con
# la base, nada del proyecto sale del equipo. Se baja del bucket oficial de OSV y se actualiza en cada corrida: OSV-Scanner
# compara el CRC32C local con el del bucket (un HEAD) y baja el zip (~220 MB para npm) solo si cambió.
# Sin red (o sin base, o con un error de la herramienta) FALLA, igual que npm ci o terraform init en make verify: una base
# vieja o ausente no puede dar un verde en silencio. --offline, además, apaga la resolución de dependencias por red.
#
# Salida: 0 si no hay vulnerabilidades sin exceptuar; 1 si las hay o si no se pudo consultar la base (el mensaje dice
# cuál de los dos). Errores de uso: 2.
# Complejidad: O(p + v) tiempo; p = paquetes de los locks, v = avisos de la base de los ecosistemas presentes (los recorre
# OSV-Scanner una vez). Memoria: la que usa OSV-Scanner para los avisos que pueden afectar a esos paquetes.
set -uo pipefail

cached=0
if [ "${1:-}" = --cached-db ]; then cached=1; shift; fi
if [ "$#" -eq 0 ]; then echo "Uso: osv-scan.sh [--cached-db] <lock>..." >&2; exit 2; fi

if ! command -v osv-scanner >/dev/null; then
  echo "FALLA: osv-scanner no está instalado en esta imagen: reconstruí la imagen dev (docker/dev/tools.lock, 015 T027)" >&2
  exit 1
fi

db=${DBM_OSV_DB_DIR:-}
if [ -z "$db" ]; then
  if [ -d /cache ]; then db=/cache/osv-scanner
  else db=$(mktemp -d) && trap 'rm -rf "$db"' EXIT; fi
fi
mkdir -p "$db" || { echo "FALLA: no se pudo crear la carpeta de la base de OSV: $db" >&2; exit 1; }
# La base es de quien la bajó primero: con otro uid (otra imagen, otro --user) OSV-Scanner no puede actualizarla y el
# error se confundiría con la red. Se dice acá, antes de correrlo. Con --cached-db alcanza con poder leerla.
if [ "$cached" -eq 0 ] && { [ ! -w "$db" ] || [ -n "$(find "$db" ! -writable -print -quit 2>&1)" ]; }; then
  echo "FALLA: la base de OSV en $db no se puede escribir con el usuario $(id -u) (es de otro usuario o es de solo" \
    "lectura). Borrala con el usuario dueño o usá otra carpeta con DBM_OSV_DB_DIR." >&2
  exit 1
fi

# check_configs <lock>...: revisa el osv-scanner.toml junto a cada lock (el único que OSV-Scanner aplica) con tomllib
# (tomli en el Python 3.10 de la imagen) y una lista de lo permitido (L-020). [[IgnoredVulns]]: solo id, ignoreUntil (fecha TOML) y reason, los tres presentes y no
# vacíos. [[PackageOverrides]]: solo name, version, ecosystem, group, license, effectiveUntil y reason; las claves ignore y vulnerability quedan fuera porque esconden avisos sin vencimiento. Otra clave de
# primer nivel, o un archivo ilegible, tampoco pasa.
# Retorno: 0 si todos cumplen (o no hay ninguno); 1 si alguno no, con un renglón FALLA por problema en stderr.
# Complejidad: O(c) tiempo y memoria, c = bytes de los osv-scanner.toml; un solo proceso para todos los locks.
check_configs() {
  python3 -I - "$@" <<'PY'
import datetime, os, sys
try:
    import tomllib
except ModuleNotFoundError:  # Python 3.10 de la imagen dev: tomli, fijado como en rust_manifests.py
    import tomli as tomllib
VULN_KEYS = {"id", "ignoreUntil", "reason"}
PKG_KEYS = {"name", "version", "ecosystem", "group", "license", "effectiveUntil", "reason"}
bad = []
for path in sorted({os.path.join(os.path.dirname(os.path.abspath(l)), "osv-scanner.toml") for l in sys.argv[1:]}):
    if not os.path.lexists(path):
        continue
    try:
        with open(path, "rb") as f:
            doc = tomllib.load(f)
    except (OSError, tomllib.TOMLDecodeError) as e:
        bad.append(f"{path}: no se puede leer como TOML ({type(e).__name__})"); continue
    for key in sorted(doc.keys() - {"IgnoredVulns", "PackageOverrides"}):
        bad.append(f"{path}: clave «{key}» no permitida")
    for kind, allowed in (("IgnoredVulns", VULN_KEYS), ("PackageOverrides", PKG_KEYS)):
        entries = doc.get(kind, [])
        if not isinstance(entries, list) or not all(isinstance(e, dict) for e in entries):
            bad.append(f"{path}: {kind} tiene que ser una lista de tablas ([[{kind}]])"); continue
        for i, e in enumerate(entries, 1):
            for key in sorted(e.keys() - allowed):
                bad.append(f"{path}: {kind} n.º {i}: clave «{key}» no permitida")
            if kind != "IgnoredVulns":
                continue
            for key in ("id", "reason"):
                if not isinstance(e.get(key), str) or not e[key].strip():
                    bad.append(f"{path}: IgnoredVulns n.º {i}: falta {key} o está vacío")
            if not isinstance(e.get("ignoreUntil"), datetime.date):
                bad.append(f"{path}: IgnoredVulns n.º {i}: falta ignoreUntil (una fecha TOML)")
for line in bad:
    print(f"FALLA: {line}", file=sys.stderr)
sys.exit(1 if bad else 0)
PY
}

args=(scan source --offline --local-db-path "$db")
[ "$cached" -eq 1 ] || args+=(--download-offline-databases)
for lock in "$@"; do
  [ -f "$lock" ] || { echo "FALLA: no existe el lock $lock" >&2; exit 1; }
  args+=(-L "$lock")
done
config_ok=1
if ! check_configs "$@"; then
  config_ok=0
  # --config reemplaza al osv-scanner.toml de cada carpeta: con uno vacío no se aplica ninguna excepción.
  empty=$(mktemp) || exit 1
  args+=(--config "$empty")
fi

osv-scanner "${args[@]}"
rc=$?
[ -z "${empty:-}" ] || rm -f "$empty"
if [ "$config_ok" -eq 0 ]; then
  echo "FALLA: hay un osv-scanner.toml fuera del contrato (id, ignoreUntil y reason; sin ignore en PackageOverrides):" \
    "no se aplicó ninguna excepción. Corregirlo lo decide una persona." >&2
  [ "$rc" -eq 0 ] && exit 1
fi
# Códigos de OSV-Scanner 2: 0 sin hallazgos, 1 con vulnerabilidades, 127 error general (entre ellos, no poder bajar o leer
# la base), 128 sin paquetes. Todo lo que no es 0 es falla.
case "$rc" in
  0) exit 0 ;;
  1) echo "FALLA: OSV-Scanner encontró vulnerabilidades conocidas sin exceptuar (ver la tabla; exceptuar lo decide una" \
       "persona en un osv-scanner.toml junto al lock, con ignoreUntil y reason)" >&2 ;;
  *) echo "FALLA: OSV-Scanner no pudo completar el análisis (código $rc): la base de vulnerabilidades no se pudo bajar" \
       "(sin red) o está ausente o dañada, o un lock no se pudo leer; el motivo exacto está arriba, en su salida. No se" \
       "da por bueno sin analizar." >&2 ;;
esac
exit 1
