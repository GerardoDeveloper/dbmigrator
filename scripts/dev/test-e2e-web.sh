#!/usr/bin/env bash
# Prueba de scripts/dev/e2e-web.sh (015 T022) con un proyecto npm falso, sin Angular ni Chromium: el servidor de prueba es
# `python3 -m http.server` detrás de un `sh` (así hay un nieto que también tiene que morir). Casos: pruebas que pasan y que
# fallan (el código se propaga), servidor que muere antes de responder, servidor que nunca responde (tope), servidor que
# ignora SIGTERM (SIGKILL tras la gracia), Chromium ausente, servidor ajeno ya escuchando, SIGTERM durante la espera (sale
# con 143), puerto de DBM_WEB_BASE_URL pasado al servidor, host que no se resuelve y dirección inválida. En todos, ningún
# proceso del servidor queda vivo.
# Corre en `make verify`. Salida: 0 si todos los casos se comportan como se espera; 1 si alguno no.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
script=$here/e2e-web.sh
tmp=$(mktemp -d)
fails=0
foreign_pid=""
# Cerramos por PID todo lo que levantamos, pase lo que pase.
trap '[ -n "$foreign_pid" ] && kill "$foreign_pid" 2>/dev/null; rm -rf "$tmp"' EXIT

# free_port: imprime un puerto TCP libre de 127.0.0.1 (lo elige el SO).
free_port() {
  python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'
}
port=$(free_port)
url="http://127.0.0.1:$port/"
# Comando de servidor real: anota el PID del nieto (python) para comprobar después que murió.
serve="sh -c 'python3 -m http.server $port --bind 127.0.0.1 & echo \$! > pids; wait'"

# project <dir> <dev:web> <test:e2e:web>: arma un proyecto npm sin dependencias con esos dos scripts.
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

# no_leftovers <dir>: 0 si ningún PID anotado en <dir>/pids sigue vivo y el puerto quedó libre.
no_leftovers() {
  local pid
  if [ -f "$1/pids" ]; then
    while IFS= read -r pid; do kill -0 "$pid" 2>/dev/null && return 1; done < "$1/pids"
  fi
  ! curl -fsS -o /dev/null --max-time 1 --noproxy 127.0.0.1 "$url" 2>/dev/null
}

# run_case <nombre> <código esperado> <texto esperado o ""> <dev:web> <test:e2e:web> [VAR=valor...]: corre e2e-web.sh.
run_case() {
  local name=$1 want=$2 text=$3 dir="$tmp/$1" out rc
  project "$dir" "$4" "$5"; shift 5
  out=$(cd "$dir" && env DBM_CHROMIUM=/bin/true DBM_WEB_BASE_URL="$url" DBM_DEV_WEB_TIMEOUT=20 DBM_DEV_WEB_GRACE=2 "$@" \
    bash "$script" 2>&1); rc=$?
  if [ "$rc" -ne "$want" ] || { [ -n "$text" ] && ! grep -qF -- "$text" <<< "$out"; }; then
    echo "FALLA: $name (código $rc, esperado $want; se esperaba «$text»)"; echo "$out" | tail -n 15 | sed 's/^/    /'
    fails=$((fails + 1))
  elif ! no_leftovers "$dir"; then
    echo "FALLA: $name: quedó vivo un proceso del servidor o el puerto $port"; fails=$((fails + 1))
  else
    echo "ok: $name"
  fi
}

run_case pasa 0 "el servidor responde" "$serve" "curl -fsS --noproxy 127.0.0.1 -o /dev/null \$DBM_WEB_BASE_URL"
run_case pruebas-fallan 7 "" "$serve" "exit 7"
run_case servidor-muere 1 "terminó antes de responder" "echo boom-servidor; exit 3" "touch ran"
[ ! -e "$tmp/servidor-muere/ran" ] || { echo "FALLA: servidor-muere corrió las pruebas"; fails=$((fails + 1)); }
run_case sin-respuesta 1 "no respondió" "sh -c 'sleep 300 & echo \$! > pids; wait'" "touch ran" DBM_DEV_WEB_TIMEOUT=2
[ ! -e "$tmp/sin-respuesta/ran" ] || { echo "FALLA: sin-respuesta corrió las pruebas"; fails=$((fails + 1)); }
# Un SIGTERM ignorado se hereda por exec: el servidor solo cae con el SIGKILL posterior a la gracia.
run_case ignora-sigterm 0 "se fuerza con SIGKILL" \
  "sh -c 'trap \"\" TERM; python3 -m http.server $port --bind 127.0.0.1 & echo \$! > pids; wait'" "true"
run_case sin-chromium 1 "falta Chromium" "$serve" "true" DBM_CHROMIUM=
run_case server-log 0 "" "sh -c 'echo marca-del-log; exec python3 -m http.server $port --bind 127.0.0.1'" \
  "grep -q marca-del-log reports/dev-web/server.log"


# Servidor ajeno ya escuchando: las pruebas no pueden correr contra él. El servidor propio no llega a escuchar (como
# `ng serve` con el puerto ocupado: tarda y sale con error).
mkdir -p "$tmp/foreign-root"; echo ajeno > "$tmp/foreign-root/index.html"
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$tmp/foreign-root" >/dev/null 2>&1 &
foreign_pid=$!
for _ in $(seq 40); do curl -fsS -o /dev/null --noproxy 127.0.0.1 "$url" 2>/dev/null && break; sleep 0.25; done
project "$tmp/servidor-ajeno" "sleep 3; echo 'Port $port is already in use'; exit 1" "touch ran"
out=$(cd "$tmp/servidor-ajeno" && env DBM_CHROMIUM=/bin/true DBM_WEB_BASE_URL="$url" DBM_DEV_WEB_TIMEOUT=10 \
  DBM_DEV_WEB_GRACE=1 bash "$script" 2>&1); rc=$?
kill "$foreign_pid" 2>/dev/null; wait "$foreign_pid" 2>/dev/null; foreign_pid=""
if [ "$rc" -ne 1 ] || [ -e "$tmp/servidor-ajeno/ran" ] || ! grep -qF "ya hay algo escuchando" <<< "$out"; then
  echo "FALLA: servidor-ajeno: código $rc (esperado 1) o corrió las pruebas contra el servidor ajeno"
  echo "$out" | tail -n 15 | sed 's/^/    /'; fails=$((fails + 1))
else
  echo "ok: servidor-ajeno"
fi

# SIGTERM durante la espera: sale con 143, no corre las pruebas y no deja vivo al servidor.
project "$tmp/sigterm" "sh -c 'sleep 300 & echo \$! > pids; wait'" "touch ran"
(cd "$tmp/sigterm" && exec env DBM_CHROMIUM=/bin/true DBM_WEB_BASE_URL="$url" DBM_DEV_WEB_TIMEOUT=60 DBM_DEV_WEB_GRACE=1 \
  bash "$script" >"$tmp/sigterm.out" 2>&1) &
script_pid=$!
for _ in $(seq 80); do [ -s "$tmp/sigterm/pids" ] && break; sleep 0.25; done
kill -TERM "$script_pid"; wait "$script_pid"; rc=$?
if [ "$rc" -ne 143 ] || [ ! -s "$tmp/sigterm/pids" ] || ! no_leftovers "$tmp/sigterm" || [ -e "$tmp/sigterm/ran" ]; then
  echo "FALLA: sigterm-en-espera: código $rc (esperado 143), el servidor no arrancó o quedó vivo, o corrió las pruebas"
  fails=$((fails + 1))
  [ -s "$tmp/sigterm/pids" ] && kill "$(cat "$tmp/sigterm/pids")" 2>/dev/null
else
  echo "ok: sigterm-en-espera"
fi

# El puerto de DBM_WEB_BASE_URL llega al servidor como `-- --port N`: el servidor de prueba escucha solo en el que recibe
# (sin el argumento, http.server usaría el 8000 y la espera vencería).
other_port=$(free_port)
run_case puerto-de-la-url 0 "el servidor responde en http://127.0.0.1:$other_port/" \
  "sh -c 'echo \"\$2\" > port-arg; python3 -m http.server \"\$2\" --bind 127.0.0.1 & echo \$! > pids; wait' _" \
  "true" DBM_WEB_BASE_URL="http://127.0.0.1:$other_port/" DBM_DEV_WEB_TIMEOUT=10
[ "$(cat "$tmp/puerto-de-la-url/port-arg" 2>/dev/null)" = "$other_port" ] \
  || { echo "FALLA: puerto-de-la-url: el servidor no recibió --port $other_port"; fails=$((fails + 1)); }

# Un host que no resuelve (curl 6) no es «ya hay algo escuchando». Sin proxy en el entorno: con proxy, curl le pregunta
# a él y el código sería otro.
run_case host-no-resuelve 1 "no se resuelve el host de http://dbm-no-resuelve.invalid:$port/" "$serve" "touch ran" \
  DBM_WEB_BASE_URL="http://dbm-no-resuelve.invalid:$port/" http_proxy= HTTP_PROXY= https_proxy= HTTPS_PROXY= \
  all_proxy= ALL_PROXY=
[ ! -e "$tmp/host-no-resuelve/ran" ] || { echo "FALLA: host-no-resuelve corrió las pruebas"; fails=$((fails + 1)); }
run_case url-invalida 1 "no es una dirección http(s)://host[:puerto]/" "$serve" "touch ran" DBM_WEB_BASE_URL="127.0.0.1:$port"
[ ! -e "$tmp/url-invalida/ran" ] || { echo "FALLA: url-invalida corrió las pruebas"; fails=$((fails + 1)); }

if [ "$fails" -gt 0 ]; then echo "test-e2e-web: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-e2e-web: todos los casos pasaron"
