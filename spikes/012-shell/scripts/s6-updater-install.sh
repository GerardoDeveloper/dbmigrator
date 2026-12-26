#!/usr/bin/env bash
# S6: instala de verdad una actualización (AppImage y deb) con el servidor local y comprueba:
#  (1) que el sidecar y los recursos se reemplazan juntos con la aplicación,
#  (2) que con un Run activo NO se instala (se descarga y se espera) y al terminar el Run sí.
# Corre SIN el proxy del agente: env -u HTTPS_PROXY -u https_proxy DR_IMAGE=dbm-spike012-s6 scripts/dr.sh scripts/s6-updater-install.sh
# Estricto (set -euo pipefail): los códigos de salida del updater que se informan (puede salir distinto de 0 a propósito)
# se capturan con `|| code=$?`; cualquier otro fallo corta el spike en vez de seguir con datos falsos.
set -euo pipefail
A=/cache/s6-artifacts; W=/tmp/s6w; export DISPLAY=:99
rm -rf $W; mkdir -p $W/srv; cd $W
Xvfb :99 -screen 0 1024x768x24 >/dev/null 2>&1 & sleep 1
grep -q updates.dbm.test /etc/hosts || echo "127.0.0.1 updates.dbm.test" >> /etc/hosts
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -subj "/CN=DBM Spike Origin CA" -days 2 -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout srv.key -out srv.csr -subj "/CN=updates.dbm.test" 2>/dev/null
printf "subjectAltName=DNS:updates.dbm.test\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n" > ext
openssl x509 -req -in srv.csr -CA ca.pem -CAkey ca.key -CAcreateserial -out srv.pem -days 2 -extfile ext 2>/dev/null
cp ca.pem /usr/local/share/ca-certificates/dbm-origin.crt && update-ca-certificates >/dev/null 2>&1
python3 /work/scripts/s6-manifest.py $A/v0.0.2 $W/srv 0.0.2
python3 /work/scripts/s6-server.py $W/srv $W/srv.pem $W/srv.key $W 8443 & sleep 1
CLEAN="env -i PATH=/usr/bin:/bin:/usr/local/bin HOME=/tmp DISPLAY=:99 APPIMAGE_EXTRACT_AND_RUN=1"
sum() { sha256sum "$1" | cut -c1-16; }

echo "== AppImage: instalada v0.0.1, servidor ofrece v0.0.2 =="
mkdir -p $W/app; cp $A/v0.0.1/*.AppImage $W/app/DBM.AppImage; chmod +x $W/app/DBM.AppImage
V2=$(ls $A/v0.0.2/*.AppImage)
echo "sha256 v0.0.1=$(sum $W/app/DBM.AppImage)  v0.0.2=$(sum $V2)"
$CLEAN DBM_S6_MODE=report $W/app/DBM.AppImage 2>/dev/null | grep "^{"
echo "-- con Run activo (archivo DBM_S6_RUN_FLAG presente), máx. 6 s de espera --"
touch $W/run-active; rm -f $W/rep-ai.jsonl
$CLEAN DBM_S6_MODE=update DBM_S6_REPORT=$W/rep-ai.jsonl DBM_S6_RUN_FLAG=$W/run-active DBM_S6_MAX_WAIT_S=60 $W/app/DBM.AppImage >/dev/null 2>&1 &
APP=$!
sleep 9
echo "tras 9 s con Run activo: sha256 del AppImage instalada=$(sum $W/app/DBM.AppImage) (debe seguir siendo v0.0.1)"
python3 -I -c "import json;print('|'.join(json.loads(l)['event'] for l in open('$W/rep-ai.jsonl')))"
rm -f $W/run-active; APP_CODE=0; wait $APP || APP_CODE=$?; echo "salida del updater tras terminar el Run: $APP_CODE"
echo "sha256 de la AppImage instalada=$(sum $W/app/DBM.AppImage) (debe ser v0.0.2)"
python3 -I -c "import json;print('|'.join(json.loads(l)['event'] for l in open('$W/rep-ai.jsonl')))"
echo "-- reporte de la AppImage ya actualizada (sidecar y marca de versión) --"
$CLEAN DBM_S6_MODE=report $W/app/DBM.AppImage 2>/dev/null | grep "^{"
ls -la $W/app

echo; echo "== deb: dpkg -i vía sudo (sin pkexec ni zenity en el contenedor) =="
dpkg -i $A/v0.0.1/*.deb 2>&1 | tail -2; dpkg -l | grep dbms6 | awk '{print "instalado:",$2,$3}'
/usr/bin/dbm-fake-node
rm -f $W/rep-deb.jsonl
DEB_CODE=0
env -i PATH=/usr/bin:/bin HOME=/tmp DISPLAY=:99 DBM_S6_MODE=update DBM_S6_REPORT=$W/rep-deb.jsonl timeout 120 /usr/bin/dbm-s6-updater >/dev/null 2>&1 || DEB_CODE=$?
echo "salida del updater (deb): $DEB_CODE"
python3 -I -c "
import json
for l in open('$W/rep-deb.jsonl'):
    e=json.loads(l); print(e['event'], json.dumps(e['detail'])[:200] if e['event'] in ('error','start') else '')"
dpkg -l | grep dbms6 | awk '{print "instalado ahora:",$2,$3}'
/usr/bin/dbm-fake-node; cat /usr/lib/DBMS6Updater/marker.txt 2>/dev/null || find /usr/lib -name marker.txt -path '*DBM*' -exec cat {} \;
