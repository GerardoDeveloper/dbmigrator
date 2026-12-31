# Evidencia de que tla-ts 0.0.22 verificó un modelo (015 T034, FR-043). Lo usa test-tla.sh sobre la salida de una
# corrida que devolvió 0: el código solo no alcanza, porque tla-ts devuelve 0 también cuando no exploró ningún estado
# o cuando salteó una exportación. Evidencia positiva exigida (lista de lo permitido, L-020):
#   - exactamente una línea «Model checking completed. No error has been found.»;
#   - exactamente una línea final «<g> states generated, <d> distinct states found, <q> states left on queue.», con d > 0;
#   - ninguna línea en la que tla-ts diga que no llama o no comprueba una exportación («tla-ts calls no …»,
#     «tla-ts checks <x> of the <m> functions …», «tla-ts can't check any export …»). tla-ts solo informa cuántas
#     funciones comprueba cuando saltea alguna, así que esa línea es siempre falla.
# Uso: awk -f tla-evidence.awk <salida de tla>. Imprime en stdout el motivo de la falla, en una línea, y sale con 1;
# sin falla no imprime nada y sale con 0.
# Complejidad: O(l) tiempo y O(1) memoria; l = líneas de la salida (una sola pasada, sin guardar líneas).
BEGIN { completed = 0; totals = 0; distinct = -1; skipped = "" }
/^Model checking completed\. No error has been found\.$/ { completed++ }
/^[0-9]+ states generated, [0-9]+ distinct states found, [0-9]+ states left on queue\.$/ {
  totals++
  split($0, words, " ")
  distinct = words[4] + 0
}
/^tla-ts calls no |^tla-ts checks [0-9]+ of the [0-9]+ functions|^tla-ts can't check any export/ {
  if (skipped == "") skipped = $0
}
END {
  if (skipped != "") { print "tla-ts no comprobó todas las exportaciones: " skipped; exit 1 }
  if (completed != 1) { print "falta «Model checking completed. No error has been found.» (una sola vez) en la salida de tla-ts"; exit 1 }
  if (totals != 1) { print "falta la línea final «… distinct states found …» (una sola vez) en la salida de tla-ts"; exit 1 }
  if (distinct <= 0) { print "tla-ts no exploró ningún estado (0 distinct states found): ningún estado inicial cumple el modelo"; exit 1 }
  exit 0
}
