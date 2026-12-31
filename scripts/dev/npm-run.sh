#!/usr/bin/env bash
# Instalación reproducible de las dependencias npm y, opcionalmente, un script de package.json (001 T008, 015 FR-015).
# Uso: npm-run.sh [<script> [-- <argumentos>]]   (en el directorio de package.json; por ejemplo `npm-run.sh verify` o
#   `npm-run.sh dev:web -- --host 0.0.0.0`: todo lo que sigue a <script> se pasa tal cual a `npm run`)
#   1. Exige package.json y package-lock.json y corre `npm ci`: borra node_modules e instala exactamente el lock. Si el lock
#      no coincide con package.json, falla y NO corre el script con dependencias viejas.
#   2. Cadena de suministro (OWASP Top 10:2025 A03): `npm ci --ignore-scripts`, así ningún paquete corre código al
#      instalarse. Solo los paquetes listados en scripts/dev/npm-install-scripts.allow (o en $DBM_NPM_ALLOW_SCRIPTS) corren
#      sus scripts de instalación, con `npm rebuild <paquete>`. Los paquetes con scripts que no están en la lista se avisan.
#   3. Sin hooks de git (HUSKY=0: verificar no instala hooks), sin `npm audit`, `fund` ni aviso de versiones (no consultan
#      la red; las vulnerabilidades las revisan OSV-Scanner y Trivy).
#   4. Si la caché de npm (npm_config_cache, en el volumen /cache) no es escribible por este uid (CI corre con 1001 y la
#      caché pudo crearla el 1000), usa una caché temporal y lo avisa.
# Salida: 0 si instala (y el script pasa); 1 con mensaje si falta un archivo, node_modules es de otro uid o falla npm ci o
# un rebuild; si no, el código del script.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
allow_file=${DBM_NPM_ALLOW_SCRIPTS:-$here/npm-install-scripts.allow}
export HUSKY=0 npm_config_update_notifier=false npm_config_audit=false npm_config_fund=false

# fail <mensaje>: imprime el mensaje en stderr con el prefijo del script y termina con 1.
fail() {
  echo "npm-run: $1" >&2
  exit 1
}

# ensure_cache: deja npm_config_cache en un directorio escribible por el uid actual. Por qué: npm falla con EACCES a mitad de
# la instalación si un subdirectorio de la caché es de otro uid. Efecto: puede exportar una caché temporal (se borra al salir).
ensure_cache() {
  local cache=${npm_config_cache:-}
  [ -n "$cache" ] || return 0
  if mkdir -p "$cache" 2>/dev/null && [ -w "$cache" ] && [ -z "$(find "$cache" -maxdepth 3 -type d ! -writable -print -quit 2>/dev/null)" ]; then
    return 0
  fi
  npm_tmp_cache=$(mktemp -d)
  trap 'rm -rf "$npm_tmp_cache"' EXIT
  echo "AVISO: la caché de npm ($cache) no es escribible por el uid $(id -u); se usa una caché temporal"
  export npm_config_cache=$npm_tmp_cache
}

# check_node_modules: falla con un mensaje claro si node_modules tiene directorios que este uid no puede escribir (lo
# instaló otro uid, por ejemplo el contenedor con otro DBM_UID). Por qué: `npm ci` borra node_modules y fallaría con un
# EACCES confuso a mitad del borrado. Complejidad: O(d); d = directorios de node_modules.
check_node_modules() {
  local blocked
  [ -d node_modules ] || return 0
  blocked=$(find node_modules -type d ! -writable -print -quit 2>/dev/null)
  [ -z "$blocked" ] || fail "npm ci no puede borrar node_modules: $blocked no es escribible por el uid $(id -u) (lo instaló otro usuario); borralo con ese usuario y volvé a correr"
}

# allowed_packages: lista los paquetes de la lista blanca (uno por línea; sin comentarios ni líneas vacías).
allowed_packages() {
  [ -f "$allow_file" ] || fail "no existe la lista de scripts de instalación permitidos: $allow_file"
  sed -e 's/#.*//' -e 's/[[:space:]]//g' "$allow_file" | grep -v '^$' || true
}

# packages_with_install_scripts: nombres de los paquetes que el lock marca con hasInstallScript (lockfile v2 o v3).
packages_with_install_scripts() {
  python3 -c '
import json, sys
lock = json.load(open("package-lock.json", encoding="utf-8-sig"))  # utf-8-sig: tolera un BOM, que npm acepta
names = set()
for path, meta in lock.get("packages", {}).items():
    if path and meta.get("hasInstallScript"):
        names.add(meta.get("name") or path.rsplit("node_modules/", 1)[-1])
print("\n".join(sorted(names)))'
}

# run_allowed_scripts: corre los scripts de instalación de los paquetes permitidos que estén instalados y avisa de los que
# tienen scripts pero no están permitidos (quedan instalados sin correrlos). Errores: termina con 1 si no puede leer
# package-lock.json (falta, es ilegible o tiene JSON inválido) o si falla un rebuild. Por qué: sin el lock no se sabe
# qué paquetes traen scripts; callar el aviso sería peor que fallar.
run_allowed_scripts() {
  local allowed with_scripts name
  allowed=$(allowed_packages)
  with_scripts=$(packages_with_install_scripts) || fail "no se pudo leer package-lock.json para buscar scripts de instalación (ver el error arriba)"
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    if grep -qxF "$name" <<< "$allowed"; then continue; fi
    echo "AVISO: $name trae scripts de instalación y no está en $(basename "$allow_file"): se instaló sin correrlos"
  done <<< "$with_scripts"
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    if [ ! -d "node_modules/$name" ]; then
      echo "AVISO: $name está en $(basename "$allow_file") pero no está instalado"
      continue
    fi
    echo "npm-run: scripts de instalación permitidos de $name"
    npm rebuild --ignore-scripts=false "$name" || fail "falló npm rebuild $name"
  done <<< "$allowed"
}

[ -f package.json ] || fail "no hay package.json en $PWD"
[ -f package-lock.json ] || fail "falta package-lock.json en $PWD: npm ci lo exige para instalar de forma reproducible"
ensure_cache
check_node_modules
if ! npm ci --ignore-scripts; then
  fail "npm ci falló en $PWD (lock desincronizado con package.json, red o permisos: ver el error de npm arriba): no se corre ${1:+npm run $1 }con dependencias viejas"
fi
run_allowed_scripts
# Sin `exec`: así corre el trap que borra la caché temporal; con `set -e`, el código del script es el de salida.
if [ "$#" -gt 0 ]; then
  npm run "$@"
fi
