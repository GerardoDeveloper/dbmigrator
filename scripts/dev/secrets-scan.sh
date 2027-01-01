#!/usr/bin/env bash
# Búsqueda de secretos con gitleaks dentro de `make verify` (015 T027, FR-018): la historia de Git (como el job
# secrets-scan de ci.yml) y el árbol de trabajo, para que un secreto todavía sin commitear también haga fallar.
# Configuración: <raíz>/.gitleaks.toml (reglas por defecto + excepciones acotadas por ruta y valor). Es la única vía de
# excepción: el comentario gitleaks:allow no cuenta (--ignore-gitleaks-allow) y .gitleaksignore solo admite huellas con
# commit (check-gitleaksignore.sh). ci.yml repite las mismas opciones de gitleaks, escritas a mano (no comparten variable);
# test-secrets-scan.sh comprueba que coincidan en las opciones clave.
#
# Uso: secrets-scan.sh [raíz]   (por defecto, el directorio actual; tiene que ser un repositorio de Git)
# Árbol de trabajo = archivos versionados (con sus cambios sin commitear) y archivos nuevos que Git no ignora. Los ignorados
# (node_modules/, .env locales, salidas de build) no se miran: no se suben y traerían falsos positivos de terceros. Se copian
# a una carpeta temporal, con las mismas rutas relativas que en el repo (las excepciones van por ruta).
# Entorno: se descarta todo salvo PATH, HOME, TMPDIR, TERM y el idioma. Así las GIT_* que git exporta a los hooks y a
#   `rebase -x` (GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE…) no desvían la copia al repo real, y GITLEAKS_* no cambia la
#   configuración.
# Salida: 0 sin hallazgos; 1 si gitleaks encuentra algo (con el valor tapado, --redact), si falta gitleaks, si
# .gitleaksignore trae una huella sin commit o si no se pudo preparar el análisis.
# Complejidad: O(h + a) tiempo; h = bytes de la historia, a = bytes del árbol de trabajo no ignorado. Memoria: la de
# gitleaks; la lista de archivos pasa en streaming (NUL) sin lanzar un proceso por archivo.
set -uo pipefail
# Lista de lo permitido (L-020): compgen -e nombra las exportadas; el resto se borra antes de llamar a git o a gitleaks.
for v in $(compgen -e); do
  case $v in PATH | HOME | TMPDIR | TERM | LANG | LANGUAGE | LC_*) ;; *) unset "$v" 2>/dev/null ;; esac
done
root=${1:-.}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd) || exit 1

if ! command -v gitleaks >/dev/null; then
  echo "FALLA: gitleaks no está instalado en esta imagen: reconstruí la imagen dev (docker/dev/tools.lock)" >&2
  exit 1
fi
root=$(cd "$root" && pwd) || exit 1
config=$root/.gitleaks.toml
[ -f "$config" ] || { echo "FALLA: falta $config" >&2; exit 1; }
bash "$here/check-gitleaksignore.sh" "$root/.gitleaksignore" || exit 1
tree=$(mktemp -d) || exit 1
trap 'rm -rf "$tree"' EXIT

# --text: un .gitattributes con binary o -diff (o un byte NUL) haría que git log muestre «Binary files differ» y gitleaks
# no vería el contenido. --no-textconv/--no-ext-diff: el diff es el texto crudo, no el de un filtro configurado. El resto
# repite lo que gitleaks 8.30.1 pone cuando no recibe --log-opts. -i: el .gitleaksignore ya revisado, no el de la carpeta
# actual. Sin espacios dentro de cada opción: gitleaks parte --log-opts por espacios.
gl_args=(--config "$config" --redact --no-banner --exit-code 1 --ignore-gitleaks-allow -i "$root"
  "--log-opts=--full-history --all --diff-filter=tuxdb --text --no-textconv --no-ext-diff")

rc=0
echo "-- gitleaks sobre la historia de Git"
gitleaks git "${gl_args[@]}" "$root" || rc=1

echo "-- gitleaks sobre el árbol de trabajo (versionado y nuevo no ignorado)"
# Un archivo versionado que se borró sin commitear sigue en la lista de ls-files: se salta (ya lo cubre la historia).
if ! (cd "$root" && git ls-files -z --cached --others --exclude-standard \
      | while IFS= read -r -d '' f; do if [ -e "$f" ] || [ -L "$f" ]; then printf '%s\0' "$f"; fi; done \
      | tar --null --no-recursion -T - -cf - | tar -xf - -C "$tree"); then
  echo "FALLA: no se pudo copiar el árbol de trabajo para analizarlo" >&2
  exit 1
fi
# La copia se analiza como un repo de un solo commit (gitleaks git) y no con `gitleaks dir`: en 8.30.1 el modo dir salta
# entero un archivo cuya ruta figura en una excepción con condition = "AND", aunque el valor no coincida; el modo git sí
# exige ruta Y valor, como ci.yml. -f: un archivo versionado que además coincide con .gitignore también se analiza.
# --git-dir y --work-tree explícitos, sin plantillas, hooks ni configuración global o del sistema: la copia no puede
# escribir fuera de su carpeta.
copy_git=(env GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 git --git-dir="$tree/.git" --work-tree="$tree"
  -c core.hooksPath=/dev/null -c user.name=verify -c user.email=verify@localhost.invalid -c commit.gpgsign=false)
if ! ("${copy_git[@]}" init -q --template= && "${copy_git[@]}" add -A -f \
      && "${copy_git[@]}" commit -qm arbol --no-verify --allow-empty); then
  echo "FALLA: no se pudo preparar la copia del árbol de trabajo" >&2
  exit 1
fi
gitleaks git "${gl_args[@]}" "$tree" || rc=1

[ "$rc" -eq 0 ] || echo "FALLA: gitleaks encontró posibles secretos (valores tapados). Si es un falso positivo, la excepción" \
  "la revisa una persona en .gitleaks.toml, acotada por ruta y valor." >&2
exit "$rc"
