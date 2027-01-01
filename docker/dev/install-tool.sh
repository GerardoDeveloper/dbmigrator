#!/bin/sh
# Instala un toolchain de tools.lock verificando su SHA-256 (015 FR-014).
# Uso: install-tool.sh <node|npm|rust|cargo-deny|tomli|go|jdk|actionlint|terraform|shellcheck|golangci-lint|gitleaks|
#   osv-scanner|uv|specify|chromium>
# Entorno: TARGETARCH (amd64 o arm64; lo define BuildKit). Efectos: escribe en /usr/local y /opt (chromium: /opt/chromium);
# actionlint, terraform, golangci-lint, gitleaks y osv-scanner se compilan con el Go de `install-tool.sh go` y van a $DBM_TOOLS_OUT.
# Errores: sale distinto de cero si la arquitectura no se soporta o si el hash no coincide.
set -eu
. /usr/local/share/dbm/tools.lock
: "${TARGETARCH:?Falta TARGETARCH: construí la imagen con BuildKit (docker buildx o docker compose build)}"
case "$TARGETARCH" in
  amd64) NODE_A=x64; RUST_A=x86_64; JDK_A=x64; GH_A=amd64; SC_A=x86_64; CR_A=linux64 ;;
  arm64) NODE_A=arm64; RUST_A=aarch64; JDK_A=aarch64; GH_A=arm64; SC_A=aarch64; CR_A=linux-arm64 ;;
  *) echo "Arquitectura no soportada: $TARGETARCH (solo amd64 y arm64)" >&2; exit 1 ;;
esac
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
pkg="$tmp/pkg"

# Descarga $1 (URL) y la verifica contra el hash de la variable `<PREFIJO>_SHA256_<arch>` (PREFIJO = $2).
fetch() { expected=""; eval "expected=\${$2_SHA256_$TARGETARCH}"; fetch-verified.sh "$1" "$expected" "$pkg"; }

# Compila una herramienta Go desde el tar.gz de su tag, verificado por hash. $1 = repositorio, $2 = paquete principal,
# $3 = ldflag de versión. El prefijo en tools.lock sale del nombre de la herramienta (golangci-lint: GOLANGCI_LINT). Los
# módulos se verifican con el go.sum de la herramienta, y los de <PREFIJO>_GO_BUMPS con sum.golang.org. Escribe el binario
# en $DBM_TOOLS_OUT con el nombre del argumento de este script.
build_go() {
  version=""; sha=""; bumps=""
  prefix=$(echo "$tool" | tr a-z- A-Z_)
  eval "version=\$${prefix}_VERSION; sha=\$${prefix}_SRC_SHA256; bumps=\${${prefix}_GO_BUMPS:-}"
  fetch-verified.sh "$1/archive/refs/tags/v${version}.tar.gz" "$sha" "$pkg"
  mkdir "$tmp/src" && tar -xzf "$pkg" -C "$tmp/src" --strip-components=1
  export GOTOOLCHAIN=local CGO_ENABLED=0
  # shellcheck disable=SC2086 # bumps es una lista separada por espacios.
  [ -z "$bumps" ] || go -C "$tmp/src" get $bumps
  go -C "$tmp/src" build -trimpath -buildvcs=false -ldflags "-s -w $3" -o "${DBM_TOOLS_OUT:?Falta DBM_TOOLS_OUT}/$tool" "$2"
}

GH=https://github.com
tool=$1
case "$1" in
  node)
    fetch "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${NODE_A}.tar.xz" NODE
    tar -xJf "$pkg" -C /usr/local --strip-components=1 --exclude='*/CHANGELOG.md' --exclude='*/LICENSE' --exclude='*/README.md' ;;
  npm)
    npm_dir=/usr/local/lib/node_modules/npm
    fetch-verified.sh "https://registry.npmjs.org/npm/-/npm-${NPM_VERSION}.tgz" "$NPM_SHA256" "$pkg"
    rm -rf "$npm_dir" && mkdir "$npm_dir" && tar -xzf "$pkg" -C "$npm_dir" --strip-components=1
    fetch-verified.sh "https://registry.npmjs.org/tar/-/tar-${NPM_TAR_VERSION}.tgz" "$NPM_TAR_SHA256" "$pkg"
    rm -rf "$npm_dir/node_modules/tar" && mkdir "$npm_dir/node_modules/tar"
    tar -xzf "$pkg" -C "$npm_dir/node_modules/tar" --strip-components=1 ;;
  rust)
    fetch "https://static.rust-lang.org/rustup/archive/${RUSTUP_VERSION}/${RUST_A}-unknown-linux-gnu/rustup-init" RUSTUP
    # rustup-init decide qué hacer según el nombre con el que se lo invoca: tiene que llamarse rustup-init.
    mv "$pkg" "$tmp/rustup-init" && chmod +x "$tmp/rustup-init"
    # El manifiesto del canal tiene que ser el fijado: rustup verifica cada componente contra los hashes que lista.
    fetch-verified.sh "https://static.rust-lang.org/dist/channel-rust-${RUST_VERSION}.toml" "$RUST_MANIFEST_SHA256" "$tmp/channel.toml"
    "$tmp/rustup-init" -y --no-modify-path --profile minimal --default-toolchain "$RUST_VERSION" -c clippy -c rustfmt ;;
  cargo-deny)
    fetch "$GH/EmbarkStudios/cargo-deny/releases/download/${CARGO_DENY_VERSION}/cargo-deny-${CARGO_DENY_VERSION}-${RUST_A}-unknown-linux-musl.tar.gz" CARGO_DENY
    tar -xzf "$pkg" -C /usr/local/bin --strip-components=1 "cargo-deny-${CARGO_DENY_VERSION}-${RUST_A}-unknown-linux-musl/cargo-deny" ;;
  tomli)
    # Rueda pura: se descomprime solo el paquete en el site-packages del python3 del sistema (no hay pip en la imagen).
    fetch-verified.sh "https://files.pythonhosted.org/packages/py3/t/tomli/tomli-${TOMLI_VERSION}-py3-none-any.whl" "$TOMLI_SHA256" "$pkg"
    site=$(python3 -c 'import sysconfig; print(sysconfig.get_path("purelib"))')
    mkdir -p "$site" && unzip -q "$pkg" 'tomli/*' -d "$site"
    installed=$(python3 -I -c 'import tomli; print(tomli.__version__)')
    [ "$installed" = "$TOMLI_VERSION" ] || { echo "tomli $installed no coincide con tools.lock ($TOMLI_VERSION)" >&2; exit 1; } ;;
  go)
    fetch "https://proxy.golang.org/golang.org/toolchain/@v/v0.0.1-go${GO_VERSION}.linux-${GH_A}.zip" GO
    unzip -q "$pkg" -d "$tmp/go"
    mv "$tmp/go/golang.org/toolchain@v0.0.1-go${GO_VERSION}.linux-${GH_A}" /usr/local/go ;;
  jdk)
    fetch "$GH/adoptium/temurin25-binaries/releases/download/jdk-${JDK_VERSION}%2B${JDK_BUILD}/OpenJDK25U-jdk_${JDK_A}_linux_hotspot_${JDK_VERSION}_${JDK_BUILD}.tar.gz" JDK
    mkdir -p /opt/jdk && tar -xzf "$pkg" -C /opt/jdk --strip-components=1 ;;
  actionlint)
    build_go "$GH/rhysd/actionlint" ./cmd/actionlint "-X github.com/rhysd/actionlint.version=${ACTIONLINT_VERSION}" ;;
  terraform)
    build_go "$GH/hashicorp/terraform" . "-X github.com/hashicorp/terraform/version.dev=no" ;;
  shellcheck)
    fetch "$GH/koalaman/shellcheck/releases/download/v${SHELLCHECK_VERSION}/shellcheck-v${SHELLCHECK_VERSION}.linux.${SC_A}.tar.xz" SHELLCHECK
    tar -xJf "$pkg" -C /usr/local/bin --strip-components=1 "shellcheck-v${SHELLCHECK_VERSION}/shellcheck" ;;
  golangci-lint)
    # Sin main.date, golangci-lint ignora main.version e informa «(devel)».
    build_go "$GH/golangci/golangci-lint" ./cmd/golangci-lint "-X main.version=${GOLANGCI_LINT_VERSION} -X main.date=source" ;;
  gitleaks)
    build_go "$GH/gitleaks/gitleaks" . "-X github.com/zricethezav/gitleaks/v8/version.Version=${GITLEAKS_VERSION}" ;;
  osv-scanner)
    build_go "$GH/google/osv-scanner" ./cmd/osv-scanner \
      "-X github.com/google/osv-scanner/v2/internal/version.OSVVersion=${OSV_SCANNER_VERSION}" ;;
  uv)
    fetch "$GH/astral-sh/uv/releases/download/${UV_VERSION}/uv-${RUST_A}-unknown-linux-gnu.tar.gz" UV
    tar -xzf "$pkg" -C /usr/local/bin --strip-components=1 "uv-${RUST_A}-unknown-linux-gnu/uv" ;;
  specify)
    # Spec-kit (015 FR-040): Python propio de uv en /opt/python (verificado por uv contra su hash fijado) y un venv aislado
    # en /opt/specify con cada dependencia verificada por hash (specify-cli.lock). Requiere `install-tool.sh uv` antes.
    # El espejo es el de GitHub (oficial de python-build-standalone): releases.astral.sh no está en la lista del proxy.
    export UV_PYTHON_INSTALL_DIR=/opt/python UV_NO_CACHE=1 UV_PYTHON_DOWNLOADS=manual \
      UV_PYTHON_INSTALL_MIRROR=https://github.com/astral-sh/python-build-standalone/releases/download
    uv python install --no-bin "$SPECKIT_PYTHON_VERSION"
    # El pip de ese Python no se usa (instala uv) y trae código viejo de setuptools con vulnerabilidades.
    rm -rf /opt/python/*/bin/pip* /opt/python/*/lib/python*/site-packages/pip /opt/python/*/lib/python*/site-packages/pip-*.dist-info
    uv venv --quiet --managed-python --python "$SPECKIT_PYTHON_VERSION" /opt/specify
    uv pip install --quiet --python /opt/specify/bin/python --require-hashes --no-deps -r /usr/local/share/dbm/specify-cli.lock
    installed=$(/opt/specify/bin/python -c 'import importlib.metadata as m; print(m.version("specify-cli"))')
    [ "$installed" = "$SPECIFY_CLI_VERSION" ] || { echo "specify-cli $installed no coincide con tools.lock ($SPECIFY_CLI_VERSION)" >&2; exit 1; }
    ln -sf /opt/specify/bin/specify /usr/local/bin/specify ;;
  chromium)
    # Chrome for Testing de la versión que espera @playwright/test (015 T022). Se quita chrome_sandbox: el sandbox SUID no
    # puede funcionar con no-new-privileges y un binario de más es superficie de más (ver la etapa e2e del Dockerfile).
    fetch "https://storage.googleapis.com/chrome-for-testing-public/${CHROMIUM_VERSION}/${CR_A}/chrome-${CR_A}.zip" CHROMIUM
    unzip -q "$pkg" -d "$tmp/chromium"
    mv "$tmp/chromium/chrome-${CR_A}" /opt/chromium && rm -f /opt/chromium/chrome_sandbox
    # El binario tiene que ser la versión fijada (no otra que el zip traiga por error).
    /opt/chromium/chrome --version | grep -qF " ${CHROMIUM_VERSION}" \
      || { echo "Chromium instalado no es ${CHROMIUM_VERSION}: $(/opt/chromium/chrome --version)" >&2; exit 1; } ;;
  *) echo "Herramienta desconocida: $1" >&2; exit 2 ;;
esac
