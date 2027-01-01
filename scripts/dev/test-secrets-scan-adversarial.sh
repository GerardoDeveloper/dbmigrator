#!/usr/bin/env bash
# Pruebas adversariales de scripts/dev/secrets-scan.sh (015 T027, test-breaker): formas realistas de que un secreto pase
# en verde sin que gitleaks lo haya mirado (comentario gitleaks:allow, huellas de .gitleaksignore, atributos de Git que
# ocultan el contenido, archivos binarios, variables GIT_* que exporta git a los hooks y a `rebase -x`), que el control no
# escriba en el repo que analiza, y casos que tienen que aguantar (nombres difíciles, repo sin commits, git worktree,
# archivo ignorado agregado con -f, variables de gitleaks).
# Corre sobre repos temporales con el .gitleaks.toml real. Las claves se arman al correr, por partes: este archivo no trae
# el literal de ninguna. No son claves reales.
# Salida: 0 si todos los casos se comportan como se espera; 1 si alguno no.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
scan=$here/secrets-scan.sh
config=$here/../../.gitleaks.toml
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0
# Las variables que git exporta a los hooks no tienen que venir del entorno de quien corre esta prueba.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_COMMON_DIR
prefix=AKIA
fake_key="${prefix}QZ7XK4MBV2R6T3WH"
gcommit=(-c user.name=prueba -c user.email=prueba@example.invalid -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q)

# new_repo <nombre>: repo temporal con un commit limpio y el .gitleaks.toml real; imprime su ruta.
new_repo() {
  local r=$tmp/$1
  mkdir -p "$r" && cp "$config" "$r/.gitleaks.toml" && printf 'node_modules/\n*.local\n' > "$r/.gitignore"
  git -C "$r" init -q && git -C "$r" add -A && git -C "$r" "${gcommit[@]}" -m base
  echo "$r"
}

# commit_all <repo> <mensaje>: commitea todo lo que hay en el árbol.
commit_all() { git -C "$1" add -A && git -C "$1" "${gcommit[@]}" -m "$2"; }

# expect <nombre> <código esperado> <repo> [VAR=valor...]: corre el control (con esas variables) y compara el código.
expect() {
  local name=$1 code=$2 repo=$3 out rc; shift 3
  out=$(env "$@" bash "$scan" "$repo" 2>&1); rc=$?
  if [ "$rc" -ne "$code" ]; then
    echo "FALLA: $name (código $rc, esperado $code)"; echo "    ${out//$'\n'/$'\n'    }" | tail -n 6
    fails=$((fails + 1)); return
  fi
  if grep -qF "$fake_key" <<< "$out"; then echo "FALLA: $name (la salida muestra la clave)"; fails=$((fails + 1)); return; fi
  echo "ok: $name"
}

# --- Excepciones que no pasan por .gitleaks.toml (la política: acotadas por ruta Y valor, revisadas por una persona) ---
# Un comentario en la misma línea apaga la regla para cualquier valor y cualquier ruta (gitleaks tiene
# --ignore-gitleaks-allow para no respetarlo).
r=$(new_repo allow-nuevo); printf 'aws_key = "%s" # gitleaks:allow\n' "$fake_key" > "$r/config.txt"
expect "comentario gitleaks:allow en un archivo nuevo no exceptúa el secreto" 1 "$r"
r=$(new_repo allow-commit); printf 'aws_key = "%s" # gitleaks:allow\n' "$fake_key" > "$r/config.txt"; commit_all "$r" x
expect "comentario gitleaks:allow commiteado no exceptúa el secreto" 1 "$r"

# .gitleaksignore con la huella global (archivo:regla:línea, sin commit) tapa cualquier valor en esa línea, en la historia
# y en el árbol. .gitleaks.toml dice que las reemplaza; el control no tiene que seguir respetándolas.
r=$(new_repo gitleaksignore); printf 'aws_key = "%s"\n' "$fake_key" > "$r/config.txt"
printf 'config.txt:aws-access-token:1\n' > "$r/.gitleaksignore"
expect ".gitleaksignore con huella global no exceptúa un secreto nuevo" 1 "$r"
commit_all "$r" x
expect ".gitleaksignore con huella global no exceptúa un secreto commiteado" 1 "$r"

# --- Contenido que gitleaks no llega a leer ---
# Un .gitattributes del propio repo que marca un tipo de archivo como binario (o sin diff) hace que `git log -p` muestre
# «Binary files differ» y gitleaks no vea el valor, ni en la copia del árbol ni en la historia.
r=$(new_repo attr-binary); printf '*.env binary\n' > "$r/.gitattributes"; printf 'AWS_KEY=%s\n' "$fake_key" > "$r/prod.env"
expect "secreto en un archivo marcado binary por .gitattributes (sin commitear) falla" 1 "$r"
r=$(new_repo attr-diff); printf '*.env -diff\n' > "$r/.gitattributes"; printf 'AWS_KEY=%s\n' "$fake_key" > "$r/prod.env"
commit_all "$r" x
expect "secreto commiteado en un archivo con -diff en .gitattributes falla" 1 "$r"
# Un archivo de texto con un byte NUL (por ejemplo, un volcado o un .sqlite) Git lo trata como binario.
r=$(new_repo nul); printf 'AWS_KEY=%s\n\0\n' "$fake_key" > "$r/volcado.txt"
expect "secreto en un archivo con un byte NUL (binario para Git) falla" 1 "$r"

# --- Variables que git exporta: el control no escribe en el repo analizado ---
# `git rebase -x 'make verify'` exporta GIT_DIR y GIT_WORK_TREE; el pre-commit de un git worktree, GIT_DIR y
# GIT_INDEX_FILE. La copia temporal del árbol no puede terminar commiteada ni indexada en el repo real.
r=$(new_repo git-dir); printf 'aws_key = "%s"\n' "$fake_key" > "$r/config.txt"
before=$(git -C "$r" rev-list --count HEAD)
expect "con GIT_DIR y GIT_WORK_TREE exportados detecta el secreto" 1 "$r" GIT_DIR="$r/.git" GIT_WORK_TREE="$r"
after=$(git -C "$r" rev-list --count HEAD)
if [ "$before" = "$after" ]; then echo "ok: con GIT_DIR exportado no commitea en el repo analizado"
else echo "FALLA: con GIT_DIR exportado commiteó en el repo analizado ($before -> $after commits: $(git -C "$r" log -1 --format=%s))"
  fails=$((fails + 1)); fi
r=$(new_repo git-index); printf 'aws_key = "%s"\n' "$fake_key" > "$r/config.txt"
before=$(git -C "$r" ls-files --cached | sort | sha256sum)
expect "con GIT_INDEX_FILE exportado detecta el secreto" 1 "$r" GIT_INDEX_FILE="$r/.git/index"
after=$(git -C "$r" ls-files --cached | sort | sha256sum)
if [ "$before" = "$after" ]; then echo "ok: con GIT_INDEX_FILE exportado no toca el índice del repo analizado"
else echo "FALLA: con GIT_INDEX_FILE exportado cambió el índice del repo analizado ($(git -C "$r" ls-files --cached | tr '\n' ' '))"
  fails=$((fails + 1)); fi

# --- Casos que tienen que aguantar ---
r=$(new_repo nombres); mkdir -p "$r/con espacio" "$r/-C"
printf 'k="%s"\n' "$fake_key" > "$r/con espacio/a b.txt"
expect "secreto en una ruta con espacios falla" 1 "$r"
r=$(new_repo guion); mkdir -p "$r/-C"; printf 'x\n' > "$r/--checkpoint-action=exec=false"; printf 'x\n' > "$r/-C/--null"
printf 'k="%s"\n' "$fake_key" > "$r/-C/a.txt"
expect "nombres que parecen opciones de tar no rompen la copia y el secreto falla" 1 "$r"
r=$(new_repo unicode); f=$'e\xcc\x81\xf0\x9f\x94\x91\xd7\xa9\xd7\x9c\xd7\x95\xd7\x9d\xe2\x80\x8f\xef\xbb\xbf.txt'
printf 'k="%s"\n' "$fake_key" > "$r/$f"
expect "secreto en un archivo con nombre Unicode (combinante, emoji, RTL, BOM) falla" 1 "$r"
r=$(new_repo salto); printf 'k="%s"\n' "$fake_key" > "$r/a"$'\n'"b.txt"
expect "secreto en un archivo con salto de línea en el nombre falla" 1 "$r"
r=$(new_repo crlf); printf 'k="%s"\r\n' "$fake_key" > "$r/c.bat"
expect "secreto con fin de línea CRLF falla" 1 "$r"
r=$(new_repo forzado); printf 'k="%s"\n' "$fake_key" > "$r/x.local"; git -C "$r" add -f x.local
expect "archivo ignorado agregado con git add -f (sin commitear) falla" 1 "$r"
r=$tmp/sin-commits; mkdir -p "$r"; cp "$config" "$r/.gitleaks.toml"; git -C "$r" init -q
expect "repo sin commits y limpio pasa (sin falso positivo)" 0 "$r"
printf 'k="%s"\n' "$fake_key" > "$r/c.txt"
expect "repo sin commits con un secreto nuevo falla" 1 "$r"
r=$(new_repo principal); git -C "$r" worktree add -q "$tmp/otro-arbol" 2>/dev/null
printf 'k="%s"\n' "$fake_key" > "$tmp/otro-arbol/c.txt"
expect "secreto sin commitear en un git worktree falla" 1 "$tmp/otro-arbol"
r=$(new_repo config-env); printf 'k="%s"\n' "$fake_key" > "$r/c.txt"
printf '[[allowlists]]\npaths = [".*"]\n' > "$tmp/todo-permitido.toml"
expect "GITLEAKS_CONFIG con otra configuración no cambia la del repo" 1 "$r" GITLEAKS_CONFIG="$tmp/todo-permitido.toml" \
  GITLEAKS_CONFIG_TOML="$(cat "$tmp/todo-permitido.toml")"
r=$(new_repo espacio-raiz); mv "$r" "$tmp/raíz con espacio"; r="$tmp/raíz con espacio"
printf 'k="%s"\n' "$fake_key" > "$r/c.txt"
expect "raíz del repo con espacios y Unicode, secreto falla" 1 "$r"

if [ "$fails" -gt 0 ]; then echo "test-secrets-scan-adversarial: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-secrets-scan-adversarial: todos los casos pasaron"
