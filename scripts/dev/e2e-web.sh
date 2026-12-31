#!/usr/bin/env bash
# Prueba web en Chromium (015 T022, FR-030): comprueba que el puerto esté libre, levanta `npm run dev:web` (Angular; el IPC
# simulado nace con 001 T020), espera a que responda, corre `npm run test:e2e:web` y siempre baja el servidor. Corre en el
# perfil test-e2e (`make test-e2e-web`), cuya imagen trae Chromium fijado en DBM_CHROMIUM. No reemplaza a `make test-e2e`
# (tauri-driver, 015 T011): Chromium no es el WebView.
# Uso: e2e-web.sh   (en el directorio de package.json)
# Entorno (opcional):
#   DBM_WEB_BASE_URL     URL que tiene que responder (por defecto http://127.0.0.1:4200/); la misma variable la lee
#                        playwright.config.ts como baseURL de las pruebas, por eso se exporta. Su puerto (o el de su
#                        esquema si no lo trae) se le pasa al servidor con `npm run dev:web -- --port N`.
#   DBM_DEV_WEB_TIMEOUT  segundos máximos de espera al servidor (por defecto 180: la primera compilación de Angular).
#   DBM_DEV_WEB_GRACE    segundos entre SIGTERM y SIGKILL al bajar el servidor (por defecto 10).
# Efectos: npm ci (scripts/dev/npm-run.sh); log del servidor en reports/dev-web/server.log.
# Salida: el código de `npm run test:e2e:web`; 1 si falta Chromium, si DBM_WEB_BASE_URL no es http(s)://host[:puerto]/…,
# si su host no se resuelve, si el puerto de DBM_WEB_BASE_URL ya está ocupado, si
# falla npm ci o si el servidor muere o no responde a tiempo (en esos casos las pruebas no corren).
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export DBM_WEB_BASE_URL=${DBM_WEB_BASE_URL:-http://127.0.0.1:4200/}
timeout_s=${DBM_DEV_WEB_TIMEOUT:-180}
grace_s=${DBM_DEV_WEB_GRACE:-10}
log_dir=reports/dev-web
poll_s=0.25
server_pid=""
# Códigos de curl: «no se pudo conectar» es el único que prueba que nadie escucha en el puerto; «no se pudo resolver el
# host» dice que la dirección está mal, no que el puerto esté ocupado.
curl_couldnt_connect=7
curl_couldnt_resolve=6
# Puertos por defecto de cada esquema, para una DBM_WEB_BASE_URL sin puerto explícito.
default_http_port=80
default_https_port=443

# fail <mensaje>: imprime el mensaje con el prefijo del script y termina con 1 (el trap baja el servidor).
fail() {
  echo "e2e-web: $1" >&2
  exit 1
}

# group_alive: 0 si queda algún proceso del grupo del servidor (npm, sh, ng y sus hijos).
group_alive() {
  kill -0 -- "-$server_pid" 2>/dev/null
}

# wait_group_gone: espera hasta DBM_DEV_WEB_GRACE a que no quede ningún proceso del grupo del servidor. Retorno: 0 si el
# grupo desapareció; 1 si venció la espera. Efectos: solo sondea con group_alive.
wait_group_gone() {
  local deadline=$((SECONDS + grace_s))
  while group_alive && [ "$SECONDS" -lt "$deadline" ]; do sleep "$poll_s"; done
  ! group_alive
}

# stop_server: baja el grupo entero del servidor: SIGTERM, espera hasta DBM_DEV_WEB_GRACE y, si sigue vivo, SIGKILL y otra
# espera igual. Por qué el grupo y no el PID: `npm run` lanza sh y ng como hijos, que sobrevivirían al padre. Por qué se
# espera también después del SIGKILL: la señal se entrega de forma asíncrona y `wait` solo cubre a npm; sin esperar al
# grupo, el script volvía con un nieto todavía vivo y el puerto ocupado. Corre en el trap EXIT.
stop_server() {
  [ -n "$server_pid" ] || return 0
  kill -TERM -- "-$server_pid" 2>/dev/null || return 0
  if ! wait_group_gone; then
    echo "e2e-web: el servidor no terminó con SIGTERM en ${grace_s}s; se fuerza con SIGKILL" >&2
    kill -KILL -- "-$server_pid" 2>/dev/null || true
    wait_group_gone || echo "e2e-web: quedan procesos del grupo $server_pid ${grace_s}s después del SIGKILL" >&2
  fi
  wait "$server_pid" 2>/dev/null || true
}

# probe_url: hace un GET a DBM_WEB_BASE_URL con tope de 2 s y sin proxy. Sin parámetros: lee DBM_WEB_BASE_URL.
# Retorno: el código de salida de curl; 0 si respondió 2xx. Otros valores: 7 si nadie escucha (el único que prueba que el
# puerto está libre), 22 si respondió 4xx o 5xx (curl -f) y 28 si venció el tope. Efectos: una petición HTTP; no escribe
# nada ni reintenta. Por qué sin proxy: un proxy podría contestar por el puerto y tapar si el servidor local está arriba.
probe_url() {
  curl -fsS -o /dev/null --max-time 2 --noproxy 127.0.0.1,localhost,::1 "$DBM_WEB_BASE_URL" 2>/dev/null
}

# require_free_port: sin parámetros. Si algo ya acepta conexiones en DBM_WEB_BASE_URL, termina con 1 (vía fail, que deja
# que el trap EXIT corra); si el puerto está libre, vuelve con 0. Efectos: una petición con probe_url; no levanta ni
# baja procesos. Por qué: si otro servidor (un `make dev-web` olvidado, otro proyecto) ocupa el puerto, `ng serve` no puede
# escuchar y wait_ready vería responder al ajeno; las pruebas correrían contra un renderer que no es este. Cualquier
# resultado de curl que no sea «no se pudo conectar» cuenta como ocupado: ante la duda, no se prueba. Límite: la revisión
# no es atómica. Otro proceso puede tomar el puerto entre esta revisión y el arranque; en ese caso el servidor propio
# muere y wait_ready lo informa.
require_free_port() {
  local rc=0
  probe_url || rc=$?
  case $rc in
    "$curl_couldnt_connect") ;;
    "$curl_couldnt_resolve") fail "no se resuelve el host de $DBM_WEB_BASE_URL (curl $rc): revisá DBM_WEB_BASE_URL" ;;
    *) fail "ya hay algo escuchando en $DBM_WEB_BASE_URL (curl $rc): bajalo o usá otro puerto con DBM_WEB_BASE_URL" ;;
  esac
}

# url_port: sin parámetros. Imprime en stdout el puerto de DBM_WEB_BASE_URL: el explícito, o el del esquema (80 para http,
# 443 para https) si la dirección no lo trae. Errores: termina con 1 (vía fail) si la dirección no es
# http(s)://host[:puerto][/…]. No mira si el host se resuelve: eso lo revisa require_free_port con curl. Efectos: ninguno
# fuera de stdout. Por qué: el servidor tiene que escuchar donde las pruebas lo van a buscar; sin pasarle el puerto,
# `ng serve` sigue en 4200 aunque la dirección diga otro.
url_port() {
  local re='^(https?)://([^/:?#]+|\[[^]/]+\])(:([0-9]+))?([/?#].*)?$'
  [[ $DBM_WEB_BASE_URL =~ $re ]] || fail "DBM_WEB_BASE_URL no es una dirección http(s)://host[:puerto]/: '$DBM_WEB_BASE_URL'"
  if [ -n "${BASH_REMATCH[4]}" ]; then
    echo "${BASH_REMATCH[4]}"
  elif [ "${BASH_REMATCH[1]}" = https ]; then
    echo "$default_https_port"
  else
    echo "$default_http_port"
  fi
}

# wait_ready: espera hasta que DBM_WEB_BASE_URL responda 2xx, con tope de DBM_DEV_WEB_TIMEOUT. Sin espera fija: sondea y
# corta apenas responde, o apenas el servidor muere (no tiene sentido esperar el tope). Errores: termina con 1.
wait_ready() {
  local deadline=$((SECONDS + timeout_s))
  while [ "$SECONDS" -lt "$deadline" ]; do
    kill -0 "$server_pid" 2>/dev/null \
      || fail "el servidor (npm run dev:web) terminó antes de responder; últimas líneas de $log_dir/server.log:$(printf '\n'; tail -n 20 "$log_dir/server.log")"
    # La respuesta solo cuenta si el servidor propio sigue vivo después de darla: si murió en el medio, contestó otro.
    if probe_url && kill -0 "$server_pid" 2>/dev/null; then
      echo "e2e-web: el servidor responde en $DBM_WEB_BASE_URL"
      return 0
    fi
    sleep "$poll_s"
  done
  fail "el servidor no respondió en $DBM_WEB_BASE_URL en ${timeout_s}s (ver $log_dir/server.log)"
}

[ -n "${DBM_CHROMIUM:-}" ] && [ -x "$DBM_CHROMIUM" ] \
  || fail "falta Chromium (DBM_CHROMIUM='${DBM_CHROMIUM:-}'): corré esto en el perfil test-e2e con \`make test-e2e-web\`"
web_port=$(url_port) || exit 1
require_free_port
bash "$here/npm-run.sh"
mkdir -p "$log_dir"
trap stop_server EXIT
# Con un trap de señal, bash sale por `exit` y corre el trap EXIT: así Ctrl-C o un `docker stop` también bajan el servidor.
trap 'exit 130' INT
trap 'exit 143' TERM
# setsid: el servidor encabeza su propio grupo de procesos (su PID es el PGID), para bajarlo entero en stop_server.
setsid npm run dev:web -- --port "$web_port" > "$log_dir/server.log" 2>&1 &
server_pid=$!
wait_ready
# Último comando: su código es el de salida del script (con set -e, también si falla) y después corre el trap EXIT.
npm run test:e2e:web
