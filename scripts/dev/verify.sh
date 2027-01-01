#!/usr/bin/env bash
# Verificación paraguas (`make verify`, 015 T002/T023). Corre dentro del contenedor `dev`.
# Etapa 0 (sin src/): corre lo que existe y avisa en UNA línea por cada parte que omite porque falta su manifiesto: nada se
# omite en silencio. Apenas existe src/backend/ o src/frontend/, un manifiesto esperado que falta es FALLA, no aviso
# (ver require_manifests).
# Con package.json, instala las dependencias UNA vez con npm ci (scripts/dev/npm-run.sh) y, si instaló, corre `npm run
# verify` y, en la raíz, el control de documentación `check:docs` (scripts/dev/check-docs.sh, 015 T008) como pasos propios:
# si falla uno, el otro igual se informa. `SKIP_DOCS=1` omite check:docs con un AVISO (solo el árbol de un experto;
# en CI es falla, NC-015.9) y el mensaje final dice que la verificación NO es completa.
# Con Cargo.toml, corre scripts/dev/verify-rust.sh en la raíz de cada workspace (y check:docs, su parte --docs).
# Con go.mod, corre go vet, golangci-lint y go test -count=1 en cada módulo; hoy el único es scripts/iamcheck (015 T037),
# así que ese paso es también la prueba con fallas sembradas del análisis de IAM.
# Siempre corre: actionlint, terraform (fmt, init sin backend, validate), el análisis estático de las políticas IAM de
# infra/aws (scripts/iamcheck, 015 T037), shellcheck, el control de lecciones (FR-032),
# el de reescrituras de PROGRESS.md (FR-034, T025) y su prueba,
# las pruebas de npm-run.sh, check-docs.sh y e2e-web.sh, la prueba de la guarda de AWS, las licencias de cargo-deny contra
# ci.yml, los bloqueos de publicación y firma de .claude/settings.json (FR-031) y su prueba, el pin de Chromium (T022) y su
# prueba, el pin de tla-ts y los modelos de tla-ts (`make test-tla`, T034), el control de Spec-kit (FR-040), gitleaks sobre
# la historia y el árbol de trabajo y su prueba (T027), y la prueba de OSV-Scanner (T027). Con package-lock.json o go.mod,
# OSV-Scanner sobre cada uno (T027); sin red para actualizar su base, falla. zizmor corre si la imagen lo trae; si falta, avisa y se omite.
# No incluye `spikes/` (son exploraciones, no producto). No escribe en el repo: terraform trabaja sobre una copia temporal.
# Salida: 0 si todo pasa, 1 si algún control falla (se listan al final); cada control corre aunque falle uno anterior.
set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)" || exit 1

# Terraform sin telemetría ni consulta de versiones (privacidad) y con los proveedores cacheados en el volumen /cache.
export CHECKPOINT_DISABLE=1 TF_IN_AUTOMATION=1
if [ -d /cache ]; then mkdir -p /cache/terraform-plugins && export TF_PLUGIN_CACHE_DIR=/cache/terraform-plugins; fi

# Mismo entorno de npm que npm-run.sh también para `npm run verify` y check:docs: sin hooks ni consultas a la red.
export HUSKY=0 npm_config_update_notifier=false npm_config_audit=false npm_config_fund=false

failed=()
root_npm_failed=""
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# step <nombre> <comando...>: corre el comando, muestra su salida y registra la falla sin cortar la corrida.
# Retorno: el resultado del comando (0 o 1), para encadenar pasos que dependen de otro.
step() {
  local name=$1; shift
  echo "== $name"
  if "$@"; then echo "   ok: $name"; return 0; fi
  echo "   FALLA: $name" >&2; failed+=("$name"); return 1
}

# find_manifests <patrón>...: lista los manifiestos del producto, excluyendo spikes, dependencias y salidas de build. La
# caché de Angular (.angular/, de ng serve y ng build) trae package.json de las dependencias que empaqueta Vite, y
# dist/backend/ (build-sidecars, 001 T021) el package.json que marca los paquetes de core y engine como ESM.
find_manifests() {
  local args=() p
  for p in "$@"; do args+=(-o -name "$p"); done
  find . \( -path ./spikes -o -path ./dist -o -path ./.git -o -path ./.claude/worktrees -o -name node_modules -o -name target -o -name .terraform \
    -o -name .angular \) -prune \
    -o -type f \( -false "${args[@]}" \) -print
}

# in_dir <dir> <comando...>: corre el comando dentro de <dir> en una subshell. Por qué subshell y no `bash -c`: hereda las
# funciones de este script (por ejemplo gradle_check), que un `bash -c` no ve («command not found», código 127).
in_dir() {
  (cd "$1" && shift && "$@")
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
    step "$name en $dir" in_dir "$dir" "$@"
  done <<< "$found"
}

# gradle_check: corre `check` de Gradle en el directorio actual con el wrapper del proyecto si existe (con `sh`, por si el
# checkout perdió el bit de ejecución) y con el Gradle del sistema si no. Errores: 1 con mensaje si no hay ninguno.
gradle_check() {
  if [ -f ./gradlew ]; then sh ./gradlew check
  elif command -v gradle >/dev/null; then gradle check
  else echo "No hay gradlew ni gradle para correr 'check' en $PWD" >&2; return 1; fi
}

# product_started: 0 si ya existe código del producto (src/backend/ o src/frontend/). Desde ahí los avisos de «falta el
# manifiesto» dejan de alcanzar: require_manifests los convierte en falla.
product_started() {
  [ -d src/backend ] || [ -d src/frontend ]
}

# run_gradle_roots: corre `gradle_check` solo en la raíz de cada build de Gradle, no en sus subproyectos. Una raíz es el
# directorio de un build.gradle* sin ningún settings.gradle* en un directorio padre. Por qué: los módulos de
# `src/backend/drivers/jvm/lib/<módulo>/` traen su build.gradle.kts pero no su wrapper; correr `check` ahí fallaría en
# falso («No hay gradlew ni gradle»), y el `check` de la raíz ya los incluye. Sin builds, avisa como run_in_dirs.
# Retorno: 0 siempre; cada raíz se registra con `step`, que acumula la falla.
run_gradle_roots() {
  local found file dir up any=0
  found=$(find_manifests 'build.gradle*')
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    dir=$(dirname "$file"); up=$(dirname "$dir")
    while [ "$up" != "." ] && [ "$up" != "/" ]; do
      if compgen -G "$up/settings.gradle*" >/dev/null; then continue 2; fi
      up=$(dirname "$up")
    done
    if compgen -G "./settings.gradle*" >/dev/null && [ "$dir" != "." ]; then continue; fi
    any=1
    step "Java (Gradle check) en $dir" in_dir "$dir" gradle_check
  done <<< "$found"
  [ "$any" -eq 1 ] || echo "AVISO: omitido Java (Gradle check): no hay build.gradle* (todavía no existe esa parte del producto)"
}

# find_rust_roots: imprime, una por línea, la carpeta de cada Cargo.toml del producto que no tiene otro Cargo.toml en una carpeta
# padre: la raíz del workspace (src/backend/shell/). Por qué no cada Cargo.toml: los crates de crates/ y app-crates/ son
# miembros del workspace, y cargo los revisa todos desde la raíz con --workspace; correrlo en cada uno repetiría el trabajo.
# Complejidad: O(c·p); c = Cargo.toml del producto, p = profundidad de su ruta.
find_rust_roots() {
  local file dir up
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    dir=$(dirname "$file"); up=$(dirname "$dir")
    while [ "$up" != "." ] && [ "$up" != "/" ]; do
      [ ! -f "$up/Cargo.toml" ] || continue 2
      up=$(dirname "$up")
    done
    [ "$dir" = . ] || [ ! -f ./Cargo.toml ] || continue
    echo "$dir"
  done < <(find_manifests Cargo.toml | sort)
}

# require_manifests: con el producto empezado, exige package.json en la raíz y el manifiesto de cada pila cuyo directorio
# existe (go.mod en src/backend/drivers/go, Cargo.toml en src/backend/shell, build.gradle* en src/backend/drivers/jvm).
# Retorno: 0 si no falta ninguno o si todavía no hay src/; 1 listando los que faltan.
require_manifests() {
  local missing=()
  product_started || return 0
  [ -f package.json ] || missing+=("package.json (raíz)")
  if [ -d src/backend/drivers/go ] && [ ! -f src/backend/drivers/go/go.mod ]; then missing+=(src/backend/drivers/go/go.mod); fi
  if [ -d src/backend/shell ] && [ ! -f src/backend/shell/Cargo.toml ]; then missing+=(src/backend/shell/Cargo.toml); fi
  if [ -d src/backend/drivers/jvm ] && ! compgen -G 'src/backend/drivers/jvm/build.gradle*' >/dev/null; then
    missing+=("src/backend/drivers/jvm/build.gradle(.kts)")
  fi
  [ "${#missing[@]}" -eq 0 ] && return 0
  printf 'Falta el manifiesto: %s\n' "${missing[@]}" >&2
  return 1
}

# optional_tool <nombre> <comando...>: corre el control con `step` si el binario <nombre> está instalado; si no, avisa en
# una línea (no se omite en silencio). Por qué opcional: la imagen dev todavía no trae zizmor (lo corre CI).
optional_tool() {
  local tool=$1; shift
  if command -v "$tool" >/dev/null; then step "$tool" "$@"; else echo "AVISO: omitido $tool: no está instalado en esta imagen"; fi
}

# osv_parts: corre OSV-Scanner (scripts/dev/osv-scan.sh) UNA vez con todos los package-lock.json y go.mod del árbol (hoy,
# el go.mod de scripts/iamcheck, 015 T037), para cargar la base de vulnerabilidades una sola vez; sin ninguno, avisa.
# Sin argumentos. Retorno: el de `step` (0 si pasa o si no hay locks; 1 si OSV-Scanner encuentra vulnerabilidades sin
# excepción, no hay red para actualizar la base o falla el análisis). Efectos: lee los locks del árbol, baja o usa la base en /cache/osv-scanner y escribe en stdout y stderr.
# Por qué una sola corrida: cada invocación de osv-scan.sh comprueba y carga la base; una sola la carga una vez.
# Complejidad: O(p); p = package-lock.json y go.mod del árbol.
osv_parts() {
  local locks=()
  mapfile -t locks < <(find_manifests package-lock.json go.mod | sort)
  if [ "${#locks[@]}" -eq 0 ]; then
    echo "AVISO: omitido OSV-Scanner: no hay package-lock.json ni go.mod (todavía no existe esa parte del producto)"
    return 0
  fi
  step "vulnerabilidades conocidas en ${locks[*]} (OSV-Scanner, 015 T027)" bash scripts/dev/osv-scan.sh "${locks[@]}"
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

# ts_parts: por cada package.json, `npm ci` una sola vez (npm-run.sh: lock exacto, `--ignore-scripts`, sin hooks) y, solo
# si instaló, `npm run verify` en un paso aparte. Efecto: deja root_npm_failed=1 si falló la instalación de la raíz, para
# que check:docs no corra con dependencias viejas. Sin package.json, avisa. Complejidad: O(p); p = package.json del producto.
ts_parts() {
  local found file dir
  found=$(find_manifests package.json)
  if [ -z "$found" ]; then
    echo "AVISO: omitido TypeScript/Angular (npm ci y npm run verify): no hay package.json (todavía no existe esa parte del producto)"
    return 0
  fi
  while IFS= read -r file; do
    dir=$(dirname "$file")
    if step "npm ci en $dir" in_dir "$dir" bash "$PWD/scripts/dev/npm-run.sh"; then
      step "TypeScript/Angular (npm run verify) en $dir" in_dir "$dir" npm run verify
    else
      echo "AVISO: no corre npm run verify en $dir: falló npm ci (no se verifica con dependencias viejas)"
      [ "$dir" != . ] || root_npm_failed=1
    fi
  done <<< "$found"
}

# Partes del producto: cada una corre solo si existe su manifiesto y, si no, avisa (o falla, con src/ ya creado).
if product_started; then step "manifiestos esperados del producto" require_manifests; fi
ts_parts
# El shell Tauri embebe la UI al compilar (generate_context! lee frontendDist de tauri.conf.json, dist/frontend/browser):
# sin ella, clippy y cargo test del shell no compilan. Se compila UNA vez acá, antes de check:docs y verify-rust.sh, que
# compilan el shell; los pasos de Rust en paralelo (fmt y deny) no la necesitan y no la esperan más que esto.
if [ -f src/backend/shell/Cargo.toml ]; then
  if [ -z "$root_npm_failed" ] && [ -f package.json ]; then
    step "UI de Angular para el shell (ng build, 012 T001)" npx --no-install ng build
  else
    echo "AVISO: no se compila la UI para el shell: falló npm ci o no hay package.json (los pasos de Rust del shell fallan)"
  fi
fi
mapfile -t rust_roots < <(find_rust_roots)
rust_args=()
for dir in "${rust_roots[@]}"; do rust_args+=(--rust-root "$dir"); done
docs_ok=0
step "documentación (check:docs, 015 T008)" bash scripts/dev/check-docs.sh ${root_npm_failed:+--npm-failed} "${rust_args[@]}" \
  && docs_ok=1
# -count=1: sin la caché de go test, así las fallas sembradas de scripts/iamcheck (que leen infra/aws) corren siempre. Es
# la única corrida de esas pruebas: find_manifests no poda scripts/, así que el go.mod de scripts/iamcheck entra acá.
run_in_dirs "Go (vet, golangci-lint, test)" go.mod bash -c 'go vet ./... && golangci-lint run ./... && go test -count=1 ./...'
for dir in "${rust_roots[@]}"; do
  step "Rust (fmt, deny, clippy, test y controles de crates, 015 T033d/T036d) en $dir" bash scripts/dev/verify-rust.sh "$dir"
done
[ "${#rust_roots[@]}" -gt 0 ] || echo "AVISO: omitido Rust (fmt, deny, clippy, test): no hay Cargo.toml (todavía no existe esa parte del producto)"
run_gradle_roots

if [ -d .github/workflows ]; then step "actionlint" actionlint; else echo "AVISO: omitido actionlint: no hay .github/workflows"; fi
if [ -d infra/aws ]; then step "terraform (fmt, init, validate) en infra/aws" terraform_validate; else echo "AVISO: omitido terraform: no hay infra/aws"; fi
# Políticas IAM (015 T037, FR-028): AWS Emulator no evalúa IAM, así que se leen los .tf con el parser de HCL, sin plan ni
# credenciales. Su prueba con fallas sembradas corre en el paso de Go de arriba (scripts/iamcheck tiene su go.mod).
if [ -d infra/aws ]; then
  step "políticas IAM de infra/aws (scripts/iamcheck, 015 T037)" in_dir scripts/iamcheck go run . "$PWD/infra/aws"
else
  echo "AVISO: omitido el análisis de IAM: no hay infra/aws"
fi
step "shellcheck (scripts/ y docker/)" shell_lint
# gitleaks con la configuración del repo (.gitleaks.toml), sobre la historia como en ci.yml (secrets-scan) y sobre el árbol
# de trabajo (015 T027). Obligatorio: la imagen dev lo trae; sin el binario, falla.
step "secretos con gitleaks: historia y árbol de trabajo (015 T027)" bash scripts/dev/secrets-scan.sh .
step "prueba de la búsqueda de secretos (secreto falso sembrado)" bash scripts/dev/test-secrets-scan.sh
step "prueba adversarial de la búsqueda de secretos (excepciones, atributos, GIT_*)" \
  bash scripts/dev/test-secrets-scan-adversarial.sh
# Vulnerabilidades conocidas de las dependencias (015 T027, FR-018). TypeScript: OSV-Scanner sobre cada package-lock.json.
# Go (govulncheck), Rust (cargo audit; hoy los avisos ya los revisa cargo-deny en verify-rust.sh) y Java (OWASP
# Dependency-Check) se suman con el primer go.mod, Cargo.toml y build.gradle* del producto.
osv_parts
step "prueba de OSV-Scanner (dependencia vulnerable sembrada, base de ejemplo)" bash scripts/dev/test-osv-scan.sh
step "prueba adversarial de OSV-Scanner (excepciones, bases y locks dañados)" bash scripts/dev/test-osv-scan-adversarial.sh
optional_tool zizmor zizmor --min-severity medium .github/workflows
step "licencias de cargo-deny iguales a allow-licenses de ci.yml (011 T032)" \
  python3 scripts/dev/check-rust.py licenses .github/workflows/ci.yml scripts/rust/deny.toml
step "prueba de la guarda de AWS (scripts/ci/aws-guard.sh)" bash scripts/ci/test-aws-guard.sh
step "lecciones aprendidas (CLAUDE.md)" python3 scripts/dev/check-lessons.py CLAUDE.md
step "prueba del control de lecciones" bash scripts/dev/test-check-lessons.sh
step "campo «Reescritura» y una sola por tarea (documentation/PROGRESS.md, 015 FR-034)" \
  python3 -I scripts/dev/check-progress.py documentation/PROGRESS.md
step "prueba del control de reescrituras" bash scripts/dev/test-check-progress.sh
step "prueba adversarial del control de reescrituras" bash scripts/dev/test-check-progress-adversarial.sh
step "prueba de la instalación npm reproducible (scripts/dev/npm-run.sh)" bash scripts/dev/test-npm-run.sh
step "prueba del control de documentación (scripts/dev/check-docs.sh)" bash scripts/dev/test-check-docs.sh
step "bloqueos de publicación y firma (.claude/settings.json, 015 FR-031)" \
  python3 scripts/dev/check-claude-deny.py .claude/settings.json scripts/dev/claude-deny.required
step "prueba del control de bloqueos de publicación y firma" bash scripts/dev/test-check-claude-deny.sh
# El pin de Chromium se compara con el @playwright/test instalado por npm ci; sin él (falló npm ci o no hay package.json), aviso.
if [ -z "$root_npm_failed" ] && [ -f node_modules/playwright-core/browsers.json ]; then
  step "Chromium de tools.lock igual al de @playwright/test (015 T022)" \
    python3 scripts/dev/check-chromium-pin.py docker/dev/tools.lock node_modules/playwright-core/browsers.json
else
  echo "AVISO: omitido el control del pin de Chromium: no hay node_modules/playwright-core (falló npm ci o no hay package.json)"
fi
step "prueba del control del pin de Chromium" bash scripts/dev/test-check-chromium-pin.sh
if [ -f package.json ]; then
  step "tla-ts de tools.lock igual al de package.json y package-lock.json (015 T034)" \
    python3 scripts/dev/check-tla-pin.py docker/dev/tools.lock package.json package-lock.json
else
  echo "AVISO: omitido el control del pin de tla-ts: no hay package.json"
fi
# Modelos de tla-ts (make test-tla, FR-043): con el tla-ts que instaló npm ci; sin él, aviso (y la falla ya es de npm ci).
if [ -z "$root_npm_failed" ] && [ -f node_modules/tla-ts/dist/cli.js ]; then
  step "modelos de tla-ts y sus fixtures (make test-tla, 015 T034)" bash scripts/dev/test-tla.sh
else
  echo "AVISO: omitido make test-tla: no hay node_modules/tla-ts (falló npm ci o no hay package.json)"
fi
step "prueba del arranque y parada del servidor web de las pruebas (scripts/dev/e2e-web.sh)" bash scripts/dev/test-e2e-web.sh
step "Spec-kit versionado y adaptado a documentation/specs/ (015 FR-040)" bash scripts/dev/check-speckit.sh
step "archivos congelados intactos (documentation/frozen-files.sha256)" bash scripts/dev/check-frozen.sh

echo
# Con SKIP_DOCS=1 aceptado (fuera de CI), el resumen lo repite: un verde sin check:docs no habilita la fusión (NC-015.9).
# Si el control lo rechazó (CI), no se omitió nada: ya figura como falla.
partial=""
if [ "${SKIP_DOCS:-}" = 1 ] && [ "$docs_ok" = 1 ]; then
  partial="AVISO: verificación NO completa: SKIP_DOCS=1 omitió check:docs (solo para el árbol de un experto)"
fi
if [ "${#failed[@]}" -gt 0 ]; then
  echo "verify: FALLARON ${#failed[@]} control(es):" >&2; printf '  - %s\n' "${failed[@]}" >&2
  [ -z "$partial" ] || echo "$partial" >&2
  exit 1
fi
echo "verify: todos los controles que corresponden a esta etapa pasaron (ver los AVISO de lo omitido)"
[ -z "$partial" ] || echo "$partial"
