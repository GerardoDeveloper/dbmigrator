#!/usr/bin/env bash
# Prueba adversarial del oráculo de tests/e2e/web-shell.spec.ts (015 T022, FR-030; test-breaker, ronda 1): sirve páginas
# sembradas con una falla cada una (misma estructura accesible que la pantalla real) y exige que la prueba del renderer
# FALLE. Casos: console.assert fallido, error de consola poco después de la carga, rechazo sin atrapar y worker que escribe
# un error, lanza y pide un recurso inexistente. Requiere DBM_CHROMIUM (perfil test-e2e o Chromium del anfitrión).
# Uso: test-e2e-web-oracle-adversarial.sh   (en el directorio de package.json). Salida: 0 si la prueba detecta todo.
set -uo pipefail
[ -x "${DBM_CHROMIUM:-}" ] || { echo "falta DBM_CHROMIUM" >&2; exit 2; }
tmp=$(mktemp -d)
srv=""
trap '[ -n "$srv" ] && kill "$srv" 2>/dev/null; rm -rf "$tmp"' EXIT
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
fails=0

# seed <caso> <js>: página con lang, título, main y h1 como la real, más el JS de la falla sembrada.
seed() {
  mkdir -p "$tmp/$1"
  printf '<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><title>DBMigrator</title><link rel="icon" href="data:,"></head><body><main><h1>DBMigrator</h1></main><script>%s</script></body></html>\n' "$2" > "$tmp/$1/index.html"
}

# must_fail <caso> <texto>...: corre solo la prueba del renderer contra la página sembrada. Pasa solo si Playwright arrancó
# y corrió esa prueba, la prueba falló (código 1, «1 failed») y el log trae cada <texto>: el mensaje de la aserción que
# tenía que romperse y lo sembrado. Así un Playwright que no arranca, una página que no se sirve o una falla por otra
# causa no cuentan como detección.
must_fail() {
  local name=$1 rc=0 missing="" text served=""
  shift
  python3 -m http.server "$port" --bind 127.0.0.1 --directory "$tmp/$name" >/dev/null 2>&1 & srv=$!
  for _ in $(seq 40); do
    curl -fsS -o /dev/null --noproxy 127.0.0.1 "http://127.0.0.1:$port/" 2>/dev/null && { served=1; break; }
    sleep 0.25
  done
  if [ -n "$served" ]; then
    DBM_WEB_BASE_URL="http://127.0.0.1:$port/" npx playwright test -g "renderer abre" --reporter=line \
      --output="$tmp/out-$name" >"$tmp/$name.log" 2>&1 || rc=$?
  fi
  kill "$srv" 2>/dev/null; wait "$srv" 2>/dev/null; srv=""
  [ -n "$served" ] || { echo "FALLA: $name: la página sembrada no se sirvió"; fails=$((fails + 1)); return; }
  # Prueba de que Playwright arrancó y corrió exactamente la prueba del renderer, y que esa prueba fue la que falló.
  for text in "Running 1 test" "renderer abre en Chromium" "1 failed" "$@"; do
    grep -qF -- "$text" "$tmp/$name.log" || missing+=" «$text»"
  done
  if [ "$rc" -ne 1 ] || [ -n "$missing" ]; then
    echo "FALLA: $name: código $rc (esperado 1); falta en el log de Playwright:${missing:- nada}"
    tail -n 15 "$tmp/$name.log" | sed 's/^/    /'
    fails=$((fails + 1))
  else
    echo "ok: $name"
  fi
}

seed assert "console.assert(false, 'invariante rota');"
seed late-error "setTimeout(() => console.error('error 1,5 s después de la carga'), 1500);"
seed unhandled-rejection "Promise.reject(new Error('rechazo sin atrapar'));"
seed worker "new Worker('w.js');"
printf "console.error('error en el worker'); fetch('/no-existe.json'); throw new Error('excepción en el worker');\n" > "$tmp/worker/w.js"

# Mensaje de la aserción de consola de tests/e2e/web-shell.spec.ts, más el texto sembrado en cada caso.
noisy='errores o advertencias en la consola'
must_fail assert "$noisy" "invariante rota"
must_fail late-error "$noisy" "error 1,5 s después de la carga"
must_fail unhandled-rejection "$noisy" "rechazo sin atrapar"
must_fail worker "$noisy" "error en el worker" "excepción en el worker" "peticiones fallidas" "no-existe.json"
if [ "$fails" -gt 0 ]; then echo "test-e2e-web-oracle-adversarial: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-e2e-web-oracle-adversarial: todos los casos pasaron"
