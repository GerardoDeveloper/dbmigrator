#!/bin/sh
# S1/S2: abre la AppImage bajo Xvfb y comprueba que el sidecar y la UI funcionan desde ella (3 corridas).
# Corre dentro de la imagen: scripts/dr.sh scripts/s1-appimage.sh
set -eu
APP=$(ls /cache/target/release/bundle/appimage/*.AppImage | head -1)
Xvfb :99 -screen 0 1280x800x24 >/dev/null 2>&1 &
sleep 1
export DISPLAY=:99
ls -l "$APP" | awk '{print "AppImage:", $5, "bytes"}'
for i in 1 2 3; do
  rm -f /tmp/ai.jsonl
  T0=$(date +%s%3N)
  DBM_SPIKE_REPORT=/tmp/ai.jsonl DBM_SPIKE_EXIT_ON_READY=1 timeout 60 dbus-run-session -- "$APP" >/dev/null 2>&1 || echo "salida $?"
  UI=$(python3 -c "
import json
t0=$T0
for l in open('/tmp/ai.jsonl'):
    j=json.loads(l)
    if j['event']=='ui_first_heartbeat': print(round(j['epoch_ms']-t0))
" 2>/dev/null || true)
  echo "corrida $i: ui_first_heartbeat = ${UI:-SIN LATIDO} ms"
done
