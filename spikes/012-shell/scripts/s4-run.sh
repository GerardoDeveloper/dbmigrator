#!/bin/sh
# S4: instala el .deb, levanta Xvfb + tauri-driver + WebKitWebDriver y corre los controles de seguridad;
# después prueba la instancia única y chequea que el binario no traiga la feature `devtools`.
# Corre dentro de la imagen: scripts/dr.sh scripts/s4-run.sh
set -eu
DEB="${1:-$(ls /cache/target/release/bundle/deb/*.deb | head -1)}"
export PATH="/cache/cargo/bin:$PATH" DISPLAY=:99
OUT=/tmp/s4; mkdir -p $OUT; rm -f $OUT/*
command -v tauri-driver >/dev/null || cargo install tauri-driver --locked >/dev/null 2>&1
dpkg -i "$DEB" >/dev/null 2>&1 || apt-get -f install -y >/dev/null
BIN=/usr/bin/dbm-spike-shell
Xvfb :99 -screen 0 1280x800x24 >/dev/null 2>&1 &
sleep 1

echo "== WebDriver: $(cargo install --list | grep -E "^tauri-driver") + WebKitWebDriver (webkit2gtk-driver $(dpkg-query -W -f='${Version}' webkit2gtk-driver)) =="
export DBM_SPIKE_REPORT=$OUT/webdriver-report.jsonl
dbus-run-session -- sh -c "
  tauri-driver --port 4444 >$OUT/tauri-driver.log 2>&1 &
  sleep 2
  node /work/scripts/${S4_ENTRY:-s4-webdriver.mjs} $BIN $DBM_SPIKE_REPORT
" > $OUT/webdriver.json 2> $OUT/webdriver.err || echo "webdriver exit=$?"
cat $OUT/webdriver.err | head -5
node -e '
const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
for (const x of r) console.log((x.pass?"PASA  ":"FALLA ")+x.id);' $OUT/webdriver.json || true
pkill tauri-driver || true

echo "== instancia única =="
rm -f $OUT/single.jsonl
dbus-run-session -- sh -c "
  DBM_SPIKE_REPORT=$OUT/single.jsonl $BIN >/dev/null 2>&1 &
  FIRST=\$!
  sleep 4
  START=\$(date +%s%3N)
  DBM_SPIKE_REPORT=$OUT/single-second.jsonl $BIN >/dev/null 2>&1; echo \"segunda instancia: salida=\$? tras \$((\$(date +%s%3N)-START)) ms\"
  echo \"procesos dbm-spike-shell vivos: \$(pgrep -c -x dbm-spike-shell)\"
  kill \$FIRST
"
grep -c second_instance_blocked $OUT/single.jsonl | sed 's/^/eventos second_instance_blocked en la primera: /'

echo "== feature devtools de tauri en el build release (cargo tree) =="
(cd /work/src-tauri && cargo tree -p tauri -e features --depth 1 2>/dev/null | grep -i -c devtools | sed 's/^/líneas con la feature devtools: /') || true
cp -r $OUT /work/results/s4-raw 2>/dev/null || true
