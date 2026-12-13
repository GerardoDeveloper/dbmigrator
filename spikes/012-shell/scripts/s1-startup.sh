#!/bin/sh
# S1: instala el .deb release, abre la app bajo Xvfb N veces y mide el arranque (mediana).
# Corre dentro de la imagen: DR_EXTRA=--privileged scripts/dr.sh scripts/s1-startup.sh [N] [paquete .deb/.rpm]
# Hitos (en ms desde el lanzamiento del proceso): main_start, setup_done, page_load (finished),
# first_heartbeat_rust, ui_first_heartbeat (la UI ya pintó el primer latido = fin del arranque).
set -eu
N="${1:-15}"
PKG="${2:-$(ls /cache/target/release/bundle/deb/*.deb | head -1)}"   # .deb o .rpm
OUT=/tmp/s1; mkdir -p $OUT
case "$PKG" in
  *.deb) dpkg -i "$PKG" >/dev/null 2>&1 || apt-get -f install -y >/dev/null ;;
  *.rpm) dnf install -y "$PKG" >/dev/null ;;
esac
BIN=/usr/bin/dbm-spike-shell
Xvfb :99 -screen 0 1280x800x24 >/dev/null 2>&1 &
XVFB=$!
sleep 1
export DISPLAY=:99
WK=$(pkg-config --modversion webkit2gtk-4.1 2>/dev/null || dpkg-query -W -f='${Version}' libwebkit2gtk-4.1-0 2>/dev/null || rpm -q --qf '%{VERSION}' webkit2gtk4.1)
echo "WebKitGTK: $WK | glibc: $(ldd --version | head -1 | awk '{print $NF}') | $(. /etc/os-release; echo $PRETTY_NAME)"
run_series() {  # $1=etiqueta  $2=1 para vaciar la caché de páginas antes de cada corrida
  : > "$OUT/$1.csv"
  i=0
  while [ "$i" -lt "$N" ]; do
    i=$((i+1))
    if [ "$2" = 1 ]; then sync; echo 3 > /proc/sys/vm/drop_caches 2>/dev/null || true; fi
    rm -f "$OUT/rep.jsonl"
    T0=$(date +%s%3N)
    DBM_SPIKE_REPORT="$OUT/rep.jsonl" DBM_SPIKE_EXIT_ON_READY=1 \
      timeout 30 dbus-run-session -- "$BIN" >/dev/null 2>"$OUT/stderr.txt" || echo "salida $?" >&2
    python3 - "$T0" "$OUT/rep.jsonl" >> "$OUT/$1.csv" <<'PY'
import json, sys
t0 = float(sys.argv[1]); ev = {}
for line in open(sys.argv[2]):
    j = json.loads(line); ev.setdefault(j["event"] + (":" + j["state"] if "state" in j else ""), j["epoch_ms"])
keys = ["main_start", "setup_done", "page_load:Finished", "first_heartbeat_rust", "ui_first_heartbeat"]
print(",".join(f"{ev[k]-t0:.0f}" if k in ev else "NA" for k in keys))
PY
  done
  python3 - "$OUT/$1.csv" "$1" <<'PY'
import sys, statistics
rows = [r.split(",") for r in open(sys.argv[1]).read().split() if r]
names = ["main_start", "setup_done", "page_load_finished", "first_heartbeat_rust", "ui_first_heartbeat"]
print(f"serie {sys.argv[2]}: {len(rows)} corridas (ms desde el lanzamiento)")
for idx, name in enumerate(names):
    vals = sorted(float(r[idx]) for r in rows if r[idx] != "NA")
    if vals: print(f"  {name:22s} mediana={statistics.median(vals):7.0f}  min={vals[0]:6.0f}  max={vals[-1]:6.0f}  n={len(vals)}")
PY
}
if [ -w /proc/sys/vm/drop_caches ] 2>/dev/null || (echo 3 > /proc/sys/vm/drop_caches) 2>/dev/null; then
  run_series fria 1
else
  echo "(sin permiso para vaciar la caché de páginas: solo serie en caliente)"
fi
run_series caliente 0
cat "$OUT/stderr.txt" | head -5
kill $XVFB
