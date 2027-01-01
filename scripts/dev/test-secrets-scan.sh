#!/usr/bin/env bash
# Prueba de scripts/dev/secrets-scan.sh (015 T027): un secreto falso sembrado hace fallar gitleaks en el árbol de trabajo
# (archivo nuevo o versionado con cambios) y en la historia (commiteado y después borrado); un repo limpio, un archivo
# ignorado por Git, la excepción acotada de .gitleaks.toml y una huella con commit en .gitleaksignore pasan; la misma ruta
# exceptuada con otro valor y una línea de .gitleaksignore sin commit fallan.
# Corre en `make verify`, sobre repos temporales con el .gitleaks.toml real del proyecto.
# Las claves se arman al correr, por partes: este archivo no contiene el literal de ninguna (así no lo marcan gitleaks ni
# Trivy al escanear el repo). No son claves reales: el cuerpo es inventado.
# Salida: 0 si todos los casos se comportan como se espera; 1 si alguno no.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
scan=$here/secrets-scan.sh
config=$here/../../.gitleaks.toml
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0
# Forma de una clave de acceso de AWS (prefijo + 16 caracteres A-Z2-7), que las reglas por defecto de gitleaks reconocen.
prefix=AKIA
fake_key="${prefix}QZ7XK4MBV2R6T3WH"
# El valor que .gitleaks.toml exceptúa solo en scripts/dev/test-check-lessons.sh.
allowed_key="${prefix}ABCDEFGHIJKLMNOP"

# new_repo <nombre>: crea un repo con un commit limpio (y el .gitleaks.toml real) e imprime su ruta.
# Parámetros: $1 nombre de la carpeta dentro de $tmp. Retorno: 0 si el commit sale bien; la ruta va a stdout, para
# capturarla con $(…). Efectos: crea el repo y su commit base dentro de la carpeta temporal del script.
new_repo() {
  local r=$tmp/$1
  mkdir -p "$r/scripts/dev" && cp "$config" "$r/.gitleaks.toml" && printf 'node_modules/\n*.local\n' > "$r/.gitignore"
  printf 'echo hola\n' > "$r/scripts/dev/test-check-lessons.sh"
  git -C "$r" init -q && git -C "$r" add -A \
    && git -C "$r" -c user.name=prueba -c user.email=prueba@example.invalid -c commit.gpgsign=false commit -qm base
  echo "$r"
}

# commit_all <repo> <mensaje>: commitea todo lo que hay en el árbol.
# Parámetros: $1 ruta del repo, $2 mensaje del commit. Retorno: el de git commit. Efectos: agrega un commit al repo; los
# casos lo usan para dejar un secreto o un borrado en la historia.
commit_all() {
  git -C "$1" add -A && git -C "$1" -c user.name=prueba -c user.email=prueba@example.invalid -c commit.gpgsign=false \
    commit -qm "$2"
}

# expect <nombre> <código esperado> <repo>: corre el control y compara el código; con falla, exige el mensaje y que la
# clave no aparezca en la salida (--redact).
# Parámetros: $1 nombre del caso, $2 código esperado, $3 ruta del repo. Retorno: ninguno (vuelve 0 siempre). Efectos: suma
# 1 a `fails` ante una diferencia y escribe «ok» o «FALLA» en stdout. Sin el chequeo de la clave, un `--redact` roto
# pasaría sin que nadie lo note.
expect() {
  local out rc
  out=$(bash "$scan" "$3" 2>&1); rc=$?
  if [ "$rc" -ne "$2" ]; then
    echo "FALLA: $1 (código $rc, esperado $2)"; echo "    ${out//$'\n'/$'\n'    }"; fails=$((fails + 1)); return
  fi
  if [ "$2" -ne 0 ] && ! grep -qF "posibles secretos" <<< "$out"; then
    echo "FALLA: $1 (sin el mensaje de hallazgo)"; fails=$((fails + 1)); return
  fi
  if grep -qF "$fake_key" <<< "$out"; then echo "FALLA: $1 (la salida muestra la clave)"; fails=$((fails + 1)); return; fi
  echo "ok: $1"
}

r=$(new_repo limpio); expect "repo limpio pasa (control positivo)" 0 "$r"

r=$(new_repo nuevo); printf 'aws_key = "%s"\n' "$fake_key" > "$r/config.txt"
expect "secreto en un archivo nuevo sin commitear falla" 1 "$r"

r=$(new_repo commiteado); printf 'echo hola\nkey="%s"\n' "$fake_key" > "$r/scripts/dev/otro.sh"; commit_all "$r" otro
expect "secreto commiteado falla" 1 "$r"

r=$(new_repo historia); printf 'aws_key = "%s"\n' "$fake_key" > "$r/viejo.txt"; commit_all "$r" siembra
rm "$r/viejo.txt"; commit_all "$r" borrado
expect "secreto borrado del árbol pero en la historia falla" 1 "$r"

# Archivo versionado con un cambio sin commitear, en la ruta que .gitleaks.toml exceptúa pero con otro valor.
r=$(new_repo cambio-sin-commit); printf 'echo hola\nkey="%s"\n' "$fake_key" > "$r/scripts/dev/test-check-lessons.sh"
expect "cambio sin commitear en la ruta exceptuada, con otro valor, falla" 1 "$r"

r=$(new_repo ignorado); mkdir -p "$r/node_modules/x"; printf 'k="%s"\n' "$fake_key" > "$r/node_modules/x/a.js"
printf 'k="%s"\n' "$fake_key" > "$r/config.local"
expect "secreto en archivos que Git ignora no cuenta (no se suben)" 0 "$r"

r=$(new_repo exceptuado); printf 'echo hola\nkey="%s"\n' "$allowed_key" > "$r/scripts/dev/test-check-lessons.sh"
commit_all "$r" exceptuado
expect "valor exceptuado en su ruta exceptuada pasa" 0 "$r"

# Huella con commit en .gitleaksignore (la forma que se acepta): exceptúa el hallazgo de ese commit y nada más.
r=$(new_repo huella-commit); printf 'aws_key = "%s"\n' "$fake_key" > "$r/viejo.txt"; commit_all "$r" siembra
sembrado=$(git -C "$r" rev-parse HEAD); rm "$r/viejo.txt"; commit_all "$r" borrado
printf '# falso positivo revisado\n%s:viejo.txt:aws-access-token:1\n' "$sembrado" > "$r/.gitleaksignore"
expect "huella con commit en .gitleaksignore exceptúa ese hallazgo de la historia" 0 "$r"
printf 'aws_key = "%s"\n' "$fake_key" > "$r/viejo.txt"
expect "la huella con commit no exceptúa el mismo secreto vuelto a poner en el árbol" 1 "$r"
printf '%s:viejo.txt:aws-access-token\n' "$sembrado" > "$r/.gitleaksignore"; rm "$r/viejo.txt"
out=$(bash "$scan" "$r" 2>&1); rc=$?
if [ "$rc" -eq 1 ] && grep -qF ".gitleaksignore:1 no es una huella con commit" <<< "$out"; then
  echo "ok: .gitleaksignore con una línea de 3 campos que empieza con un commit falla y dice la línea"
else echo "FALLA: .gitleaksignore de 3 campos (código $rc): $out"; fails=$((fails + 1)); fi

r=$(new_repo borrado-sin-commit); rm "$r/scripts/dev/test-check-lessons.sh"
expect "archivo versionado borrado sin commitear no rompe el análisis" 0 "$r"

# Sin gitleaks el control falla (no se omite en silencio): PATH sin el binario, con las herramientas básicas.
nogl=$tmp/bin; mkdir -p "$nogl"
for t in bash git tar mktemp rm cat dirname; do ln -s "$(command -v "$t")" "$nogl/$t"; done
out=$(PATH=$nogl bash "$scan" "$tmp/limpio" 2>&1); rc=$?
if [ "$rc" -eq 1 ] && grep -qF "gitleaks no está instalado" <<< "$out"; then echo "ok: sin gitleaks falla"
else echo "FALLA: sin gitleaks (código $rc): $out"; fails=$((fails + 1)); fi

# ci.yml (secrets-scan) aplica la misma regla: las mismas opciones de gitleaks y la revisión de .gitleaksignore.
ci=$here/../../.github/workflows/ci.yml; missing=""
for want in "--ignore-gitleaks-allow" "--log-opts=--full-history --all --diff-filter=tuxdb --text --no-textconv --no-ext-diff" \
  "bash scripts/dev/check-gitleaksignore.sh .gitleaksignore"; do
  if [[ $want != bash* ]] && ! grep -qF -- "$want" "$scan"; then missing+=" (secrets-scan.sh) «$want»"; fi
  grep -qF -- "$want" "$ci" || missing+=" (ci.yml) «$want»"
done
if [ -z "$missing" ]; then echo "ok: ci.yml usa las mismas opciones de gitleaks que secrets-scan.sh"
else echo "FALLA: ci.yml y secrets-scan.sh no aplican la misma regla; falta:$missing"; fails=$((fails + 1)); fi

if [ "$fails" -gt 0 ]; then echo "test-secrets-scan: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-secrets-scan: todos los casos pasaron"
