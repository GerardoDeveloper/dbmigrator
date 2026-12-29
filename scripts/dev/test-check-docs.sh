#!/usr/bin/env bash
# Prueba de check-docs.sh (015 T008): cada caso arma un repo mínimo en un directorio temporal y corre el control con un
# `npm` falso adelante en el PATH (sin npm ci ni red: tarda menos de un segundo). El npm falso deja una marca cuando le
# piden `run check:docs` y sale con $FAKE_DOCS_EXIT: así se ve si el control lo corrió y si respeta su código.
# Salida: 0 si todos los casos se comportan como se espera; 1 y el detalle si alguno no.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
control="$here/check-docs.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failures=0

mkdir -p "$tmp/bin"
cat > "$tmp/bin/npm" <<'EOF'
#!/usr/bin/env bash
# npm falso: solo entiende `npm run check:docs`.
[ "$*" = "run check:docs" ] || { echo "npm falso: no esperaba '$*'" >&2; exit 99; }
: > "$DBM_TEST_MARK"
exit "${FAKE_DOCS_EXIT:-0}"
EOF
chmod +x "$tmp/bin/npm"

# make_repo <dir> <scripts JSON>: crea un repo con ese package.json y un workflow limpio que nombra CI sin pisarlo
# (control positivo de la guarda: `name: CI` y `env.CI` no son asignaciones).
make_repo() {
  mkdir -p "$tmp/$1/.github/workflows"
  printf '{"name":"p","private":true,"scripts":%s}\n' "$2" > "$tmp/$1/package.json"
  printf 'name: CI\njobs:\n  a:\n    if: env.CI == %s\n    steps:\n      - run: make verify\n' "'true'" \
    > "$tmp/$1/.github/workflows/ci.yml"
}

# expect <caso> <código esperado> <dir> [VAR=valor...] [-- args]: corre el control en $tmp/<dir> sin CI ni SKIP_DOCS
# heredados (más las variables dadas) y compara el código; deja la salida en $tmp/<caso>.out y la marca en $tmp/<caso>.mark.
expect() {
  local name=$1 want=$2 dir=$3 code=0 vars=(); shift 3
  while [ "$#" -gt 0 ] && [ "$1" != -- ]; do vars+=("$1"); shift; done
  [ "$#" -eq 0 ] || shift
  (cd "$tmp/$dir" && env -u CI -u GITHUB_ACTIONS -u SKIP_DOCS PATH="$tmp/bin:$PATH" DBM_TEST_MARK="$tmp/$name.mark" \
    "${vars[@]}" bash "$control" "$@") >"$tmp/$name.out" 2>&1 || code=$?
  if [ "$code" -ne "$want" ]; then
    echo "FALLA: caso '$name' dio $code, se esperaba $want" >&2; sed 's/^/    /' "$tmp/$name.out" >&2; failures=$((failures + 1))
  fi
}

# check <caso> <descripción> <condición...>: registra una falla si la condición no se cumple.
check() {
  local name=$1 what=$2; shift 2
  if ! "$@"; then echo "FALLA: caso '$name': $what" >&2; failures=$((failures + 1)); fi
}

make_repo ok '{"check:docs":"x"}'
make_repo noscript '{"verify":"x"}'

# check:docs pasa: el control lo corre y sale con 0.
expect pass 0 ok
check pass "no corrió npm run check:docs" test -e "$tmp/pass.mark"

# check:docs falla (falta documentación): el control devuelve ese mismo código, no lo traga.
expect fails 4 ok FAKE_DOCS_EXIT=4
check fails "no corrió npm run check:docs" test -e "$tmp/fails.mark"

# SKIP_DOCS=1 fuera de CI: se omite con un AVISO que dice que la verificación no es completa.
expect skip 0 ok SKIP_DOCS=1
check skip "corrió check:docs con SKIP_DOCS=1" test ! -e "$tmp/skip.mark"
check skip "no avisó que la verificación NO es completa" grep -q 'AVISO: SKIP_DOCS=1.*NO es completa' "$tmp/skip.out"

# CI=false o CI=0 no es CI: SKIP_DOCS=1 se acepta.
expect cifalse 0 ok SKIP_DOCS=1 CI=false
expect cizero 0 ok SKIP_DOCS=1 CI=0

# SKIP_DOCS=1 en CI (CI=true, como lo define GitHub): falla y no corre nada.
expect ci 1 ok SKIP_DOCS=1 CI=true
check ci "corrió check:docs" test ! -e "$tmp/ci.mark"
check ci "el mensaje no explica la falla" grep -q 'prohibido en CI' "$tmp/ci.out"
# Evasión: el workflow pisa CI con false, pero GITHUB_ACTIONS=true (GitHub no deja pisarlo) sigue marcando CI.
expect cievade 1 ok SKIP_DOCS=1 CI=false GITHUB_ACTIONS=true
# En CI sin SKIP_DOCS, check:docs corre normalmente.
expect cinormal 0 ok CI=true GITHUB_ACTIONS=true
check cinormal "no corrió check:docs en CI" test -e "$tmp/cinormal.mark"

# Valores inválidos: solo `1` activa la omisión; cualquier otro valor no vacío es un error claro y no corre nada.
for value in 0 true yes ' 1' '1 '; do
  expect "invalid-$value" 1 ok "SKIP_DOCS=$value"
  check "invalid-$value" "corrió check:docs con un valor inválido" test ! -e "$tmp/invalid-$value.mark"
  check "invalid-$value" "el mensaje no explica la falla" grep -q 'no es válido' "$tmp/invalid-$value.out"
done
# SKIP_DOCS vacío equivale a no definirlo: corre.
expect empty 0 ok SKIP_DOCS=
check empty "no corrió check:docs con SKIP_DOCS vacío" test -e "$tmp/empty.mark"

# package.json sin el script check:docs: falla con mensaje, no lo saltea.
expect noscript 1 noscript
check noscript "corrió npm" test ! -e "$tmp/noscript.mark"
check noscript "el mensaje no explica la falla" grep -q 'no define el script check:docs' "$tmp/noscript.out"

# npm ci falló en la corrida: no se corre check:docs con dependencias viejas, y se informa como falla.
expect npmfailed 1 ok -- --npm-failed
check npmfailed "corrió check:docs tras un npm ci fallido" test ! -e "$tmp/npmfailed.mark"
check npmfailed "el mensaje no explica la falla" grep -q 'npm ci falló' "$tmp/npmfailed.out"

# Sin package.json (Etapa 0): avisa y no falla; la falta de manifiesto con src/ la controla verify.sh.
mkdir -p "$tmp/empty-repo"
expect nopackage 0 empty-repo
check nopackage "no avisó la omisión" grep -q 'AVISO: omitido check:docs' "$tmp/nopackage.out"

# Guarda de workflows: cada forma de evasión sembrada hace fallar el control aun sin SKIP_DOCS ni CI.
i=0
for line in '      SKIP_DOCS: "1"' '      - run: SKIP_DOCS=1 make verify' '      CI: false' '      GITHUB_ACTIONS: ""' \
  '      - run: docker compose run -e CI= dev make verify' '      - run: unset CI; make verify' '      - run: env -u GITHUB_ACTIONS make verify'; do
  i=$((i + 1))
  cp -R "$tmp/ok" "$tmp/wf$i" && printf '%s\n' "$line" >> "$tmp/wf$i/.github/workflows/ci.yml"
  expect "workflow-$i" 1 "wf$i"
  check "workflow-$i" "corrió check:docs con un workflow que evade el control" test ! -e "$tmp/workflow-$i.mark"
  check "workflow-$i" "el mensaje no explica la falla ('$line')" grep -q 'un workflow menciona SKIP_DOCS' "$tmp/workflow-$i.out"
done

# Acción compuesta: corre dentro del job como un paso, así que la guarda también lee .github/actions/.
cp -R "$tmp/ok" "$tmp/action" && mkdir -p "$tmp/action/.github/actions/verify"
printf 'runs:\n  using: composite\n  steps:\n    - shell: bash\n      run: env -u GITHUB_ACTIONS SKIP_DOCS=1 make verify\n' \
  > "$tmp/action/.github/actions/verify/action.yml"
expect composite 1 action
check composite "corrió check:docs con una acción compuesta que evade el control" test ! -e "$tmp/composite.mark"
# Control positivo: un .md de .github/ (la plantilla de PR) puede explicar SKIP_DOCS sin que la guarda lo marque.
cp -R "$tmp/ok" "$tmp/prmd" && echo 'No uses SKIP_DOCS=1 en CI.' > "$tmp/prmd/.github/pull_request_template.md"
expect prtemplate 0 prmd
check prtemplate "no corrió check:docs con un .md que solo nombra SKIP_DOCS" test -e "$tmp/prtemplate.mark"

# Control positivo sobre los workflows reales del repo: hoy no evaden nada.
mkdir -p "$tmp/real" && cp -R "$here/../../.github" "$tmp/real/"
expect realworkflows 0 real

if [ "$failures" -ne 0 ]; then echo "test-check-docs: $failures caso(s) fallaron" >&2; exit 1; fi
echo "test-check-docs: todos los casos se comportan como se espera"
