#!/usr/bin/env bash
# Vulnerabilidades conocidas en las dependencias con OSV-Scanner (015 T027, FR-018). Lo corre `make verify` sobre cada
# package-lock.json del producto; el job programado de .github/workflows/security.yml usa la misma regla: falla ante
# cualquier vulnerabilidad conocida que no esté exceptuada. Las excepciones las decide una persona en un osv-scanner.toml
# junto al lock ([[IgnoredVulns]] con id, ignoreUntil y reason); este script no agrega ni interpreta ninguna.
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

args=(scan source --offline --local-db-path "$db")
[ "$cached" -eq 1 ] || args+=(--download-offline-databases)
for lock in "$@"; do
  [ -f "$lock" ] || { echo "FALLA: no existe el lock $lock" >&2; exit 1; }
  args+=(-L "$lock")
done

osv-scanner "${args[@]}"
rc=$?
# Códigos de OSV-Scanner 2: 0 sin hallazgos, 1 con vulnerabilidades, 127 error general (entre ellos, no poder bajar o leer
# la base), 128 sin paquetes. Todo lo que no es 0 es falla.
case "$rc" in
  0) exit 0 ;;
  1) echo "FALLA: OSV-Scanner encontró vulnerabilidades conocidas sin exceptuar (ver la tabla; exceptuar lo decide una" \
       "persona en un osv-scanner.toml junto al lock, con ignoreUntil y reason)" >&2 ;;
  *) echo "FALLA: OSV-Scanner no pudo completar el análisis (código $rc): sin red para actualizar la base de" \
       "vulnerabilidades, base ausente o dañada, o un lock ilegible. No se da por bueno sin analizar." >&2 ;;
esac
exit 1
