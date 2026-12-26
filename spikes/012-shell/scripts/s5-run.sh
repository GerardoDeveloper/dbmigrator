#!/bin/sh
# S5: compila el banco de pruebas de PDF y mide krilla, printpdf y genpdf con reportes de miles de filas,
# lanzando cada maquetación como proceso hijo `--render-pdf` (límite de memoria 2 GiB, tiempo 120 s).
# Corre dentro de la imagen: scripts/dr.sh scripts/s5-run.sh   (los PDF quedan en pdf-spike/out/, ignorado por git)
set -eu
export CARGO_TARGET_DIR=/cache/target-pdf
cd /work/pdf-spike && cargo build --release 2>&1 | tail -1
BIN=/cache/target-pdf/release/dbm-pdf-spike
FONTS=/usr/share/fonts/truetype/dejavu
mkdir -p out
echo "# $(uname -sr), $(nproc) núcleos, rustc $(rustc --version | cut -d' ' -f2), DejaVu Sans $(dpkg-query -W -f='${Version}' fonts-dejavu-core)"
for ROWS in 5000 20000; do
  for ENGINE in krilla printpdf genpdf; do
    $BIN bench --engine $ENGINE --rows $ROWS --font-dir $FONTS --out out/$ENGINE-$ROWS.pdf || echo "FALLA $ENGINE $ROWS"
  done
done
ls -l out | awk 'NR>1{print $5, $9}'
echo "# aislamiento (FR-015): genpdf con 50000 filas supera los 2 GiB del hijo; el padre sigue vivo y reporta"
$BIN bench --engine genpdf --rows 50000 --font-dir $FONTS --out out/genpdf-50000.pdf; echo "padre sigue vivo, bench salió con código $?"
