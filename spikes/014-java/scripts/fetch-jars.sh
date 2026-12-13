#!/usr/bin/env bash
# Baja los jars del spike desde Maven Central a ./jars (ignorado por git).
# Requiere `mvn` y red hacia repo1.maven.org. Versiones fijas en poms/*.pom.xml.
set -euo pipefail
cd "$(dirname "$0")/.."
for set in drivers ojdbc-19 ojdbc-23 tools; do
  mvn -B -q -f "poms/${set}.pom.xml" dependency:copy-dependencies \
    -DoutputDirectory="$PWD/jars/${set}" -DincludeScope=runtime
done
( cd jars && sha256sum */*.jar > SHA256SUMS.txt )
ls -1 jars/*/
