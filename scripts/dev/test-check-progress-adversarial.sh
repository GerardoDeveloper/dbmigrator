#!/usr/bin/env bash
# Pruebas adversariales de check-progress.py (015 T025 (d), FR-034), de test-breaker: formas realistas en que una entrada
# nueva de PROGRESS.md escapa del control por descuido (encabezado de otro nivel o con sangría, BOM pegado, CRLF, bloque
# de código con «~~~» o sin cerrar, rangos y tareas escritas de otra forma) y entradas correctas que el control rechaza.
# Igual que test-check-progress.sh, cada caso copia el documentation/PROGRESS.md real y le agrega entradas al final.
# Salida: 0 si todos los casos se comportan como se espera; 1 y el detalle si alguno no.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
checker="$here/check-progress.py"
real="$here/../../documentation/PROGRESS.md"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failures=0

# build_case <nombre> <texto>: el archivo real con <texto> agregado al final, en $tmp/<nombre>.md.
build_case() {
  { cat "$real"; printf '\n%s\n' "$2"; } > "$tmp/$1.md"
}

# expect <nombre> <código esperado>: corre el verificador sobre $tmp/<nombre>.md y compara el código de salida.
expect() {
  local code=0
  python3 -I "$checker" "$tmp/$1.md" >/dev/null 2>&1 || code=$?
  if [ "$code" -ne "$2" ]; then echo "FALLA: caso '$1' dio $code, se esperaba $2" >&2; failures=$((failures + 1)); fi
}

entry() { printf '### %s · %s · Título\n- Qué se hizo: algo\n%s\n' "$1" "$2" "$3"; }
NO='- Reescritura: no'
YES='- Reescritura: sí, el diseño se evadía'
BODY=$'- Qué se hizo: algo\n- Pendiente: nada'

# --- Encabezados que Markdown muestra como entrada y el control no ve -------------------------------------------------
# Un «####» es un encabezado para quien lee; sin el campo, la entrada tiene que fallar, no sumarse a la anterior.
build_case h4 "$(printf '#### 2027-01-02 · 001 T100 · Título\n%s' "$BODY")";                   expect h4 1
# Hasta tres espacios antes de «###» siguen siendo un encabezado en CommonMark.
build_case indented "$(printf '  ### 2027-01-02 · 001 T100 · Título\n%s' "$BODY")";             expect indented 1
# Una entrada pegada desde un archivo guardado con BOM: el encabezado se ve igual.
build_case bom "$(printf '\xef\xbb\xbf### 2027-01-02 · 001 T100 · Título\n%s' "$BODY")";        expect bom 1
# Y su «sí» no puede quedar atribuido a la entrada anterior ni perderse: dos «sí» de 001 T100 fallan.
build_case h4twice "$(entry 2027-01-02 '001 T100' "$YES")"$'\n'"$(printf '#### 2027-01-03 · 001 T100 · Otra\n%s' "$YES")"; expect h4twice 1

# --- Fin de línea de Windows --------------------------------------------------------------------------------------
# El archivo real guardado con CRLF sigue siendo el mismo archivo: se acepta, y una entrada sin campo falla.
sed 's/$/\r/' "$real" > "$tmp/crlf.md";                                                        expect crlf 0
{ sed 's/$/\r/' "$real"; printf '\r\n### 2027-01-02 · 001 T100 · Título\r\n- Qué se hizo: algo\r\n'; } > "$tmp/crlfmissing.md"; expect crlfmissing 1

# --- Bloques de código --------------------------------------------------------------------------------------------
# «~~~» también abre un bloque de código: el campo pegado adentro no es el de la entrada.
build_case tildecode "$(entry 2027-01-02 '001 T100' $'- Salida:\n  ~~~\n  - Reescritura: no\n  ~~~')"; expect tildecode 1
# Y un encabezado adentro de «~~~» no abre otra entrada (con fecha vieja cambiaría el SHA-256 de las viejas).
build_case tildeheading "$(entry 2027-01-02 '001 T100' $'- Reescritura: no\n~~~\n## 2020-01-01 sin nada\n~~~')"; expect tildeheading 0
# Lo mismo con «```» sin sangría: el caso codeheading de test-check-progress.sh tiene el encabezado sangrado, y un
# encabezado sangrado no es encabezado para el control aunque no hubiera bloque.
build_case tickheading "$(entry 2027-01-02 '001 T100' $'- Reescritura: no\n```\n## 2020-01-01 sin nada\n```')"; expect tickheading 0
# Un bloque de cuatro comillas que cita uno de tres no se cierra con el de adentro.
build_case fourticks "$(entry 2027-01-02 '001 T100' $'- Salida:\n  ````\n  ```\n  - Reescritura: no\n  ```\n  ````')"; expect fourticks 1
# Un bloque que nunca se cierra no puede esconder las entradas que siguen: la segunda no tiene campo.
build_case unclosed "$(entry 2027-01-02 '001 T100' $'- Reescritura: no\n- Salida:\n  ```\n  ok')"$'\n'"$(printf '### 2027-01-03 · 001 T101 · Otra\n%s' "$BODY")"; expect unclosed 1

# --- Tareas del ámbito --------------------------------------------------------------------------------------------
# La forma de la entrada de 001 T045: «001 T045, T046 (parte …)». T046 ya declaró su reescritura.
build_case commalist "$(entry 2027-01-02 '001 T045, T046 (parte de core)' "$YES")"$'\n'"$(entry 2027-01-03 '001 T046' "$YES")"; expect commalist 1
# Un rango escrito al revés sigue nombrando sus tareas; no puede quedar vacío.
build_case reversed "$(entry 2027-01-02 '001 T103 a T101' "$YES")"$'\n'"$(entry 2027-01-03 '001 T102' "$YES")"; expect reversed 1
build_case reversedend "$(entry 2027-01-02 '001 T103 a T101' "$YES")"$'\n'"$(entry 2027-01-03 '001 T103' "$YES")"; expect reversedend 1
# «T101 al T103» y la raya «—» son formas comunes en castellano.
build_case alrange "$(entry 2027-01-02 '001 T101 al T103' "$YES")"$'\n'"$(entry 2027-01-03 '001 T102' "$YES")"; expect alrange 1
build_case emdash "$(entry 2027-01-02 '001 T101—T103' "$YES")"$'\n'"$(entry 2027-01-03 '001 T102' "$YES")"; expect emdash 1
# La misma fase rehecha dos veces: el ámbito no nombra tareas, pero es el mismo.
build_case phase "$(entry 2027-01-02 '010 Fase 2' "$YES")"$'\n'"$(entry 2027-01-03 '010 Fase 2' "$YES")"; expect phase 1

# --- Entradas correctas que no se pueden rechazar ------------------------------------------------------------------
# «sí» con la tilde combinante (NFD), como lo guardan algunos editores: es el mismo texto que «sí».
build_case nfd "$(entry 2027-01-02 '001 T100' $'- Reescritura: si\xcc\x81, el diseño se evadía')"; expect nfd 0
# Sangría con tabulador en una sublista.
build_case tabbed "$(entry 2027-01-02 '001 T100' $'- Cierre:\n\t- Reescritura: no')";         expect tabbed 0

if [ "$failures" -ne 0 ]; then echo "test-check-progress-adversarial: $failures caso(s) fallaron" >&2; exit 1; fi
echo "test-check-progress-adversarial: todos los casos se comportan como se espera"
