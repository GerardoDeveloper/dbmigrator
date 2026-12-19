#!/usr/bin/env bash
# S6/T016: prueba el updater de Tauri contra un servidor HTTPS local, con y sin proxy de inspección TLS (mitmproxy).
# Usa los artefactos de s6-build-updater.sh. Corre SIN el proxy del agente (todo es local):
#   env -u HTTPS_PROXY -u https_proxy DR_IMAGE=dbm-spike012-s6 scripts/dr.sh scripts/s6-updater-test.sh
# Estricto (set -euo pipefail): los fallos esperados de la matriz (un caso que no conecta, un grep sin coincidencias) se
# manejan explícitamente en cada línea; cualquier otro fallo corta el spike en vez de seguir con datos falsos.
set -euo pipefail
A=/cache/s6-artifacts; W=/tmp/s6w; BIN=$A/bin
rm -rf $W; mkdir -p $W/srv $W/mitm; export DISPLAY=:99
Xvfb :99 -screen 0 1024x768x24 >/dev/null 2>&1 & sleep 1
grep -q updates.dbm.test /etc/hosts || echo "127.0.0.1 updates.dbm.test" >> /etc/hosts

echo "== PKI de prueba: CA del origen (firma el cert del servidor) y CA «corporativa» de mitmproxy =="
cd $W
openssl req -x509 -newkey rsa:2048 -nodes -keyout origin-ca.key -out origin-ca.pem -subj "/CN=DBM Spike Origin CA" -days 2 \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout srv.key -out srv.csr -subj "/CN=updates.dbm.test" 2>/dev/null
printf "subjectAltName=DNS:updates.dbm.test\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n" > ext
openssl x509 -req -in srv.csr -CA origin-ca.pem -CAkey origin-ca.key -CAcreateserial -out srv.pem -days 2 -extfile ext 2>/dev/null
python3 /work/scripts/s6-manifest.py $A/v0.0.2 $W/srv 0.0.2
python3 /work/scripts/s6-server.py $W/srv $W/srv.pem $W/srv.key $W 8443 & sleep 1
/opt/mitm/bin/mitmdump -p 8080 --set confdir=$W/mitm --set ssl_verify_upstream_trusted_ca=$W/origin-ca.pem \
  --set flow_detail=1 > $W/mitm.log 2>&1 &
sleep 4; ls $W/mitm | tr '\n' ' '; echo

trust() { cp "$2" "/usr/local/share/ca-certificates/$1.crt"; update-ca-certificates >/dev/null 2>&1; }
untrust() { rm -f "/usr/local/share/ca-certificates/$1.crt"; update-ca-certificates --fresh >/dev/null 2>&1; }

# run <nombre> <binario> [VAR=valor ...]: corre el updater en modo «descargar» y resume el informe.
run() {
  NAME=$1; EXE=$2; CODE=0; shift 2
  rm -f $W/rep-$NAME.jsonl
  env -i PATH=/usr/bin:/bin HOME=/tmp DISPLAY=:99 DBM_S6_MODE=update DBM_S6_NO_INSTALL=1 DBM_S6_REPORT=$W/rep-$NAME.jsonl "$@" \
    timeout 60 "$EXE" >/dev/null 2>&1 || CODE=$?
  printf '%-34s salida=%s  ' "$NAME" "$CODE"
  python3 -I - $W/rep-$NAME.jsonl <<'PY'
import json, sys
try:
    ev = [json.loads(l) for l in open(sys.argv[1])]
except FileNotFoundError:
    print("sin informe"); sys.exit()
if not ev:
    print("informe vacío"); sys.exit()
names = [e["event"] for e in ev]
err = next((e["detail"]["error"] for e in ev if e["event"] == "error"), None)
print("|".join(names), ("-> " + err[:150]) if err else "")
PY
}
PROXY="HTTPS_PROXY=http://127.0.0.1:8080 https_proxy=http://127.0.0.1:8080"

echo; echo "== T016 matriz de TLS: pila rustls (verificador de la plataforma, por defecto) =="
run A-directo-sin-confiar-en-origen $BIN/updater-rustls
trust dbm-origin $W/origin-ca.pem
run B-directo-confiando-en-origen $BIN/updater-rustls
run C-proxy-CA-corp-NO-confiada $BIN/updater-rustls $PROXY
trust dbm-corp $W/mitm/mitmproxy-ca-cert.pem
run D-proxy-CA-corp-en-almacen-SO $BIN/updater-rustls $PROXY
run D2-proxy-solo-minusculas $BIN/updater-rustls https_proxy=http://127.0.0.1:8080
run D4-proxy-muerto-prueba-de-que-lo-usa $BIN/updater-rustls HTTPS_PROXY=http://127.0.0.1:9
run D3-proxy-y-NO_PROXY-del-host $BIN/updater-rustls $PROXY NO_PROXY=updates.dbm.test
# grep -c imprime 0 y sale con 1 si no hay pedidos: 0 es un resultado válido de la matriz.
echo "pedidos vistos por mitmproxy (desde su log): $(grep -c 'updates.dbm.test' $W/mitm.log || true)"
echo; echo "== misma matriz con la pila native-tls (OpenSSL) =="
untrust dbm-corp
run E-native-proxy-CA-corp-NO-confiada $BIN/updater-native-tls $PROXY
trust dbm-corp $W/mitm/mitmproxy-ca-cert.pem
run F-native-proxy-CA-corp-en-almacen $BIN/updater-native-tls $PROXY
echo; echo "== la firma propia sigue mandando aunque el TLS esté bien (descarga alterada, vía proxy) =="
echo tamper > $W/mode
run G-descarga-alterada $BIN/updater-rustls $PROXY
echo ok > $W/mode
echo; echo "== qué tiene el updater de reqwest para el proxy del sistema (solo variables de entorno en Linux) =="
R=$(ls -d /cache/cargo/registry/src/*/reqwest-0.13.5)
# Sin coincidencias también es un hallazgo (reqwest no consulta el proxy de la plataforma); sed y no head, para no cortar
# la tubería antes de tiempo (SIGPIPE con pipefail).
{ grep -n "gsettings\|PAC\|proxy.pac\|get_from_platform\|fn get_sys_proxies" $R/src/async_impl/../proxy.rs \
  || echo "(sin coincidencias)"; } | sed -n 1,12p
echo "clientes que vieron los pedidos del servidor (127.0.0.1 = vía proxy local o directo):"; cut -d' ' -f1 $W/server.log | sort | uniq -c
