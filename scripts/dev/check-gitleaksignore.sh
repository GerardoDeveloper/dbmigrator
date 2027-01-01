#!/usr/bin/env bash
# Regla de .gitleaksignore (015 T027), la misma en make verify (secrets-scan.sh) y en ci.yml (secrets-scan): gitleaks lee
# ese archivo solo y una huella global (archivo:regla:línea, sin commit) tapa cualquier valor que caiga en esa línea, hoy
# o en un commit futuro. La vía de excepción es .gitleaks.toml (acotada por ruta Y valor); acá solo se aceptan huellas
# atadas a un commit (commit:archivo:regla:línea), que exceptúan un hallazgo de la historia y nada nuevo.
#
# Uso: check-gitleaksignore.sh <archivo>   (si no existe, no hay nada que revisar y sale 0)
# Salida: 0 si cada línea es vacía, un comentario (#) o una huella con commit; 1 si alguna no lo es (dice cuál) o si no es
#   un archivo común. Si existe pero no se puede leer, awk falla con un código distinto de 0 (no es 1 fijo). Errores de uso: 2.
#   Cualquier valor distinto de 0 corta secrets-scan.sh y el job secrets-scan de ci.yml.
# Complejidad: O(b) tiempo, b = bytes del archivo, en una pasada de awk; memoria O(l), l = la línea más larga.
set -uo pipefail
[ "$#" -eq 1 ] || { echo "Uso: check-gitleaksignore.sh <archivo>" >&2; exit 2; }
f=$1
[ -e "$f" ] || [ -L "$f" ] || exit 0
[ -f "$f" ] || { echo "FALLA: $f no es un archivo común" >&2; exit 1; }
# Se parte como gitleaks 8.30.1: espacios (y \r) recortados, y 4 campos separados por «:» = huella con commit. El commit
# es un hash completo de SHA-1 (40) o SHA-256 (64, el formato de este repo); sin intervalos {n}, que mawk no entiende.
awk -F: -v f="$f" '
  { sub(/^[ \t\r]+/, ""); sub(/[ \t\r]+$/, "") }
  $0 == "" || /^#/ { next }
  NF == 4 && $1 ~ /^[0-9a-f]+$/ && (length($1) == 40 || length($1) == 64) && $2 != "" && $3 != "" && $4 ~ /^[0-9]+$/ { next }
  { printf "FALLA: %s:%d no es una huella con commit (commit:archivo:regla:línea). Una excepción sin commit va en " \
      ".gitleaks.toml, acotada por ruta y valor, y la revisa una persona.\n", f, NR > "/dev/stderr"; bad = 1 }
  END { exit bad }
' "$f"
