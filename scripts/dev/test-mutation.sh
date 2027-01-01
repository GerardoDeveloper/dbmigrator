#!/usr/bin/env bash
# Pruebas de mutación por lenguaje (001 T034, 015 T010, FR-012): lo que corre `make test-mutation LANG_TARGET=<lenguaje>
# [LAYER=<capa>]`.
# Uso: test-mutation.sh [<lenguaje> [<capa>]]   (lenguaje vacío = ts; capa vacía = todas)
#      test-mutation.sh --ready        imprime, uno por línea, los trabajos de mutación que ya corren: «ts <capa>» por cada
#                                      capa de TypeScript con archivos mutables, y «<lenguaje>» solo para los que no se
#                                      parten por capa. Lo lee nightly.yml para armar su matriz: así el workflow no lanza
#                                      un trabajo que solo fallaría o que no tiene nada que mutar.
#   - ts: `npm ci` y `npm run test:mutation` (Stryker y el puntaje por capa con la regla de «no bajar»). Con una capa,
#     DBM_MUTATION_LAYER restringe Stryker a su carpeta (stryker.config.mjs) y el puntaje a ella (mutation-score.ts). Las
#     capas válidas las lista scripts/mutation-layers.ts desde scripts/quality-thresholds.ts; una capa válida sin archivos
#     mutables solo avisa y sale 0, sin lanzar Stryker.
#     Sin capa, la corrida es completa aunque DBM_MUTATION_LAYER venga del entorno: el script la borra al empezar y solo
#     la pone él. Con o sin capa, y en --ready, un archivo que la corrida completa muta y que no está en ninguna capa hace
#     fallar todo con 1 y se nombra (scripts/mutation-layers.ts), antes de lanzar Stryker.
#   - go, java, rust: todavía no tienen mutación; fallan con pending.sh y la tarea que las habilita (nunca simulan éxito).
#   - cualquier otro lenguaje o capa, o una capa con un lenguaje que no es ts: falla con código 2, porque es un error de
#     tipeo y no un lenguaje pendiente.
# Salida: la de la corrida de ts; 1 para un lenguaje pendiente o un archivo mutable sin capa; 2 para un lenguaje o una
# capa desconocidos.
set -euo pipefail
# La capa la decide solo el segundo argumento: una variable olvidada no convierte la corrida completa en parcial.
unset DBM_MUTATION_LAYER
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
layers_cli="$here/../mutation-layers.ts"
# Lenguajes con mutación implementada. Al habilitar uno, sumalo acá y en el `case` de abajo.
READY=(ts)

# usage_error <mensaje>: imprime el mensaje en stderr y termina con 2 (error de tipeo, no un pendiente).
usage_error() {
  echo "test-mutation: $1" >&2
  exit 2
}

# is_listed <valor> <lista>: 0 si el valor entero es igual a una línea de la lista. Un valor con saltos de línea nunca
# lo es (no se compara línea por línea, como haría grep con un patrón de varias líneas).
# Complejidad: O(k); n = k, líneas de la lista.
is_listed() {
  local known
  while IFS= read -r known; do
    [ "$known" != "$1" ] || return 0
  done <<< "$2"
  return 1
}

# ready: imprime los trabajos de mutación que ya corren. Con set -e, si la lista de capas falla, falla --ready entero y
# nightly.yml no arma una matriz incompleta en verde.
ready() {
  local lang layers layer
  for lang in "${READY[@]}"; do
    if [ "$lang" = ts ]; then
      layers=$(node "$layers_cli" --with-code)
      while read -r layer; do
        [ -z "$layer" ] || printf 'ts %s\n' "$layer"
      done <<< "$layers"
    else
      printf '%s\n' "$lang"
    fi
  done
}

# run_ts_layer <capa>: valida la capa contra la lista de scripts/mutation-layers.ts y corre la mutación de esa capa.
run_ts_layer() {
  local all with_code
  all=$(node "$layers_cli")
  is_listed "$1" "$all" || usage_error "LAYER='$1' no es una capa con mutación: usá una de ${all//$'\n'/ }"
  with_code=$(node "$layers_cli" --with-code)
  if ! is_listed "$1" "$with_code"; then
    echo "AVISO: la capa $1 no tiene archivos mutables todavía: no se lanza Stryker"
    exit 0
  fi
  DBM_MUTATION_LAYER=$1 exec bash "$here/npm-run.sh" test:mutation
}

if [ "${1:-}" = "--ready" ]; then
  ready
  exit 0
fi

lang=${1:-ts}
layer=${2:-}
if [ -n "$layer" ] && [ "$lang" != ts ]; then
  usage_error "LAYER='$layer' solo vale con LANG_TARGET=ts (go, java y rust no se parten por capa)"
fi

case "$lang" in
  ts)
    [ -z "$layer" ] || run_ts_layer "$layer"
    # La corrida completa también falla, nombrándolos, si hay archivos mutables fuera de toda capa.
    node "$layers_cli" > /dev/null
    exec bash "$here/npm-run.sh" test:mutation
    ;;
  go) exec bash "$here/pending.sh" "test-mutation LANG_TARGET=go" "015 T010 con gremlins, cuando exista src/backend/drivers/go/go.mod (feature 011)" ;;
  java) exec bash "$here/pending.sh" "test-mutation LANG_TARGET=java" "015 T010 con PIT, cuando exista src/backend/drivers/jvm/build.gradle* (feature 014)" ;;
  rust) exec bash "$here/pending.sh" "test-mutation LANG_TARGET=rust" "015 T010 con cargo-mutants, cuando exista src/backend/shell/Cargo.toml (012 T001)" ;;
  *)
    echo "test-mutation: LANG_TARGET='$lang' no es un lenguaje del proyecto (ts, go, java o rust)" >&2
    exit 2
    ;;
esac
