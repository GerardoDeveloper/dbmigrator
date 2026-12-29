#!/usr/bin/env bash
# Control de documentación de `make verify` (015 T008, NC-015.9). Corre en la raíz del repo, después de que verify.sh
# instaló las dependencias con npm ci (no instala de nuevo: una sola instalación por corrida).
# Uso: check-docs.sh [--npm-failed]   (--npm-failed: npm ci falló en esta corrida; no se corre con dependencias viejas)
#   1. Siempre revisa que ningún archivo de .github/ (workflows, acciones compuestas, configuración; no los .md) mencione
#      SKIP_DOCS ni pise o borre CI o GITHUB_ACTIONS: así no se puede evadir desde CI la regla del punto 3.
#   2. SKIP_DOCS vacío o sin definir: corre `npm run check:docs`. Exactamente `1`: lo omite con un AVISO. Cualquier otro
#      valor es un error (no se adivina qué quiso decir).
#   3. En CI (CI con valor distinto de vacío, `false` y `0`, o GITHUB_ACTIONS=true, que GitHub define y no deja pisar con
#      `env:`), SKIP_DOCS=1 es FALLA: solo vale en el árbol de un experto.
#   4. Si package.json no tiene el script `check:docs`, falla con un mensaje: no se saltea en silencio.
# Salida: 0 si pasa o si se omitió legítimamente; 1 con mensaje ante un error de política; si no, el código de check:docs.
set -euo pipefail

# fail <mensaje>: imprime el mensaje en stderr con el prefijo del script y termina con 1.
fail() {
  echo "check-docs: $1" >&2
  exit 1
}

# in_ci: 0 si corre en integración continua. Por qué también GITHUB_ACTIONS: un workflow puede pisar CI con `env:`, pero
# GitHub no deja pisar las variables GITHUB_*.
in_ci() {
  case "${CI:-}" in '' | false | 0) ;; *) return 0 ;; esac
  [ "${GITHUB_ACTIONS:-}" = true ]
}

# workflows_guard: falla si algún archivo de .github/ que no sea .md menciona SKIP_DOCS, asigna CI o GITHUB_ACTIONS
# (`CI:`, `CI=`) o los borra (`unset CI`, `env -u CI`). Por qué todo .github/ y no solo workflows/: una acción compuesta
# (.github/actions/*/action.yml) corre dentro del job igual que un paso. Los .md (plantilla de PR) no se ejecutan.
# Es texto plano de configuración, no código fuente: alcanza con grep (L-010).
# Complejidad: O(l) en una sola pasada de grep; l = líneas de los archivos de .github/.
workflows_guard() {
  local dir=.github hits
  [ -d "$dir" ] || return 0
  hits=$(grep -rnE --exclude='*.md' '(^|[^A-Za-z0-9_])SKIP_DOCS([^A-Za-z0-9_]|$)|(^|[^A-Za-z0-9_.-])(CI|GITHUB_ACTIONS)[[:space:]]*[:=]|(unset|-u)[[:space:]]+(CI|GITHUB_ACTIONS)([^A-Za-z0-9_]|$)' "$dir" || true)
  [ -z "$hits" ] && return 0
  printf '%s\n' "$hits" >&2
  fail "un workflow menciona SKIP_DOCS o pisa CI/GITHUB_ACTIONS (en .github/, líneas arriba): en CI check:docs no se puede omitir (NC-015.9)"
}

# has_docs_script: 0 si package.json define el script check:docs. Errores: 1 si el JSON no se puede leer.
has_docs_script() {
  python3 -c '
import json, sys
scripts = json.load(open("package.json", encoding="utf-8-sig")).get("scripts") or {}
sys.exit(0 if "check:docs" in scripts else 3)'
}

workflows_guard
case "${SKIP_DOCS:-}" in
  '') ;;
  1)
    in_ci && fail "SKIP_DOCS=1 está prohibido en CI: la verificación integrada exige check:docs (015 T008, NC-015.9)"
    echo "AVISO: SKIP_DOCS=1: se omite check:docs. Solo vale en el árbol de un experto; esta verificación NO es completa"
    exit 0
    ;;
  *) fail "SKIP_DOCS='$SKIP_DOCS' no es válido: usá SKIP_DOCS=1 para omitir check:docs o dejalo vacío" ;;
esac
if [ ! -f package.json ]; then
  echo "AVISO: omitido check:docs: no hay package.json (todavía no existe esa parte del producto)"
  exit 0
fi
code=0
has_docs_script || code=$?
[ "$code" -ne 3 ] || fail "package.json no define el script check:docs (lo trae 015 T008): sin él no se controla la documentación"
[ "$code" -eq 0 ] || fail "no se pudo leer package.json (ver el error arriba)"
[ "${1:-}" != --npm-failed ] || fail "no se corre check:docs: npm ci falló en esta corrida (ver ese control arriba)"
npm run check:docs
