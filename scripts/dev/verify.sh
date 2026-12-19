#!/usr/bin/env bash
# Verificación paraguas (`make verify`, 015 T002/T023). Corre dentro del contenedor `dev`.
# Etapa 0: corre lo que existe y avisa en UNA línea por cada parte que omite porque falta su manifiesto: nada se omite en silencio.
# Siempre corre: actionlint, terraform (fmt, init sin backend, validate), shellcheck, el control de lecciones (FR-032) y
# el de Spec-kit (FR-040).
# No incluye `spikes/` (son exploraciones, no producto). No escribe en el repo: terraform trabaja sobre una copia temporal.
# Salida: 0 si todo pasa, 1 si algún control falla (se listan al final); cada control corre aunque falle uno anterior.
set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)" || exit 1

# Terraform sin telemetría ni consulta de versiones (privacidad) y con los proveedores cacheados en el volumen /cache.
export CHECKPOINT_DISABLE=1 TF_IN_AUTOMATION=1
if [ -d /cache ]; then mkdir -p /cache/terraform-plugins && export TF_PLUGIN_CACHE_DIR=/cache/terraform-plugins; fi

failed=()
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# step <nombre> <comando...>: corre el comando, muestra su salida y registra la falla sin cortar la corrida.
step() {
  local name=$1; shift
  echo "== $name"
  if "$@"; then echo "   ok: $name"; else echo "   FALLA: $name" >&2; failed+=("$name"); fi
}

# find_manifests <patrón>...: lista los manifiestos del producto, excluyendo spikes, dependencias y salidas de build.
find_manifests() {
  local args=() p
  for p in "$@"; do args+=(-o -name "$p"); done
  find . \( -path ./spikes -o -path ./.git -o -name node_modules -o -name target -o -name .terraform \) -prune \
    -o -type f \( -false "${args[@]}" \) -print
}

# run_in_dirs <nombre> <manifiesto> <comando...>: corre el comando en el directorio de cada manifiesto; avisa si no hay ninguno.
run_in_dirs() {
  local name=$1 manifest=$2; shift 2
  local found dir
  found=$(find_manifests "$manifest")
  if [ -z "$found" ]; then
    echo "AVISO: omitido $name: no hay $manifest (todavía no existe esa parte del producto)"
    return 0
  fi
  while IFS= read -r file; do
    dir=$(dirname "$file")
    step "$name en $dir" bash -c 'cd "$1" && shift && "$@"' _ "$dir" "$@"
  done <<< "$found"
}

# gradle_check: usa el wrapper si existe y Gradle del sistema si no; falla con mensaje si no hay ninguno.
gradle_check() {
  if [ -x ./gradlew ]; then ./gradlew check; elif command -v gradle >/dev/null; then gradle check
  else echo "No hay gradlew ni gradle para correr 'check'" >&2; return 1; fi
}

# terraform_validate: valida infra/aws sobre una copia temporal para no crear .terraform ni el lock en el repo.
terraform_validate() {
  local copy="$tmp/aws"
  cp -R infra/aws "$copy" && rm -rf "$copy/.terraform"
  terraform -chdir=infra/aws fmt -check -recursive -diff \
    && terraform -chdir="$copy" init -backend=false -input=false \
    && terraform -chdir="$copy" validate
}

# shell_lint: shellcheck sobre los scripts del producto (scripts/ y docker/); sin archivos, avisa.
shell_lint() {
  local files
  files=$(find scripts docker -type f \( -name '*.sh' -o -name '*.bash' \) 2>/dev/null | sort)
  [ -n "$files" ] || { echo "AVISO: omitido shellcheck: no hay scripts"; return 0; }
  # shellcheck disable=SC2086
  shellcheck --external-sources --source-path=SCRIPTDIR $files
}

# Partes del producto: cada una corre solo si existe su manifiesto y, si no, avisa.
run_in_dirs "TypeScript/Angular (npm run verify)" package.json npm run verify
run_in_dirs "Go (vet, golangci-lint, test)" go.mod bash -c 'go vet ./... && golangci-lint run ./... && go test ./...'
run_in_dirs "Rust (clippy, test)" Cargo.toml bash -c 'cargo clippy --all-targets -- -D warnings && cargo test'
run_in_dirs "Java (Gradle check)" 'build.gradle*' gradle_check

if [ -d .github/workflows ]; then step "actionlint" actionlint; else echo "AVISO: omitido actionlint: no hay .github/workflows"; fi
if [ -d infra/aws ]; then step "terraform (fmt, init, validate) en infra/aws" terraform_validate; else echo "AVISO: omitido terraform: no hay infra/aws"; fi
step "shellcheck (scripts/ y docker/)" shell_lint
step "lecciones aprendidas (CLAUDE.md)" python3 scripts/dev/check-lessons.py CLAUDE.md
step "prueba del control de lecciones" bash scripts/dev/test-check-lessons.sh
step "Spec-kit versionado y adaptado a documentation/specs/ (015 FR-040)" bash scripts/dev/check-speckit.sh

echo
if [ "${#failed[@]}" -gt 0 ]; then
  echo "verify: FALLARON ${#failed[@]} control(es):" >&2; printf '  - %s\n' "${failed[@]}" >&2; exit 1
fi
echo "verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)"
