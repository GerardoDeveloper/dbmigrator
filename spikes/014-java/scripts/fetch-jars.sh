#!/usr/bin/env bash
# Baja los jars del spike desde Maven Central a ./jars (ignorado por git) y los verifica contra los SHA-256 fijados en
# jars.sha256 (versionado). Falla si falta un jar fijado, si aparece uno que no está en la lista o si un hash no coincide:
# así una dependencia transitiva nueva o un jar alterado en el repositorio remoto no pasan en silencio.
# Requiere `mvn` y red hacia repo1.maven.org. Versiones fijas en poms/*.pom.xml.
# Salida: 0 si todo coincide; 1 con el detalle si no. Deja jars/SHA256SUMS.txt con lo bajado (para el README).
set -euo pipefail
cd "$(dirname "$0")/.."
readonly pinned="$PWD/jars.sha256"
for set in drivers ojdbc-19 ojdbc-23 tools; do
  mvn -B -q -f "poms/${set}.pom.xml" dependency:copy-dependencies \
    -DoutputDirectory="$PWD/jars/${set}" -DincludeScope=runtime
done
( cd jars && sha256sum */*.jar | sort -k2 > SHA256SUMS.txt )

# verify_pinned: compara lo bajado (jars/SHA256SUMS.txt) con la lista fijada, sin comentarios. Retorno: 0 si son iguales;
# 1 mostrando la diferencia (líneas con «-» esperadas que faltan o difieren, con «+» bajadas que no están fijadas).
verify_pinned() {
  if diff -u <(grep -v '^#' "$pinned" | sort -k2) jars/SHA256SUMS.txt; then return 0; fi
  echo "fetch-jars: los jars bajados no coinciden con jars.sha256 (ver la diferencia arriba)" >&2
  return 1
}

verify_pinned
echo "fetch-jars: $(wc -l < jars/SHA256SUMS.txt) jars verificados contra jars.sha256"
ls -1 jars/*/
