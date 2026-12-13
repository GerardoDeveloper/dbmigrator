#!/usr/bin/env bash
# T002 (014): construye el runtime jlink y mide tamaño, arranque (con y sin caché AOT) y RSS.
# Corre en Linux con un JDK 25 en el PATH (o dentro de eclipse-temurin:25-jdk, ver README).
# Uso: scripts/t002-linux.sh <etiqueta-plataforma> [corridas]   p. ej. linux-x64 11
set -euo pipefail
cd "$(dirname "$0")/.."
PLATFORM="${1:?etiqueta de plataforma, p. ej. linux-x64}"
RUNS="${2:-11}"
IDLE_MS=3000
CP="build/loaddrivers.jar:$(ls jars/drivers/*.jar | paste -sd:)"
OUT="results/t002-${PLATFORM}.txt"
mkdir -p build/classes aot results runtime
: > "$OUT"
log() { echo "$*" | tee -a "$OUT"; }

javac --release 25 -d build/classes src/main/java/dbm/spike/LoadDrivers.java
# La caché AOT no admite directorios en el classpath: el main va en un jar.
jar --create --file build/loaddrivers.jar -C build/classes .
log "# T002 ${PLATFORM} $(date -u +%F) $(java -version 2>&1 | grep -m1 -i 'version')"

# 1) Módulos: jdeps sobre los jars de drivers y el main; se suman los que jdeps no ve (servicios).
MODS="$(jdeps --multi-release 25 --ignore-missing-deps --print-module-deps \
  build/classes jars/drivers/*.jar 2>/dev/null | tail -n 1)"
EXTRA="jdk.crypto.ec"
log "jdeps --print-module-deps: ${MODS}"
log "módulos agregados a mano (TLS por servicio): ${EXTRA}"

# 2) Runtime jlink.
rm -rf "runtime/${PLATFORM}"
jlink --add-modules "${MODS},${EXTRA}" --strip-debug --no-header-files --no-man-pages \
  --compress zip-6 --output "runtime/${PLATFORM}"
JAVA="runtime/${PLATFORM}/bin/java"
log "tamaño runtime jlink (bytes): $(du -sb "runtime/${PLATFORM}" | cut -f1)"
log "tamaño JDK completo (bytes):  $(du -sb "$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")" | cut -f1)"
log "tamaño jars de drivers (bytes): $(du -cb jars/drivers/*.jar | tail -1 | cut -f1)"

# 2b) Variante con el CDS por defecto del JDK generado en el runtime (sin AOT de la app).
rm -rf "runtime/${PLATFORM}-cds"
jlink --add-modules "${MODS},${EXTRA}" --strip-debug --no-header-files --no-man-pages \
  --compress zip-6 --generate-cds-archive --output "runtime/${PLATFORM}-cds"
log "tamaño runtime jlink + CDS por defecto (bytes): $(du -sb "runtime/${PLATFORM}-cds" | cut -f1)"

# 3) Caché AOT (JEP 483/514/515): entrenamiento en un paso con -XX:AOTCacheOutput.
rm -f aot/app.aot
"$JAVA" -XX:AOTCacheOutput=aot/app.aot -cp "$CP" dbm.spike.LoadDrivers 0 > /dev/null
log "tamaño caché AOT (bytes): $(stat -c %s aot/app.aot)"

# 4) Mediciones.
median() { sort -n | awk '{a[NR]=$1} END{print a[int((NR+1)/2)]}'; }
wall_ms() { local s e; s=$(date +%s%N); "$@" > /dev/null 2>&1; e=$(date +%s%N); echo $(((e - s) / 1000000)); }
measure() { # nombre, args de java (sin -cp)
  local name="$1"; shift; local walls=() rss=() idle=()
  for _ in $(seq "$RUNS"); do walls+=("$(wall_ms "$JAVA" "$@" -cp "$CP" dbm.spike.LoadDrivers 0 $MAINARG)"); done
  for _ in $(seq 5); do
    line="$("$JAVA" "$@" -cp "$CP" dbm.spike.LoadDrivers "$IDLE_MS" $MAINARG | grep RESULT)"
    rss+=("$(sed -E 's/.*"rssAfterLoadKb":([0-9]+).*/\1/' <<<"$line")")
    idle+=("$(sed -E 's/.*"rssIdleKb":([0-9]+).*/\1/' <<<"$line")")
  done
  log "$name | pared_ms crudos: ${walls[*]}"
  log "$name | MEDIANA pared_ms=$(printf '%s\n' "${walls[@]}" | median) rss_tras_cargar_kb=$(printf '%s\n' "${rss[@]}" | median) rss_reposo_kb=$(printf '%s\n' "${idle[@]}" | median)"
}
MAINARG="--no-load";  measure "A JVM vacía (sin cargar drivers)"
MAINARG="";           measure "B 4 drivers, sin AOT"                 -Xshare:auto
JAVA="runtime/${PLATFORM}-cds/bin/java"
MAINARG="--no-load";  measure "A2 JVM vacía, runtime con CDS por defecto"
MAINARG="";           measure "B2 4 drivers, sin AOT, runtime con CDS por defecto" -Xshare:auto
JAVA="runtime/${PLATFORM}/bin/java"
MAINARG="";           measure "C 4 drivers, con AOT"                 -XX:AOTCache=aot/app.aot
MAINARG="";           measure "D 4 drivers, AOT + SerialGC + Xmx256m" -XX:AOTCache=aot/app.aot -XX:+UseSerialGC -Xmx256m
"$JAVA" -XX:AOTCache=aot/app.aot -cp "$CP" dbm.spike.LoadDrivers 0 | tee -a "$OUT"
