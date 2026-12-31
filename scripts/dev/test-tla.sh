#!/usr/bin/env bash
# Modelos de tla-ts (`make test-tla`, 015 T034, FR-043, SC-013, ADR-0026). Lo corre también `make verify`.
# Uso: test-tla.sh [<raíz>]   (raíz del árbol a revisar; por defecto, este repositorio. Las pruebas pasan un árbol temporal)
#   1. Ubicación: ningún *.tla.ts fuera de src/backend/tla-tsTest/. Adentro, lista de lo permitido: README.md, modelos
#      <tema>.tla.ts (minúsculas, cifras y guiones) en la carpeta, y en fixtures/ exactamente los cuatro fixtures de abajo.
#      Todo modelo empieza con una cabecera de comentario que cita un FR o una NC. Cualquier otra cosa es falla.
#   2. Corre cada modelo con `tla <modelo> -noGenerateSpecTE -workers 1 -checkDeadlock -strictThrows` (el binario de
#      tla-ts de este repositorio), con un presupuesto por modelo de DBM_TLA_BUDGET_SECONDS (por defecto y como máximo,
#      60 s); si se agota, el código es 124. Los modelos corren en paralelo, hasta `nproc` a la vez: cada uno usa un solo
#      worker y su resultado no depende de los demás. Por qué cada bandera (tla-ts 0.0.22):
#      -noGenerateSpecTE: no escribe el módulo de la traza (SpecTE) junto al modelo.
#      -workers 1: un solo worker por modelo, porque el paralelismo está entre modelos.
#      -checkDeadlock: en un módulo .ts, tla-ts no busca deadlock si no se la pasa (src/cli/tlc.ts), y la spec cuenta con
#        el código 11. Un estado terminal legítimo se escribe con una acción exportada que, en ese estado, solo llama a
#        process.exit() (código 0 y sin cambiar el estado antes): así el estado tiene sucesor y no es deadlock. Una
#        acción que vuelve con `return` sin cambiar nada es un paso que no ocurre.
#      -strictThrows: sin ella, una excepción dentro de una acción es un paso que no ocurre y el modelo pasa con 0; con
#        ella, la excepción es un assert violado (14), con la traza hasta el estado donde lanza.
#   3. Los fixtures son la prueba negativa: invariant-violated tiene que devolver 12; deadlock, 11; unexpected-throw, 14;
#      e invariant-holds, 0. Los modelos reales tienen que devolver 0. Por cada modelo imprime su código de tla y, si no
#      es el esperado, las últimas líneas de su salida (la traza contraejemplo). Sin modelos reales lo dice con un AVISO:
#      no se verificó ningún diseño.
# Prohibido por FR-043: -continue y -deadlock (este script pasa solo las cuatro banderas de arriba).
# Salida: 0 si la ubicación es válida y cada modelo devolvió lo esperado; 1 si no (con la lista de fallas); 2 si
# DBM_TLA_BUDGET_SECONDS no es un entero entre 1 y 60.
# Complejidad: O(a) para la ubicación (a = archivos del árbol, un solo find) y O(m) corridas de tla (m = modelos).
set -uo pipefail
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
root=$(cd "${1:-$repo}" && pwd) || exit 1
tla_cli=$repo/node_modules/tla-ts/dist/cli.js
models_rel=src/backend/tla-tsTest
models=$root/$models_rel
readonly MAX_BUDGET=60 KILL_GRACE=5 TIMEOUT_CODE=124 KILLED_CODE=137 TRACE_LINES=30
# Definida pero vacía no toma el valor por defecto: se rechaza, como cualquier otro valor que no es un entero.
budget=${DBM_TLA_BUDGET_SECONDS-$MAX_BUDGET}
# Fixtures (ruta dentro de la carpeta de modelos) y el código que tiene que devolver cada uno.
declare -A FIXTURES=(
  [fixtures/invariant-violated.tla.ts]=12 [fixtures/deadlock.tla.ts]=11 [fixtures/unexpected-throw.tla.ts]=14
  [fixtures/invariant-holds.tla.ts]=0
)
# Banderas de cada corrida de tla (ver la cabecera).
readonly TLA_FLAGS=(-noGenerateSpecTE -workers 1 -checkDeadlock -strictThrows)
MODEL_NAME='^[a-z0-9]+(-[a-z0-9]+)*\.tla\.ts$'
HEADER_REF='(FR|NC)-[0-9]'
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
problems=()

# meaning <código>: significado de un código de salida de tla-ts (src/exit-codes.ts del paquete) o del presupuesto.
meaning() {
  case $1 in
    0) echo "sin contraejemplo en el dominio acotado" ;; 1 | 255) echo "error general de tla-ts" ;;
    10) echo "ASSUME violado" ;; 11) echo "deadlock" ;; 12) echo "invariante violado" ;;
    13) echo "propiedad de vivacidad violada" ;; 14) echo "assert violado o excepción en una acción" ;;
    75 | 76 | 77) echo "falla al evaluar el modelo" ;; 150) echo "error de parseo" ;; 151) echo "error de configuración" ;;
    "$TIMEOUT_CODE") echo "presupuesto de ${budget} s agotado" ;; *) echo "código desconocido" ;;
  esac
}

# check_budget: valida DBM_TLA_BUDGET_SECONDS. Retorno: 0 si es un entero de 1 a 60; sale con 2 si no.
check_budget() {
  if [[ $budget =~ ^[1-9][0-9]*$ ]] && [ "$budget" -le "$MAX_BUDGET" ]; then return 0; fi
  echo "test-tla: DBM_TLA_BUDGET_SECONDS=$budget no vale: tiene que ser un entero de 1 a $MAX_BUDGET (tope fijo, FR-043)" >&2
  exit 2
}

# classify <ruta relativa a la carpeta de modelos>: imprime el código esperado (fixture), «model» (modelo real) o nada
# (no está permitido).
classify() {
  local rel=$1
  if [ -n "${FIXTURES[$rel]+x}" ]; then echo "${FIXTURES[$rel]}"; return; fi
  if [[ $rel != */* && $rel =~ $MODEL_NAME ]]; then echo model; fi
}

# scan_tree: recorre el árbol una sola vez. Acumula en `problems` lo que no está permitido y escribe en $tmp/plan una
# línea «<esperado> <ruta relativa>» por cada modelo a correr. Omite node_modules, .git y los árboles de .claude/worktrees.
# Complejidad: O(a) tiempo y O(m) memoria; a = archivos del árbol, m = modelos.
scan_tree() {
  local path rel kind
  : > "$tmp/plan"
  while IFS= read -r -d '' path; do
    if [[ $path != "$models"/* ]]; then
      [[ ${path,,} != *.tla.ts ]] || problems+=("modelo fuera de $models_rel/: ${path#"$root"/}")
      continue
    fi
    rel=${path#"$models"/}
    if [ -L "$path" ]; then problems+=("$models_rel/$rel: es un enlace simbólico; los modelos son archivos"); continue; fi
    [ "$rel" != README.md ] || continue
    kind=$(classify "$rel")
    if [ -z "$kind" ]; then problems+=("$models_rel/$rel: no es <tema>.tla.ts ni un fixture conocido"); continue; fi
    grep -Eq "^//.*$HEADER_REF|^ \*.*$HEADER_REF|^/\*.*$HEADER_REF" < <(head -n 5 "$path") \
      || problems+=("$models_rel/$rel: la cabecera (primeras 5 líneas, comentario) no cita ningún FR ni NC")
    if [ "$kind" = model ]; then echo "0 $rel" >> "$tmp/plan"; else echo "$kind $rel" >> "$tmp/plan"; fi
  done < <(find "$root" \( -name node_modules -o -name .git -o -path "$root/.claude/worktrees" \) -prune \
    -o \( -type f -o -type l \) -print0)
}

# check_layout: la carpeta existe, la ubicación es válida y están los cuatro fixtures. Retorno: 0 si sí; 1 si no.
check_layout() {
  local fixture
  [ -d "$models" ] || { problems+=("falta la carpeta $models_rel/ con sus fixtures"); return 1; }
  scan_tree
  for fixture in "${!FIXTURES[@]}"; do
    grep -qxF -- "${FIXTURES[$fixture]} $fixture" "$tmp/plan" || problems+=("falta el fixture $models_rel/$fixture")
  done
  [ "${#problems[@]}" -eq 0 ]
}

# run_one <índice> <ruta relativa>: corre tla sobre un modelo con el presupuesto y deja en $tmp/<índice>.{out,rc,ms} la
# salida, el código (124 si se agotó el presupuesto) y los milisegundos. Corre en su propio directorio temporal para que
# nada de lo que escriba tla quede en el repositorio. Por qué 137 se lee como 124: `timeout -k` devuelve 137 cuando
# tuvo que mandar SIGKILL después de vencido el presupuesto; antes de vencerlo, 137 queda como está.
run_one() {
  local i=$1 rel=$2 start end rc ms
  mkdir -p "$tmp/run-$i"
  start=${EPOCHREALTIME/./}
  (cd "$tmp/run-$i" && exec env -u NODE_OPTIONS timeout -k "$KILL_GRACE" "$budget" \
    node "$tla_cli" "$models/$rel" "${TLA_FLAGS[@]}") > "$tmp/$i.out" 2>&1
  rc=$?
  end=${EPOCHREALTIME/./}
  ms=$(((end - start) / 1000))
  if [ "$rc" -eq "$KILLED_CODE" ] && [ "$ms" -ge $((budget * 1000)) ]; then rc=$TIMEOUT_CODE; fi
  echo "$rc" > "$tmp/$i.rc"
  echo "$ms" > "$tmp/$i.ms"
}

# run_all: corre los modelos del plan en paralelo, hasta `nproc` a la vez, y espera a todos.
run_all() {
  local jobs i=0 expected rel
  jobs=$(nproc 2>/dev/null || echo 1)
  while read -r expected rel; do
    while [ "$(jobs -rp | wc -l)" -ge "$jobs" ]; do wait -n; done
    run_one "$i" "$rel" &
    i=$((i + 1))
  done < "$tmp/plan"
  wait
}

# report: imprime una línea por modelo, en el orden del plan, y la cola de la salida de los que no devolvieron lo
# esperado. Efecto: acumula esos modelos en `problems` con su código de tla.
report() {
  local i=0 expected rel rc ms kind
  while read -r expected rel; do
    rc=$(cat "$tmp/$i.rc"); ms=$(cat "$tmp/$i.ms")
    if [ -n "${FIXTURES[$rel]+x}" ]; then kind=fixture; else kind=modelo; fi
    if [ "$rc" = "$expected" ]; then
      echo "   ok: $kind $models_rel/$rel: código $rc ($(meaning "$rc")), esperado $expected, ${ms} ms"
    else
      echo "   FALLA: $kind $models_rel/$rel: código $rc ($(meaning "$rc")), esperado $expected, ${ms} ms" >&2
      tail -n "$TRACE_LINES" "$tmp/$i.out" | sed 's/^/      | /' >&2
      problems+=("$kind $models_rel/$rel: código de tla $rc ($(meaning "$rc")); esperado $expected")
    fi
    i=$((i + 1))
  done < "$tmp/plan"
}

# finish: imprime el resumen y termina. Sale con 1 si hubo algún problema; si no, con 0 y, sin modelos reales, el AVISO.
finish() {
  local real
  if [ "${#problems[@]}" -gt 0 ]; then
    echo "test-tla: FALLARON ${#problems[@]} control(es):" >&2
    printf '  - %s\n' "${problems[@]}" >&2
    exit 1
  fi
  real=$(grep -vc ' fixtures/' "$tmp/plan")
  if [ "$real" -eq 0 ]; then
    echo "AVISO: test-tla: no hay modelos reales en $models_rel/: solo corrieron los fixtures (prueba de la herramienta); no se verificó ningún diseño"
  else
    echo "test-tla: $real modelo(s) real(es) sin contraejemplo en su dominio acotado y fixtures con el código esperado"
  fi
  exit 0
}

check_budget
if [ ! -f "$tla_cli" ]; then
  echo "test-tla: falta $tla_cli: corré npm ci (make test-tla lo hace)" >&2
  exit 1
fi
check_layout || finish
echo "test-tla: $(wc -l < "$tmp/plan") modelo(s), presupuesto de ${budget} s por modelo, tla-ts $(node -p 'require(process.argv[1]).version' "$repo/node_modules/tla-ts/package.json")"
run_all
report
finish
