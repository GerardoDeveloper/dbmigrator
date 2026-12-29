#!/usr/bin/env bash
# Prueba de npm-run.sh (001 T008): cada caso arma un proyecto npm mínimo en un directorio temporal, sin red (npm en modo
# offline y una dependencia local empaquetada con `npm pack`), y comprueba el código de salida y sus efectos.
# La dependencia `dep-a` trae un script `install` que deja una marca: así se ve si npm-run.sh lo corrió o no. El script
# `verify` del proyecto deja otra marca: así se ve si se corrió con dependencias viejas.
# Salida: 0 si todos los casos se comportan como se espera; 1 y el detalle si alguno no.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
runner="$here/npm-run.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failures=0
export npm_config_offline=true npm_config_cache="$tmp/cache" npm_config_loglevel=error
export DBM_NPM_ALLOW_SCRIPTS="$tmp/allow-none"
: > "$tmp/allow-none"
echo 'dep-a  # con comentario y espacios' > "$tmp/allow-dep-a"
echo 'no-instalado' > "$tmp/allow-missing"

# make_dep <nombre>: empaqueta en $tmp/<nombre>-1.0.0.tgz un paquete cuyo script `install` crea $DBM_TEST_MARKS/<nombre>.
make_dep() {
  mkdir -p "$tmp/src-$1"
  printf '{"name":"%s","version":"1.0.0","scripts":{"install":"node -e \\"require(%s).writeFileSync(process.env.DBM_TEST_MARKS+%s,%s)\\""}}\n' \
    "$1" "'fs'" "'/$1'" "''" > "$tmp/src-$1/package.json"
  (cd "$tmp" && npm pack --silent "./src-$1" >/dev/null)
}

# make_failing_dep <nombre>: empaqueta en $tmp/<nombre>-1.0.0.tgz un paquete cuyo script `install` sale con código 7.
# Por qué: es el caso de un rebuild que falla. Así se comprueba que npm-run.sh no lo traga ni sigue con `verify`.
make_failing_dep() {
  mkdir -p "$tmp/src-$1"
  printf '{"name":"%s","version":"1.0.0","scripts":{"install":"exit 7"}}\n' "$1" > "$tmp/src-$1/package.json"
  (cd "$tmp" && npm pack --silent "./src-$1" >/dev/null)
}

# make_project <dir> <deps JSON>: crea un proyecto con esas dependencias, su package-lock.json y un script `verify` que
# crea $DBM_TEST_MARKS/verify.
make_project() {
  mkdir -p "$tmp/$1"
  printf '{"name":"p","version":"1.0.0","private":true,"dependencies":%s,"scripts":{"verify":"node -e \\"require(%s).writeFileSync(process.env.DBM_TEST_MARKS+%s,%s)\\""}}\n' \
    "$2" "'fs'" "'/verify'" "''" > "$tmp/$1/package.json"
  (cd "$tmp/$1" && npm install --package-lock-only --ignore-scripts --silent >/dev/null)
}

# expect <caso> <código esperado> <dir> [args...]: corre npm-run.sh en $tmp/<dir> y compara el código; deja la salida en
# $tmp/<caso>.out y las marcas en $tmp/marks-<caso>/.
expect() {
  local name=$1 want=$2 dir=$3 code=0; shift 3
  mkdir -p "$tmp/marks-$name"
  (cd "$tmp/$dir" && DBM_TEST_MARKS="$tmp/marks-$name" bash "$runner" "$@") >"$tmp/$name.out" 2>&1 || code=$?
  if [ "$code" -ne "$want" ]; then
    echo "FALLA: caso '$name' dio $code, se esperaba $want" >&2; sed 's/^/    /' "$tmp/$name.out" >&2; failures=$((failures + 1))
  fi
}

# check <caso> <descripción> <condición...>: registra una falla si la condición no se cumple.
check() {
  local name=$1 what=$2; shift 2
  if ! "$@"; then echo "FALLA: caso '$name': $what" >&2; failures=$((failures + 1)); fi
}

make_dep dep-a
make_dep dep-b
make_dep dep.c
make_failing_dep dep-bad
make_project ok '{"dep-a":"file:../dep-a-1.0.0.tgz"}'
make_project rebuildfails '{"dep-bad":"file:../dep-bad-1.0.0.tgz"}'
make_project dotted '{"dep.c":"file:../dep.c-1.0.0.tgz"}'
echo 'dep-bad' > "$tmp/allow-dep-bad"
echo 'dep-ab' > "$tmp/allow-dep-ab"
echo 'depxc' > "$tmp/allow-depxc"

# Lock sincronizado: instala, no corre el script de instalación de dep-a (no está permitido), lo avisa y corre verify.
expect ok 0 ok verify
check ok "dep-a no quedó instalado" test -f "$tmp/ok/node_modules/dep-a/package.json"
check ok "corrió el script de instalación de un paquete no permitido" test ! -e "$tmp/marks-ok/dep-a"
check ok "no avisó del paquete con scripts no permitido" grep -q 'AVISO: dep-a trae scripts' "$tmp/ok.out"
check ok "no corrió npm run verify" test -e "$tmp/marks-ok/verify"

# Sin argumentos solo instala.
expect onlyinstall 0 ok
check onlyinstall "corrió verify sin pedirlo" test ! -e "$tmp/marks-onlyinstall/verify"

# Paquete permitido: su script de instalación corre (npm rebuild).
DBM_NPM_ALLOW_SCRIPTS="$tmp/allow-dep-a" expect allowed 0 ok
check allowed "no corrió el script de instalación de dep-a permitido" test -e "$tmp/marks-allowed/dep-a"

# Permitido pero no instalado: avisa y sigue.
DBM_NPM_ALLOW_SCRIPTS="$tmp/allow-missing" expect allowmissing 0 ok
check allowmissing "no avisó del permitido que no está instalado" grep -q 'AVISO: no-instalado' "$tmp/allowmissing.out"

# Un rebuild permitido que falla: npm-run.sh falla con su mensaje y NO corre verify (no se ignora el fallo).
DBM_NPM_ALLOW_SCRIPTS="$tmp/allow-dep-bad" expect rebuildfails 1 rebuildfails verify
check rebuildfails "corrió npm run verify tras un rebuild fallido" test ! -e "$tmp/marks-rebuildfails/verify"
check rebuildfails "el mensaje no explica la falla" grep -q 'falló npm rebuild dep-bad' "$tmp/rebuildfails.out"

# La lista blanca compara el nombre entero y literal: dep-a no queda permitido por dep-ab (subcadena) ni dep.c por
# depxc (el punto como comodín de una expresión regular).
DBM_NPM_ALLOW_SCRIPTS="$tmp/allow-dep-ab" expect substring 0 ok
check substring "permitió dep-a porque es parte de dep-ab" grep -q 'AVISO: dep-a trae scripts' "$tmp/substring.out"
check substring "corrió el script de dep-a sin permiso" test ! -e "$tmp/marks-substring/dep-a"
DBM_NPM_ALLOW_SCRIPTS="$tmp/allow-depxc" expect regex 0 dotted
check regex "permitió dep.c porque el punto coincide con depxc" grep -q 'AVISO: dep.c trae scripts' "$tmp/regex.out"
check regex "corrió el script de dep.c sin permiso" test ! -e "$tmp/marks-regex/dep.c"

# Lock con BOM UTF-8 (npm lo acepta): se lee igual y se sigue avisando del paquete con scripts.
cp -R "$tmp/ok" "$tmp/bom" && printf '\xef\xbb\xbf' | cat - "$tmp/ok/package-lock.json" > "$tmp/bom/package-lock.json"
expect bom 0 bom
check bom "no avisó del paquete con scripts en un lock con BOM" grep -q 'AVISO: dep-a trae scripts' "$tmp/bom.out"

# Lista de permitidos inexistente: falla.
DBM_NPM_ALLOW_SCRIPTS="$tmp/no-existe" expect noallowfile 1 ok

# Lock desincronizado (dep-b en package.json y no en el lock): falla y NO corre verify.
cp -R "$tmp/ok" "$tmp/desync"
sed -i 's#"dependencies":{#"dependencies":{"dep-b":"file:../dep-b-1.0.0.tgz",#' "$tmp/desync/package.json"
expect desync 1 desync verify
check desync "corrió npm run verify con el lock desincronizado" test ! -e "$tmp/marks-desync/verify"
check desync "el mensaje no explica la falla" grep -q 'npm ci falló' "$tmp/desync.out"

# Sin package-lock.json: falla antes de npm y no corre verify.
cp -R "$tmp/ok" "$tmp/nolock" && rm "$tmp/nolock/package-lock.json"
expect nolock 1 nolock verify
check nolock "corrió npm run verify sin lock" test ! -e "$tmp/marks-nolock/verify"

# Sin package.json: falla.
mkdir -p "$tmp/empty"
expect nopackage 1 empty verify

# El script pedido falla: npm-run.sh devuelve ese fallo (no lo traga).
cp -R "$tmp/ok" "$tmp/badscript"
expect badscript 1 badscript no-existe-este-script

# Casos de permisos (otro uid creó la caché o node_modules). Se prueba si los permisos rigen de verdad: con root y
# CAP_DAC_OVERRIDE todo es escribible y se omiten; root sin capacidades (el contenedor con --cap-drop ALL) los respeta.
mkdir -p "$tmp/probe" && chmod 555 "$tmp/probe"
perms_enforced=true
[ -w "$tmp/probe" ] && perms_enforced=false
chmod 755 "$tmp/probe"
if ! $perms_enforced; then echo "test-npm-run: AVISO: los permisos no rigen para este uid; se omiten los casos de permisos"; fi
# Caché no escribible: usa una caché temporal y lo avisa.
if $perms_enforced; then
  mkdir -p "$tmp/ro-cache/_cacache" && chmod 555 "$tmp/ro-cache/_cacache"
  npm_config_cache="$tmp/ro-cache" expect rocache 0 ok
  check rocache "no avisó de la caché no escribible" grep -q 'AVISO: la caché de npm' "$tmp/rocache.out"
  chmod 755 "$tmp/ro-cache/_cacache"
  # Caché con un directorio ajeno tres niveles adentro (como deja npm: _cacache/index-v5/<xx>): también se detecta.
  mkdir -p "$tmp/deep-cache/_cacache/index-v5/aa" && chmod 555 "$tmp/deep-cache/_cacache/index-v5/aa"
  npm_config_cache="$tmp/deep-cache" expect deepcache 0 ok
  check deepcache "no avisó de la caché con un directorio ajeno a tres niveles" grep -q 'AVISO: la caché de npm' "$tmp/deepcache.out"
  chmod 755 "$tmp/deep-cache/_cacache/index-v5/aa"
  # node_modules instalado por otro uid (simulado con un directorio sin escritura): falla con mensaje y no corre verify.
  cp -R "$tmp/ok" "$tmp/foreign" && chmod 555 "$tmp/foreign/node_modules/dep-a"
  expect foreign 1 foreign verify
  check foreign "corrió npm run verify con node_modules ajeno" test ! -e "$tmp/marks-foreign/verify"
  check foreign "el mensaje no explica la falla" grep -q 'no puede borrar node_modules' "$tmp/foreign.out"
  chmod 755 "$tmp/foreign/node_modules/dep-a"
fi

if [ "$failures" -ne 0 ]; then echo "test-npm-run: $failures caso(s) fallaron" >&2; exit 1; fi
echo "test-npm-run: todos los casos se comportan como se espera"
