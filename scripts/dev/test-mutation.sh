#!/usr/bin/env bash
# Pruebas de mutación por lenguaje (001 T034, 015 T010, FR-012): lo que corre `make test-mutation LANG_TARGET=<lenguaje>`.
# Uso: test-mutation.sh [<lenguaje>]   (vacío = ts)
#      test-mutation.sh --ready        imprime, uno por línea, los lenguajes que ya tienen mutación. Lo lee nightly.yml
#                                      para armar su matriz: así el workflow no lanza un trabajo que solo fallaría.
#   - ts: `npm ci` y `npm run test:mutation` (Stryker y el puntaje por capa con la regla de «no bajar»).
#   - go, java, rust: todavía no tienen mutación; fallan con pending.sh y la tarea que las habilita (nunca simulan éxito).
#   - cualquier otro valor: falla con código 2, porque es un error de tipeo y no un lenguaje pendiente.
# Salida: la de la corrida de ts; 1 para un lenguaje pendiente; 2 para uno desconocido.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# Lenguajes con mutación implementada. Al habilitar uno, sumalo acá y en el `case` de abajo.
READY=(ts)

if [ "${1:-}" = "--ready" ]; then
  printf '%s\n' "${READY[@]}"
  exit 0
fi

case "${1:-ts}" in
  ts) exec bash "$here/npm-run.sh" test:mutation ;;
  go) exec bash "$here/pending.sh" "test-mutation LANG_TARGET=go" "015 T010 con gremlins, cuando exista src/backend/drivers/go/go.mod (feature 011)" ;;
  java) exec bash "$here/pending.sh" "test-mutation LANG_TARGET=java" "015 T010 con PIT, cuando exista src/backend/drivers/jvm/build.gradle* (feature 014)" ;;
  rust) exec bash "$here/pending.sh" "test-mutation LANG_TARGET=rust" "015 T010 con cargo-mutants, cuando exista src/backend/shell/Cargo.toml (012 T001)" ;;
  *)
    echo "test-mutation: LANG_TARGET='$1' no es un lenguaje del proyecto (ts, go, java o rust)" >&2
    exit 2
    ;;
esac
