#!/bin/sh
# Instala un toolchain de tools.lock verificando su SHA-256 (015 FR-014).
# Uso: install-tool.sh <node|rust|go|jdk|actionlint|terraform|shellcheck|golangci-lint|gitleaks|uv|specify>
# Entorno: TARGETARCH (amd64 o arm64; lo define BuildKit). Efectos: escribe en /usr/local y /opt.
# Errores: sale distinto de cero si la arquitectura no se soporta o si el hash no coincide.
set -eu
. /usr/local/share/dbm/tools.lock
: "${TARGETARCH:?Falta TARGETARCH: construí la imagen con BuildKit (docker buildx o docker compose build)}"
case "$TARGETARCH" in
  amd64) NODE_A=x64; RUST_A=x86_64; JDK_A=x64; GH_A=amd64; SC_A=x86_64; GL_A=x64 ;;
  arm64) NODE_A=arm64; RUST_A=aarch64; JDK_A=aarch64; GH_A=arm64; SC_A=aarch64; GL_A=arm64 ;;
  *) echo "Arquitectura no soportada: $TARGETARCH (solo amd64 y arm64)" >&2; exit 1 ;;
esac
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
pkg="$tmp/pkg"

# Descarga $1 (URL) y la verifica contra el hash de la variable `<PREFIJO>_SHA256_<arch>` (PREFIJO = $2).
fetch() { expected=""; eval "expected=\${$2_SHA256_$TARGETARCH}"; fetch-verified.sh "$1" "$expected" "$pkg"; }

GH=https://github.com
case "$1" in
  node)
    fetch "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${NODE_A}.tar.xz" NODE
    tar -xJf "$pkg" -C /usr/local --strip-components=1 --exclude='*/CHANGELOG.md' --exclude='*/LICENSE' --exclude='*/README.md' ;;
  rust)
    fetch "https://static.rust-lang.org/rustup/archive/${RUSTUP_VERSION}/${RUST_A}-unknown-linux-gnu/rustup-init" RUSTUP
    # rustup-init decide qué hacer según el nombre con el que se lo invoca: tiene que llamarse rustup-init.
    mv "$pkg" "$tmp/rustup-init" && chmod +x "$tmp/rustup-init"
    # El manifiesto del canal tiene que ser el fijado: rustup verifica cada componente contra los hashes que lista.
    fetch-verified.sh "https://static.rust-lang.org/dist/channel-rust-${RUST_VERSION}.toml" "$RUST_MANIFEST_SHA256" "$tmp/channel.toml"
    "$tmp/rustup-init" -y --no-modify-path --profile minimal --default-toolchain "$RUST_VERSION" -c clippy -c rustfmt ;;
  go)
    fetch "https://proxy.golang.org/golang.org/toolchain/@v/v0.0.1-go${GO_VERSION}.linux-${GH_A}.zip" GO
    unzip -q "$pkg" -d "$tmp/go"
    mv "$tmp/go/golang.org/toolchain@v0.0.1-go${GO_VERSION}.linux-${GH_A}" /usr/local/go ;;
  jdk)
    fetch "$GH/adoptium/temurin25-binaries/releases/download/jdk-${JDK_VERSION}%2B${JDK_BUILD}/OpenJDK25U-jdk_${JDK_A}_linux_hotspot_${JDK_VERSION}_${JDK_BUILD}.tar.gz" JDK
    mkdir -p /opt/jdk && tar -xzf "$pkg" -C /opt/jdk --strip-components=1 ;;
  actionlint)
    fetch "$GH/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/actionlint_${ACTIONLINT_VERSION}_linux_${GH_A}.tar.gz" ACTIONLINT
    tar -xzf "$pkg" -C /usr/local/bin actionlint ;;
  terraform)
    fetch "https://releases.hashicorp.com/terraform/${TERRAFORM_VERSION}/terraform_${TERRAFORM_VERSION}_linux_${GH_A}.zip" TERRAFORM
    unzip -q "$pkg" terraform -d /usr/local/bin ;;
  shellcheck)
    fetch "$GH/koalaman/shellcheck/releases/download/v${SHELLCHECK_VERSION}/shellcheck-v${SHELLCHECK_VERSION}.linux.${SC_A}.tar.xz" SHELLCHECK
    tar -xJf "$pkg" -C /usr/local/bin --strip-components=1 "shellcheck-v${SHELLCHECK_VERSION}/shellcheck" ;;
  golangci-lint)
    fetch "$GH/golangci/golangci-lint/releases/download/v${GOLANGCI_LINT_VERSION}/golangci-lint-${GOLANGCI_LINT_VERSION}-linux-${GH_A}.tar.gz" GOLANGCI_LINT
    tar -xzf "$pkg" -C /usr/local/bin --strip-components=1 "golangci-lint-${GOLANGCI_LINT_VERSION}-linux-${GH_A}/golangci-lint" ;;
  gitleaks)
    fetch "$GH/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_${GL_A}.tar.gz" GITLEAKS
    tar -xzf "$pkg" -C /usr/local/bin gitleaks ;;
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
    uv venv --quiet --managed-python --python "$SPECKIT_PYTHON_VERSION" /opt/specify
    uv pip install --quiet --python /opt/specify/bin/python --require-hashes --no-deps -r /usr/local/share/dbm/specify-cli.lock
    installed=$(/opt/specify/bin/python -c 'import importlib.metadata as m; print(m.version("specify-cli"))')
    [ "$installed" = "$SPECIFY_CLI_VERSION" ] || { echo "specify-cli $installed no coincide con tools.lock ($SPECIFY_CLI_VERSION)" >&2; exit 1; }
    ln -sf /opt/specify/bin/specify /usr/local/bin/specify ;;
  *) echo "Herramienta desconocida: $1" >&2; exit 2 ;;
esac
