#!/usr/bin/env bash
# Instala o actualiza los comandos y plantillas de GitHub Spec-kit en el repo (`make speckit-init`, 015 FR-040).
# Corre dentro del contenedor `dev`, donde `specify` está fijado por versión y hash (docker/dev/tools.lock).
# Qué hace, en orden:
#   1. Comprueba que el `specify` instalado sea la versión de tools.lock (sin eso, el resultado no es reproducible).
#   2. Guarda una copia de las rutas protegidas (constitución, anexos, CLAUDE.md, README.md, documentation/, agentes,
#      comandos y permisos de .claude/).
#   3. Corre `specify init --here --force` con la integración de Claude Code y scripts de bash, sin red ni preguntas.
#   4. Si `specify` tocó una ruta protegida, la restaura desde la copia y sale con error: nunca se pisa en silencio.
#   5. Adapta las rutas: las specs del proyecto viven en documentation/specs/, no en specs/ (001 FR-007a).
#   6. Corre scripts/dev/check-speckit.sh.
# Efectos: escribe .claude/skills/speckit-*/ y .specify/{scripts,templates,workflows,integrations}, más los JSON de estado.
# Salida: 0 si todo quedó instalado y adaptado; 1 si falla la versión, una ruta protegida o el control final.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

# Rutas que Spec-kit no debe modificar (las mantiene el proyecto).
PROTECTED=(.specify/memory CLAUDE.md README.md documentation .claude/agents .claude/commands .claude/settings.json)

# expected_version: imprime la versión de specify-cli fijada en docker/dev/tools.lock.
# Falla si la variable no está, porque sin versión fijada no hay build reproducible (FR-014).
expected_version() {
  local v
  v=$(sed -n 's/^SPECIFY_CLI_VERSION=//p' docker/dev/tools.lock)
  [ -n "$v" ] || { echo "Falta SPECIFY_CLI_VERSION en docker/dev/tools.lock" >&2; return 1; }
  echo "$v"
}

# check_cli_version: compara la versión del `specify` del PATH con la fijada; falla si difieren o si no está instalado.
check_cli_version() {
  local want have
  want=$(expected_version)
  command -v specify >/dev/null || { echo "No está el CLI specify: corré 'make speckit-init' (usa el contenedor dev)." >&2; return 1; }
  # La versión se lee del paquete instalado, no del texto de `specify version`, que cambia entre versiones.
  have=$("$(dirname "$(readlink -f "$(command -v specify)")")/python" -c \
    'import importlib.metadata as m; print(m.version("specify-cli"))' 2>/dev/null) \
    || { echo "No se pudo leer la versión de specify-cli instalada." >&2; return 1; }
  [ "$have" = "$want" ] || { echo "specify $have no coincide con tools.lock ($want): reconstruí la imagen dev." >&2; return 1; }
}

# snapshot <dir>: copia las rutas protegidas que existan a <dir>, conservando la estructura.
snapshot() {
  local dest=$1 p
  for p in "${PROTECTED[@]}"; do
    [ -e "$p" ] && cp -a --parents "$p" "$dest"
  done
  return 0
}

# restore_if_changed <dir>: compara cada ruta protegida con la copia; si alguna cambió, la restaura y devuelve 1.
restore_if_changed() {
  local saved=$1 p changed=0
  for p in "${PROTECTED[@]}"; do
    [ -e "$saved/$p" ] || continue
    if ! diff -rq "$saved/$p" "$p" >/dev/null 2>&1; then
      echo "specify modificó $p: se restaura desde la copia." >&2
      # Primero se copia junto al destino y recién después se reemplaza: si la copia falla, el original queda intacto.
      if ! { rm -rf "$p.speckit-restore" && cp -a "$saved/$p" "$p.speckit-restore" && rm -rf "$p" && mv "$p.speckit-restore" "$p"; }; then
        echo "No se pudo restaurar $p: la copia está en $saved" >&2
        keep_saved=1
      fi
      changed=1
    fi
  done
  return "$changed"
}

# adapt_paths: cambia la carpeta por defecto de Spec-kit (specs/) por la del proyecto (documentation/specs/).
# Es idempotente: cada reemplazo exige que el texto viejo no esté ya precedido por documentation/.
# SC2016: `$REPO_ROOT` y las comillas invertidas son texto literal de los archivos que se editan, no se expanden acá.
# shellcheck disable=SC2016
adapt_paths() {
  # Si Spec-kit cambió alguno de estos textos en una versión nueva, se avisa cuál; check-speckit corta después.
  grep -q '^SPECS_DIR="\$REPO_ROOT/\(documentation/\)\?specs"$' .specify/scripts/bash/create-new-feature.sh \
    || echo "AVISO: create-new-feature.sh ya no define SPECS_DIR como se esperaba: revisalo a mano." >&2
  grep -q '^\(documentation/\)\?specs/\[' .specify/templates/plan-template.md \
    || echo "AVISO: plan-template.md ya no lista specs/[###-feature]/: revisalo a mano." >&2
  sed -i 's#^SPECS_DIR="\$REPO_ROOT/specs"$#SPECS_DIR="$REPO_ROOT/documentation/specs"#' .specify/scripts/bash/create-new-feature.sh
  sed -i 's#`specs/#`documentation/specs/#g' .claude/skills/speckit-specify/SKILL.md
  sed -i 's#`/specs/#`documentation/specs/#g' .specify/templates/tasks-template.md
  sed -i 's#^specs/\[#documentation/specs/[#' .specify/templates/plan-template.md
}

main() {
  check_cli_version
  # Global (no `local`): el trap de EXIT corre después de que main terminó.
  saved=$(mktemp -d)
  keep_saved=0
  trap '[ "${keep_saved:-0}" = 1 ] || rm -rf "${saved:-}"' EXIT
  snapshot "$saved"
  # --ignore-agent-tools: el contenedor no tiene Claude Code; las skills se usan desde el equipo del desarrollador.
  specify init --here --force --non-interactive --integration claude --script sh --ignore-agent-tools
  if ! restore_if_changed "$saved"; then
    echo "speckit-init: specify intentó cambiar rutas protegidas (restauradas). Revisá la versión antes de seguir." >&2
    return 1
  fi
  adapt_paths
  bash scripts/dev/check-speckit.sh
  echo "speckit-init: listo. Revisá el diff con 'git status' y 'git diff' antes de commitear."
}

main "$@"
