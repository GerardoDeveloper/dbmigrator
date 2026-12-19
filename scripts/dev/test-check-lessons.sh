#!/usr/bin/env bash
# Prueba de check-lessons.py (015 T023): cada caso arma un CLAUDE.md mínimo y comprueba el código de salida esperado.
# Salida: 0 si todos los casos se comportan como se espera; 1 y el detalle si alguno no.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
checker="$here/check-lessons.py"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failures=0

GOOD='- **L-001** · Verificación · Síntoma: algo falló · Causa: se asumió algo · Regla: corré en el contenedor · Origen: 2026-12-13, T001 · Veces: 1'
GOOD2='- **L-002** · Docker · Síntoma: otro fallo · Causa: otra causa · Regla: otra regla · Origen: 2026-12-14, T002 · Veces: 2'

# Arma un archivo con la sección y las líneas dadas en $2.. y lo guarda en $tmp/$1.md.
build_case() {
  local name=$1; shift
  { printf '# CLAUDE\n\n## Lecciones aprendidas (memoria viva)\ntexto\n\n### Lista\n'; printf '%s\n' "$@"; printf '\n## Otra sección\n- **L-999** libre\n'; } > "$tmp/$name.md"
}

# expect <nombre> <código esperado>: corre el verificador sobre $tmp/<nombre>.md y compara el código de salida.
expect() {
  local code=0
  python3 "$checker" "$tmp/$1.md" >/dev/null 2>&1 || code=$?
  if [ "$code" -ne "$2" ]; then echo "FALLA: caso '$1' dio $code, se esperaba $2" >&2; failures=$((failures + 1)); fi
}

build_case ok "$GOOD" "$GOOD2";                                                         expect ok 0
build_case email "$GOOD" "${GOOD2/otra regla/escribile a alguien@example.com}";         expect email 1
build_case duplicate "$GOOD" "${GOOD2/L-002/L-001}";                                    expect duplicate 1
build_case badformat "$GOOD" '- **L-002** · Docker · falta todo';                       expect badformat 1
build_case awskey "$GOOD" "${GOOD2/otra regla/usá AKIAABCDEFGHIJKLMNOP}";               expect awskey 1
build_case ghtoken "$GOOD" "${GOOD2/otra regla/ghp_abcdefghijklmnopqrstuvwxyz0123456789}"; expect ghtoken 1
build_case homepath "$GOOD" "${GOOD2/otra regla/mirá /home/persona/proyecto/x}";        expect homepath 1
build_case zero "$GOOD" "${GOOD2/Veces: 2/Veces: 0}";                                   expect zero 1

many=(); for i in $(seq 1 41); do many+=("$(printf -- '- **L-%03d** · A · Síntoma: s · Causa: c · Regla: r · Origen: 2026-12-13, T · Veces: 1' "$i")"); done
build_case toomany "${many[@]}";                                                        expect toomany 1
build_case max40 "${many[@]:0:40}";                                                     expect max40 0
printf '# sin sección\n' > "$tmp/nosection.md";                                         expect nosection 2
# El archivo real del repositorio también debe cumplir.
if [ -f "$here/../../CLAUDE.md" ]; then cp "$here/../../CLAUDE.md" "$tmp/real.md"; expect real 0; fi

if [ "$failures" -ne 0 ]; then echo "test-check-lessons: $failures caso(s) fallaron" >&2; exit 1; fi
echo "test-check-lessons: todos los casos se comportan como se espera"
