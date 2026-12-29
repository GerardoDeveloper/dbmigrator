#!/usr/bin/env bash
# Prueba de scripts/dev/check-chromium-pin.py (015 T022): versión igual pasa; versión distinta, pin ausente, navegador
# ausente, nombre repetido en tools.lock y JSON roto fallan con un mensaje claro; las comillas del shell se aceptan.
# Corre en `make verify`.
# Salida: 0 si todos los casos se comportan como se espera; 1 si alguno no.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
check=$here/check-chromium-pin.py
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0

# expect <nombre> <código esperado> <texto esperado> <tools.lock> <browsers.json>: corre el control y compara.
expect() {
  local out rc
  out=$(python3 "$check" "$4" "$5" 2>&1); rc=$?
  if [ "$rc" -ne "$2" ] || ! grep -qF -- "$3" <<< "$out"; then
    echo "FALLA: $1 (código $rc, esperado $2; se esperaba «$3»)"; echo "    ${out//$'\n'/$'\n'    }"; fails=$((fails + 1))
  else
    echo "ok: $1"
  fi
}

printf '# comentario\nNODE_VERSION=24.21.0\nCHROMIUM_VERSION=161.0.8219.4\n' > "$tmp/lock"
printf 'NODE_VERSION=24.21.0\n' > "$tmp/lock-sin"
browsers() { printf '{"browsers":[{"name":"chromium-headless-shell","browserVersion":"1.0"},{"name":"chromium","browserVersion":"%s"}]}' "$1"; }
browsers 161.0.8219.4 > "$tmp/same.json"
browsers 162.0.1.1 > "$tmp/newer.json"
printf '{"browsers":[{"name":"firefox","browserVersion":"162.0.1"}]}' > "$tmp/no-chromium.json"
printf '{"browsers": [' > "$tmp/broken.json"

expect "versión igual pasa" 0 "coincide" "$tmp/lock" "$tmp/same.json"
expect "Playwright nuevo sin subir el pin falla" 1 "espera 162.0.1.1" "$tmp/lock" "$tmp/newer.json"
expect "sin CHROMIUM_VERSION falla" 1 "falta CHROMIUM_VERSION" "$tmp/lock-sin" "$tmp/same.json"
expect "sin la entrada chromium falla" 1 "falta la entrada chromium" "$tmp/lock" "$tmp/no-chromium.json"
# tools.lock se lee como el shell: comillas simples o dobles alrededor del valor no cambian la versión.
printf "CHROMIUM_VERSION='161.0.8219.4'\n" > "$tmp/lock-simple"
printf 'CHROMIUM_VERSION="161.0.8219.4"\n' > "$tmp/lock-doble"
expect "pin entre comillas simples pasa" 0 "coincide" "$tmp/lock-simple" "$tmp/same.json"
expect "pin entre comillas dobles pasa" 0 "coincide" "$tmp/lock-doble" "$tmp/same.json"
# Un nombre repetido es un error aunque los valores coincidan o el repetido no sea el pin de Chromium.
printf 'CHROMIUM_VERSION=161.0.8219.4\nCHROMIUM_VERSION=161.0.8219.4\n' > "$tmp/lock-dup-igual"
printf 'NODE_VERSION=24.21.0\nCHROMIUM_VERSION=161.0.8219.4\nNODE_VERSION=24.22.0\n' > "$tmp/lock-dup-otro"
expect "pin repetido con el mismo valor falla" 1 "CHROMIUM_VERSION ya está asignado" "$tmp/lock-dup-igual" "$tmp/same.json"
# Con valores distintos el shell (`.` en install-tool.sh) instalaría el último y Playwright espera el primero.
printf 'CHROMIUM_VERSION=161.0.8219.4\nCHROMIUM_VERSION=162.0.1.1\n' > "$tmp/lock-dup-distinto"
expect "pin repetido con otro valor falla" 1 "CHROMIUM_VERSION ya está asignado" "$tmp/lock-dup-distinto" "$tmp/same.json"
expect "otro nombre repetido falla" 1 "NODE_VERSION ya está asignado" "$tmp/lock-dup-otro" "$tmp/same.json"
expect "JSON roto falla" 1 "no se pudo leer" "$tmp/lock" "$tmp/broken.json"
expect "browsers.json ausente falla" 1 "no se pudo leer" "$tmp/lock" "$tmp/no-existe.json"
# El pin real del repo tiene que poder leerse (control positivo sobre el archivo verdadero).
expect "tools.lock del repo tiene el pin" 0 "coincide" "$here/../../docker/dev/tools.lock" \
  <(browsers "$(sed -n 's/^CHROMIUM_VERSION=//p' "$here/../../docker/dev/tools.lock")")

if [ "$fails" -gt 0 ]; then echo "test-check-chromium-pin: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-check-chromium-pin: todos los casos pasaron"
