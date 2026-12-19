#!/usr/bin/env bash
# S6: almacén de claves del SO (crate keyring 4) con y sin Secret Service, y respaldo con contraseña maestra.
# Corre en la imagen derivada (gnome-keyring + libsecret-tools):
#   env -u HTTPS_PROXY -u https_proxy DR_IMAGE=dbm-spike012-s6 scripts/dr.sh scripts/s6-keystore-test.sh
# Estricto (set -euo pipefail): cada caso que espera un fallo lo informa con «salida=$?» dentro de su propio `sh -c`, que
# termina en echo; los archivos de D-Bus se mueven solo si existen. Cualquier otro fallo corta el spike.
set -euo pipefail
export CARGO_TARGET_DIR=/cache/target-ks
KS=/cache/target-ks/release/s6-keystore
cd /tmp; rm -f master-key.json; export DBM_MASTER_FILE=/tmp/master-key.json
echo "# $(. /etc/os-release; echo $PRETTY_NAME), gnome-keyring $(gnome-keyring-daemon --version | sed -n 1p)"

echo; echo "== 1) Secret Service disponible y desbloqueado (gnome-keyring + dbus de sesión) =="
dbus-run-session -- sh -c '
  echo -n "clave-de-sesion-de-prueba" | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1
  sleep 1
  '$KS' probe; echo "salida=$?"
  '$KS' store; echo "store salida=$?"
  secret-tool search --all service ar.dbmigrator.spike012 2>&1 | grep -E "^(label|attribute|secret)" | sed "s/secret = .*/secret = <oculto>/"
  '$KS' load; echo "load salida=$?"
'

echo; echo "== 2) D-Bus de sesión pero SIN Secret Service (se quitan los archivos de activación de D-Bus de gnome-keyring) =="
mkdir -p /tmp/svc-off
for svc in org.freedesktop.secrets.service org.gnome.keyring.service; do
  if [ -f "/usr/share/dbus-1/services/$svc" ]; then mv "/usr/share/dbus-1/services/$svc" /tmp/svc-off/; fi
done
dbus-run-session -- sh -c 'T=$(date +%s%3N); '$KS' probe; echo "salida=$? tras $(( $(date +%s%3N)-T )) ms"'

for svc in /tmp/svc-off/*.service; do
  if [ -f "$svc" ]; then mv "$svc" /usr/share/dbus-1/services/; fi
done
echo; echo "== 3) SIN D-Bus (servidor sin sesión gráfica, contenedor, SSH sin sesión) =="
env -i PATH=/usr/bin:/bin sh -c 'T=$(date +%s%3N); '$KS' probe; echo "salida=$? tras $(( $(date +%s%3N)-T )) ms"'

echo; echo "== 4) Secret Service presente (se activa solo por D-Bus) pero colección BLOQUEADA y sin pantalla para el diálogo de desbloqueo (timeout 20 s) =="
dbus-run-session -- sh -c '
  gnome-keyring-daemon --start --components=secrets >/dev/null 2>&1; sleep 1
  T=$(date +%s%3N); timeout 20 '$KS' probe; echo "salida=$? tras $(( $(date +%s%3N)-T )) ms (124 = se colgó esperando el diálogo)"'

echo; echo "== 5) Respaldo con contraseña maestra cuando no hay almacén (caso 3) =="
env -i PATH=/usr/bin:/bin DBM_MASTER_FILE=$DBM_MASTER_FILE DBM_MASTER_PASSWORD='contraseña-maestra-ñandú-de-prueba' sh -c ''$KS' store; '$KS' load; echo "load OK salida=$?"'
env -i PATH=/usr/bin:/bin DBM_MASTER_FILE=$DBM_MASTER_FILE DBM_MASTER_PASSWORD='otra-contraseña' sh -c ''$KS' load; echo "load con contraseña incorrecta salida=$?"'
env -i PATH=/usr/bin:/bin DBM_MASTER_FILE=$DBM_MASTER_FILE sh -c ''$KS' load; echo "load sin contraseña salida=$?"'
echo "archivo de respaldo (sin secretos en claro):"; python3 -I -c "
import json; d=json.load(open('$DBM_MASTER_FILE')); d['ciphertext']=d['ciphertext'][:16]+'…'; d['salt']=d['salt'][:8]+'…'; d['nonce']=d['nonce'][:8]+'…'; print(json.dumps(d))"
echo; echo "== 6) costo de Argon2id (64 MiB, 3 pasadas, 1 hilo) =="
$KS bench-kdf
