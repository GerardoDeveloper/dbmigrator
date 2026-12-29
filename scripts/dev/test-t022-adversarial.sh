#!/usr/bin/env bash
# Pruebas adversariales de 015 T022 (test-breaker, ronda 1): e2e-web.sh con un servidor ajeno en el puerto y con SIGTERM a
# mitad de la espera; check-claude-deny.py con una lista vacía; check-chromium-pin.py con el pin duplicado (tools.lock se
# carga con `.` en install-tool.sh, así que manda la última asignación). Salida: 0 si todo se comporta según la spec.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
tmp=$(mktemp -d)
fails=0
foreign_pid=""
# Cerramos por PID todo lo que levantamos, pase lo que pase.
trap '[ -n "$foreign_pid" ] && kill "$foreign_pid" 2>/dev/null; rm -rf "$tmp"' EXIT

ok() { echo "ok: $1"; }
ko() { echo "FALLA: $1"; fails=$((fails + 1)); }

port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
url="http://127.0.0.1:$port/"

# project <dir> <dev:web> <test:e2e:web>: proyecto npm sin dependencias (mismo molde que test-e2e-web.sh).
project() {
  mkdir -p "$1"
  python3 - "$1" "$2" "$3" <<'PY'
import json, sys
d, dev, test = sys.argv[1:]
json.dump({"name": "fake", "version": "0.0.0", "private": True,
           "scripts": {"dev:web": dev, "test:e2e:web": test}}, open(f"{d}/package.json", "w"))
json.dump({"name": "fake", "version": "0.0.0", "lockfileVersion": 3, "requires": True,
           "packages": {"": {"name": "fake", "version": "0.0.0"}}}, open(f"{d}/package-lock.json", "w"))
PY
}

# ---- 1. Servidor ajeno ya escuchando: las pruebas no pueden correr contra él ----
# El servidor propio no llega a escuchar (como `ng serve` con el puerto ocupado: tarda y sale con error).
mkdir -p "$tmp/foreign-root"; echo ajeno > "$tmp/foreign-root/index.html"
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$tmp/foreign-root" >/dev/null 2>&1 &
foreign_pid=$!
for _ in $(seq 40); do curl -fsS -o /dev/null --noproxy 127.0.0.1 "$url" 2>/dev/null && break; sleep 0.25; done
project "$tmp/foreign" "sleep 3; echo 'Port $port is already in use'; exit 1" "touch ran"
(cd "$tmp/foreign" && env DBM_CHROMIUM=/bin/true DBM_WEB_BASE_URL="$url" DBM_DEV_WEB_TIMEOUT=10 DBM_DEV_WEB_GRACE=1 \
  bash "$here/e2e-web.sh" >"$tmp/foreign.out" 2>&1); rc=$?
if [ -e "$tmp/foreign/ran" ] || [ "$rc" -eq 0 ]; then
  ko "servidor-ajeno: e2e-web.sh corrió las pruebas contra un servidor que no es el suyo (código $rc)"
else ok "servidor-ajeno"; fi
kill "$foreign_pid" 2>/dev/null; wait "$foreign_pid" 2>/dev/null; foreign_pid=""

# ---- 2. SIGTERM durante la espera: sale con 143 y no deja vivo al servidor ----
project "$tmp/sigterm" "sh -c 'sleep 300 & echo \$! > pids; wait'" "touch ran"
(cd "$tmp/sigterm" && exec env DBM_CHROMIUM=/bin/true DBM_WEB_BASE_URL="$url" DBM_DEV_WEB_TIMEOUT=60 DBM_DEV_WEB_GRACE=1 \
  bash "$here/e2e-web.sh" >"$tmp/sigterm.out" 2>&1) &
script_pid=$!
for _ in $(seq 80); do [ -s "$tmp/sigterm/pids" ] && break; sleep 0.25; done
kill -TERM "$script_pid"; wait "$script_pid"; rc=$?
leftover=$(cat "$tmp/sigterm/pids" 2>/dev/null)
if [ "$rc" -ne 143 ] || { [ -n "$leftover" ] && kill -0 "$leftover" 2>/dev/null; } || [ -e "$tmp/sigterm/ran" ]; then
  ko "sigterm-en-espera: código $rc (esperado 143) o quedó vivo el PID $leftover"
  [ -n "$leftover" ] && kill "$leftover" 2>/dev/null
else ok "sigterm-en-espera"; fi

# ---- 3. check-claude-deny con una lista sin comandos: no puede declarar cubierta la publicación ----
: > "$tmp/empty.required"
printf '{"permissions":{"allow":[],"deny":[]}}\n' > "$tmp/nothing.json"
out=$(python3 "$here/check-claude-deny.py" "$tmp/nothing.json" "$tmp/empty.required" 2>&1); rc=$?
if [ "$rc" -eq 0 ]; then ko "lista-vacía: settings sin ninguna regla pasa con código 0 («$out»)"; else ok "lista-vacía"; fi

# ---- 4. check-claude-deny con solo controles positivos: tampoco hay nada de publicación ni firma que comprobar ----
printf 'allow|ciclo|make verify\n' > "$tmp/allow-only.required"
printf '{"permissions":{"allow":["Bash(make verify)"],"deny":[]}}\n' > "$tmp/allow-only.json"
out=$(python3 "$here/check-claude-deny.py" "$tmp/allow-only.json" "$tmp/allow-only.required" 2>&1); rc=$?
if [ "$rc" -eq 0 ]; then ko "solo-allow: deny vacío pasa con código 0"; else ok "solo-allow"; fi

# ---- 5. check-chromium-pin con el pin duplicado: el shell (`.` en install-tool.sh) se queda con el último ----
printf 'CHROMIUM_VERSION=161.0.8219.4\nCHROMIUM_VERSION=162.0.1.1\n' > "$tmp/dup.lock"
printf '{"browsers":[{"name":"chromium","browserVersion":"161.0.8219.4"}]}' > "$tmp/b.json"
sourced=$(bash -c '. "$1"; echo "$CHROMIUM_VERSION"' _ "$tmp/dup.lock")
out=$(python3 "$here/check-chromium-pin.py" "$tmp/dup.lock" "$tmp/b.json" 2>&1); rc=$?
if [ "$rc" -eq 0 ]; then
  ko "pin-duplicado: pasa con código 0 aunque la imagen instalaría $sourced y Playwright espera 161.0.8219.4"
else ok "pin-duplicado"; fi

# ---- 6. check-chromium-pin con comillas y espacios: el valor que ve el shell es el que se compara ----
printf "CHROMIUM_VERSION='161.0.8219.4'\n" > "$tmp/single.lock"
sourced=$(bash -c '. "$1"; echo "$CHROMIUM_VERSION"' _ "$tmp/single.lock")
out=$(python3 "$here/check-chromium-pin.py" "$tmp/single.lock" "$tmp/b.json" 2>&1); rc=$?
if [ "$sourced" = "161.0.8219.4" ] && [ "$rc" -ne 0 ]; then
  ko "pin-comillas-simples: el shell lee $sourced pero el control falla («$out»)"
else ok "pin-comillas-simples"; fi

if [ "$fails" -gt 0 ]; then echo "test-t022-adversarial: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-t022-adversarial: todos los casos pasaron"
