#!/usr/bin/env bash
# Búsqueda de secretos con gitleaks dentro de `make verify` (015 T027, FR-018): la historia de Git (como el job
# secrets-scan de ci.yml) y el árbol de trabajo, para que un secreto todavía sin commitear también haga fallar.
# Configuración: <raíz>/.gitleaks.toml (reglas por defecto + excepciones acotadas por ruta y valor).
#
# Uso: secrets-scan.sh [raíz]   (por defecto, el directorio actual; tiene que ser un repositorio de Git)
# Árbol de trabajo = archivos versionados (con sus cambios sin commitear) y archivos nuevos que Git no ignora. Los ignorados
# (node_modules/, .env locales, salidas de build) no se miran: no se suben y traerían falsos positivos de terceros. Se copian
# a una carpeta temporal, con las mismas rutas relativas que en el repo (las excepciones van por ruta).
# Salida: 0 sin hallazgos; 1 si gitleaks encuentra algo (con el valor tapado, --redact), si falta gitleaks o si no se pudo
# preparar el análisis.
# Complejidad: O(h + a) tiempo; h = bytes de la historia, a = bytes del árbol de trabajo no ignorado. Memoria: la de
# gitleaks; la lista de archivos pasa en streaming (NUL) sin lanzar un proceso por archivo.
set -uo pipefail
root=${1:-.}

if ! command -v gitleaks >/dev/null; then
  echo "FALLA: gitleaks no está instalado en esta imagen: reconstruí la imagen dev (docker/dev/tools.lock)" >&2
  exit 1
fi
root=$(cd "$root" && pwd) || exit 1
config=$root/.gitleaks.toml
[ -f "$config" ] || { echo "FALLA: falta $config" >&2; exit 1; }
tree=$(mktemp -d) || exit 1
trap 'rm -rf "$tree"' EXIT

rc=0
echo "-- gitleaks sobre la historia de Git"
gitleaks git --config "$config" --redact --no-banner --exit-code 1 "$root" || rc=1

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
if ! (cd "$tree" && git init -q && git add -A -f \
      && git -c user.name=verify -c user.email=verify@localhost.invalid -c commit.gpgsign=false commit -qm arbol --no-verify \
        --allow-empty); then
  echo "FALLA: no se pudo preparar la copia del árbol de trabajo" >&2
  exit 1
fi
gitleaks git --config "$config" --redact --no-banner --exit-code 1 "$tree" || rc=1

[ "$rc" -eq 0 ] || echo "FALLA: gitleaks encontró posibles secretos (valores tapados). Si es un falso positivo, la excepción" \
  "la revisa una persona en .gitleaks.toml, acotada por ruta y valor." >&2
exit "$rc"
