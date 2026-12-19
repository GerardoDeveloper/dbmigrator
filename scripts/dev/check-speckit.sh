#!/usr/bin/env bash
# Control de la instalación versionada de GitHub Spec-kit (015 FR-040). Lo corren `make verify` y `make speckit-init`.
# No necesita el CLI `specify`: revisa los archivos que quedaron en el repo, que son los que usa Claude Code.
# Comprueba que:
#   1. .specify/init-options.json declare la versión de specify-cli fijada en docker/dev/tools.lock, la integración
#      claude y los scripts de bash (sin eso, los comandos versionados no son los que instala la imagen dev);
#   2. estén las nueve skills del ciclo SDD en .claude/skills/speckit-*/SKILL.md y los scripts y plantillas de .specify/;
#   3. ningún script, skill ni plantilla de Spec-kit apunte a la carpeta specs/ en lugar de documentation/specs/.
# Salida: 0 si todo está bien; 1 con un mensaje por cada problema.
set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)" || exit 1

SKILLS=(analyze checklist clarify constitution converge implement plan specify tasks)
FILES=(.specify/scripts/bash/common.sh .specify/scripts/bash/create-new-feature.sh .specify/scripts/bash/setup-plan.sh
  .specify/scripts/bash/check-prerequisites.sh .specify/templates/spec-template.md .specify/templates/plan-template.md
  .specify/templates/tasks-template.md .specify/memory/constitution.md)
problems=0

# fail <mensaje>: informa un problema y lo cuenta, sin cortar el resto de los controles.
fail() { echo "check-speckit: $1" >&2; problems=$((problems + 1)); }

# check_options: compara init-options.json con la versión fijada y la configuración esperada (claude + sh).
check_options() {
  local opts=.specify/init-options.json want
  want=$(sed -n 's/^SPECIFY_CLI_VERSION=//p' docker/dev/tools.lock)
  [ -f "$opts" ] || { fail "falta $opts: corré 'make speckit-init'"; return; }
  [ "$(jq -r .speckit_version "$opts")" = "$want" ] || fail "$opts es de la versión $(jq -r .speckit_version "$opts") y tools.lock fija $want: corré 'make speckit-init'"
  [ "$(jq -r .integration "$opts")" = claude ] || fail "$opts no usa la integración claude"
  [ "$(jq -r .script "$opts")" = sh ] || fail "$opts no usa los scripts de bash (sh)"
}

# check_files: verifica que existan las skills del ciclo SDD y los scripts y plantillas que esas skills invocan.
check_files() {
  local s f
  for s in "${SKILLS[@]}"; do
    [ -f ".claude/skills/speckit-$s/SKILL.md" ] || fail "falta .claude/skills/speckit-$s/SKILL.md"
  done
  for f in "${FILES[@]}"; do
    [ -f "$f" ] || fail "falta $f"
  done
}

# check_paths: busca referencias a specs/ que no estén precedidas por documentation/ (ni sean parte de otra palabra).
check_paths() {
  local hits
  local d
  for d in .specify/scripts .specify/templates .specify/workflows .specify/integrations; do
    [ -d "$d" ] || { fail "falta $d: corré 'make speckit-init'"; return; }
  done
  hits=$(grep -rnE '(^|[^A-Za-z0-9_./-])/?specs/|REPO_ROOT/specs"' .claude/skills/speckit-* .specify/scripts .specify/templates \
    .specify/workflows)
  [ -z "$hits" ] || fail "quedan rutas a specs/ en vez de documentation/specs/ (corré 'make speckit-init'):
$hits"
}

check_options
check_files
check_paths
if [ "$problems" -gt 0 ]; then echo "check-speckit: $problems problema(s)" >&2; exit 1; fi
echo "check-speckit: Spec-kit $(jq -r .speckit_version .specify/init-options.json) instalado y adaptado a documentation/specs/"
