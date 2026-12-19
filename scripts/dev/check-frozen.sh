#!/usr/bin/env bash
# check-frozen.sh: falla si cambió o falta algún archivo congelado de la especificación.
#
# Qué controla: cada línea de documentation/frozen-files.sha256 (sha256sum de los cinco originales 00- a 04-, de
# .specify/memory/anexos/ y de los research, implementation-details, contracts y data-model con la cabecera «Texto sin
# modificar»). Por qué: esos archivos no se editan nunca (CLAUDE.md, «Archivos congelados»); lo que los reemplaza va a
# .specify/memory/supersede.md. Las skills de Spec-kit lo piden, pero solo un control automático lo garantiza
# (reauditoría 2026-12-19, hallazgo 12; ADR-0025).
# Argumentos: ninguno; se corre desde la raíz del repo. Efectos: ninguno (solo lee).
# Retorno: 0 si todos coinciden; 1 listando los que cambiaron o faltan.
set -euo pipefail

list=documentation/frozen-files.sha256
[ -f "$list" ] || { echo "Falta $list" >&2; exit 1; }
if ! out=$(sha256sum --check --quiet "$list" 2>&1); then
  echo "Archivos congelados modificados o faltantes (no se editan; usá supersede.md):" >&2
  echo "$out" >&2
  exit 1
fi
echo "Archivos congelados intactos: $(wc -l < "$list")"
