#!/usr/bin/env bash
# Prueba de check-progress.py (015 T025 (d), FR-034): cada caso copia el documentation/PROGRESS.md real (así las entradas
# viejas, fijadas por su SHA-256, son las de verdad), le agrega o le cambia entradas y comprueba el código de salida.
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

cp "$real" "$tmp/real.md";                                                              expect real 0
build_case good "$(entry 2027-01-02 '001 T100' "$YES")";                                 expect good 0
build_case inline "$(entry 2027-01-02 '001 T100' '- Agentes: x (Opus 5.5) · Reescritura: no · Intentos: 1')"; expect inline 0
build_case missing "$(entry 2027-01-02 '001 T100' '- Pendiente: nada')";                  expect missing 1
build_case lowercase "$(entry 2027-01-02 '001 T100' '- reescritura: no')";                expect lowercase 1
build_case maybe "$(entry 2027-01-02 '001 T100' '- Reescritura: tal vez')";               expect maybe 1
build_case empty "$(entry 2027-01-02 '001 T100' '- Reescritura:')";                       expect empty 1
build_case nothing "$(entry 2027-01-02 '001 T100' '- Reescritura: nota')";                expect nothing 1
# Un campo dentro de un bloque de código es salida pegada, no el campo de la entrada.
build_case incode "$(entry 2027-01-02 '001 T100' $'- Salida:\n  ```\n  - Reescritura: no\n  ```')"; expect incode 1
# Y un encabezado dentro de un bloque de código no abre otra entrada. Con dos espacios sigue siendo un encabezado en
# CommonMark: sin el bloque abriría una entrada con fecha vieja y cambiaría el SHA-256 de las viejas (sale 1).
build_case codeheading "$(entry 2027-01-02 '001 T100' $'- Reescritura: no\n  ```\n  ## 2020-01-01 sin nada\n  ```')"; expect codeheading 0
build_case oldform $'## 2027-01-02 — Otra forma de encabezado\n- Reescritura: no';           expect oldform 1
build_case twosegments $'### 2027-01-02 · Sin ámbito\n- Reescritura: no';                    expect twosegments 1
build_case nodate $'### Notas sueltas\n- Reescritura: no';                                   expect nodate 1
build_case baddate "$(entry 2027-02-30 '001 T100' "$NO")";                                 expect baddate 1
# Una entrada nueva con fecha vieja no escapa de la plantilla: cambia el SHA-256 de las entradas viejas.
build_case backdated "$(entry 2026-12-31 '001 T100' "$NO")";                               expect backdated 1
sed '0,/^### 2026-12-13 · /s//### 2026-12-14 · /' "$real" > "$tmp/editedold.md";             expect editedold 1
build_case twoinone "$(entry 2027-01-02 '001 T100' "$YES"$'\n- Reescritura: sí, otra vez')";   expect twoinone 1
build_case oddtwice "$(entry 2027-01-02 'ODD' "$YES"$'\n'"$YES")";                              expect oddtwice 1
build_case yesandno "$(entry 2027-01-02 '001 T100' "$YES"$'\n'"$NO")";                          expect yesandno 0
# 001 T007 ya declaró su reescritura en la entrada de la Fase 1 («001/T001 a T009»).
build_case againold "$(entry 2027-01-02 '001 T007 (parte de Go)' "$YES")";                 expect againold 1
build_case samefeaturenew "$(entry 2027-01-02 '001 T100' "$YES")"$'\n'"$(entry 2027-01-03 '001 T100 (parte b)' "$YES")"; expect samefeaturenew 1
build_case otherfeature "$(entry 2027-01-02 '002 T007' "$YES")";                           expect otherfeature 0
build_case range "$(entry 2027-01-02 '001 T101 a T103' "$YES")"$'\n'"$(entry 2027-01-03 '001 T102' "$YES")"; expect range 1
build_case dashrange "$(entry 2027-01-02 '001/T101–T103' "$YES")"$'\n'"$(entry 2027-01-03 '001 T103' "$YES")"; expect dashrange 1
build_case rangeoutside "$(entry 2027-01-02 '001 T101 a T103' "$YES")"$'\n'"$(entry 2027-01-03 '001 T104' "$YES")"; expect rangeoutside 0
build_case twofeatures "$(entry 2027-01-02 '015/T200 y 011/T300' "$YES")"$'\n'"$(entry 2027-01-03 '011 T300' "$YES")"; expect twofeatures 1
build_case twofeatures2 "$(entry 2027-01-02 '015/T200 y 011/T300' "$YES")"$'\n'"$(entry 2027-01-03 '015 T300' "$YES")"; expect twofeatures2 0
# «FR-044» y «NC-015.8» no son features: la tarea queda en 015 y no en 044.
build_case frnumber "$(entry 2027-01-02 '015 FR-044/T200' "$YES")"$'\n'"$(entry 2027-01-03 '044 T200' "$YES")"; expect frnumber 0
build_case frnumber2 "$(entry 2027-01-02 '015 FR-044/T200' "$YES")"$'\n'"$(entry 2027-01-03 '015 T200' "$YES")"; expect frnumber2 1
build_case letter "$(entry 2027-01-02 '015 T036a' "$YES")"$'\n'"$(entry 2027-01-03 '015 T036b' "$YES")"; expect letter 0
build_case nooutside "$(entry 2027-01-02 '015 T036a' "$NO")"$'\n'"$(entry 2027-01-03 '015 T036a' "$YES")"; expect nooutside 0
printf '# Progreso\n\n## Plantilla\n' > "$tmp/nosection.md";                             expect nosection 2
expect does-not-exist 2

if [ "$failures" -ne 0 ]; then echo "test-check-progress: $failures caso(s) fallaron" >&2; exit 1; fi
echo "test-check-progress: todos los casos se comportan como se espera"
