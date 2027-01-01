# syntax=docker/dockerfile:1
# Contexto de build: este directorio (docker/dev), para no enviar el repo entero al daemon.
# Contenedor de desarrollo de DBMigrator (015 T001, FR-014): todo lo que `make verify` y los perfiles de Docker necesitan.
# Base: Ubuntu 22.04 fijada por digest. Por qué 22.04: los binarios Linux se compilan en la distro soportada más vieja,
# porque el glibc del compilador manda (ADR-0005). Para subir la base: cambiá el digest (tag ubuntu:22.04).
# Versiones y hashes de los toolchains: docker/dev/tools.lock (amd64 y arm64, según TARGETARCH).
# La CA del proxy entra solo como secreto de build opcional (`--secret id=extra_ca,src=<ca.crt>`) y nunca queda en la imagen;
# sin el secreto (CI) el build funciona igual.
FROM ubuntu:22.04@sha256:f8094bc50f643efc04935a4bc01e4050c7e117cfaefc6653c8215aa876f7762f AS base

# bash con pipefail para todo RUN: así `herramienta -version | sed -n 1p` falla si falla la herramienta. Se usa `sed -n 1p` y
# no `head -1`: head cierra la tubería antes y, con pipefail, un SIGPIPE del escritor rompería el build.
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

ARG TARGETARCH
ENV DEBIAN_FRONTEND=noninteractive
COPY tools.lock specify-cli.lock /usr/local/share/dbm/
COPY with-ca.sh fetch-verified.sh install-tool.sh /usr/local/bin/

# Paquetes del sistema. Con el secreto del proxy, apt usa https (el proxy solo admite https) y la CA se quita al terminar.
# Los paquetes de apt no se fijan por versión: salen del archivo de Ubuntu 22.04 vigente el día del build (excepción a
# FR-014 registrada en documentation/DECISIONS.md, 2026-12-13). Los toolchains sí van por versión y hash (tools.lock).
# Dependencias de Tauri 2 en Linux: WebKitGTK 4.1, GTK 3, librsvg, appindicator, openssl, xdo; xvfb y webkit2gtk-driver para el E2E.
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -s /run/secrets/extra_ca ]; then \
      for f in /etc/apt/sources.list /etc/apt/sources.list.d/ubuntu.sources; do \
        [ -f "$f" ] && sed -i 's#http://archive.ubuntu.com#https://archive.ubuntu.com#; s#http://security.ubuntu.com#https://security.ubuntu.com#' "$f"; \
      done; \
      cp /run/secrets/extra_ca /tmp/apt-ca.crt && chmod 644 /tmp/apt-ca.crt; \
      printf 'Acquire::https::CaInfo "/tmp/apt-ca.crt";\n' > /etc/apt/apt.conf.d/99ca; \
    fi; \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils unzip && \
    rm -f /etc/apt/apt.conf.d/99ca /tmp/apt-ca.crt && \
    with-ca.sh sh -c 'apt-get install -y --no-install-recommends \
      build-essential pkg-config make git python3 file patchelf rpm squashfs-tools \
      libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev libssl-dev libxdo-dev libfuse2 \
      xvfb webkit2gtk-driver dbus dbus-x11 xdg-utils fonts-dejavu-core jq' && \
    rm -rf /var/lib/apt/lists/*

# Toolchains fijados por versión y hash (cada RUN usa el secreto solo mientras corre).
RUN --mount=type=secret,id=extra_ca,required=false with-ca.sh install-tool.sh go && /usr/local/go/bin/go version

# Herramientas en Go compiladas con el Go fijado (el porqué está en tools.lock). Etapa aparte para que el código fuente y las
# cachés no queden en la imagen final. Un cambio en tools.lock vuelve a correr las cinco RUN; con los montajes de caché,
# en la misma máquina, Go recompila solo lo que cambió.
FROM base AS go-tools
ENV DBM_TOOLS_OUT=/out PATH=/usr/local/go/bin:$PATH
RUN mkdir /out
RUN --mount=type=secret,id=extra_ca,required=false --mount=type=cache,target=/root/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    with-ca.sh install-tool.sh terraform
RUN --mount=type=secret,id=extra_ca,required=false --mount=type=cache,target=/root/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    with-ca.sh install-tool.sh golangci-lint
RUN --mount=type=secret,id=extra_ca,required=false --mount=type=cache,target=/root/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    with-ca.sh install-tool.sh gitleaks
RUN --mount=type=secret,id=extra_ca,required=false --mount=type=cache,target=/root/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    with-ca.sh install-tool.sh actionlint
RUN --mount=type=secret,id=extra_ca,required=false --mount=type=cache,target=/root/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    with-ca.sh install-tool.sh osv-scanner

# Entorno completo de desarrollo. La imagen `dev` (última etapa, la que se construye por defecto) es esta misma; la etapa
# `e2e` la extiende con Chromium.
FROM base AS devenv
RUN --mount=type=secret,id=extra_ca,required=false with-ca.sh install-tool.sh node && with-ca.sh install-tool.sh npm && node --version && npm --version
RUN --mount=type=secret,id=extra_ca,required=false with-ca.sh install-tool.sh jdk && /opt/jdk/bin/java -version
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo
RUN --mount=type=secret,id=extra_ca,required=false with-ca.sh install-tool.sh rust && /opt/cargo/bin/rustc --version
RUN --mount=type=secret,id=extra_ca,required=false with-ca.sh install-tool.sh shellcheck
COPY --from=go-tools /out/ /usr/local/bin/
RUN actionlint -version | sed -n 1p && terraform version | sed -n 1p && shellcheck --version | sed -n 2p \
    && golangci-lint --version | sed -n 1p && gitleaks version \
    && osv-scanner --version | sed -n 1p | grep -F "$(. /usr/local/share/dbm/tools.lock && echo "version: $OSV_SCANNER_VERSION")"

# GitHub Spec-kit (015 FR-040): CLI `specify` fijado por versión y hash, para `make speckit-init` y sus actualizaciones.
# Los comandos /speckit-* ya están versionados en el repo (.claude/skills/ y .specify/): para usarlos no hace falta el CLI.
RUN --mount=type=secret,id=extra_ca,required=false sh -c 'with-ca.sh install-tool.sh uv && with-ca.sh install-tool.sh specify' \
    && uv --version && specify version >/dev/null && echo "specify-cli instalado"

# Controles de Rust (011 T032, 015 T033d y T036d): cargo-deny para las dependencias del shell y tomli para que
# scripts/dev/check-rust.py lea los Cargo.toml con un parser de TOML (L-010). Van al final para no invalidar la caché de los
# toolchains de arriba.
RUN --mount=type=secret,id=extra_ca,required=false sh -c 'with-ca.sh install-tool.sh cargo-deny && with-ca.sh install-tool.sh tomli' \
    && cargo-deny --version && python3 -I -c 'import tomli; print("tomli", tomli.__version__)'

# Usuario sin privilegios (uid 1000). El HOME es de escritura general porque compose puede correr con el uid del anfitrión
# (CI usa 1001): dentro del contenedor no hay secretos y el repo se monta aparte.
RUN groupadd --gid 1000 dev && useradd --uid 1000 --gid 1000 --create-home --shell /bin/bash dev \
    && chmod 1777 /home/dev && mkdir -p /cache && chmod 1777 /cache \
    && git config --system --add safe.directory '*' \
    && printf '\n# Las dependencias de las pruebas viven en /cache (volumen), no en el repo.\n' >> /etc/bash.bashrc

ENV DBM_IN_CONTAINER=1 \
    JAVA_HOME=/opt/jdk GOROOT=/usr/local/go GOTOOLCHAIN=local GOPATH=/cache/go GOCACHE=/cache/go-build \
    CARGO_HOME=/cache/cargo CARGO_TARGET_DIR=/cache/target npm_config_cache=/cache/npm \
    APPIMAGE_EXTRACT_AND_RUN=1 \
    PATH=/cache/cargo/bin:/opt/cargo/bin:/usr/local/go/bin:/opt/jdk/bin:/cache/go/bin:$PATH
USER 1000:1000
WORKDIR /work
CMD ["bash"]

# Imagen del perfil test-e2e (015 T022, FR-030): `dev` más Chromium (Chrome for Testing) fijado en tools.lock. Va en una imagen
# aparte, y no en `dev`, porque son ~600 MB y decenas de bibliotecas que `make verify` no usa: así ni engordan cada verify
# ni suman superficie al escaneo de Trivy de la imagen dev. Dependencias de ejecución: las de su deb.deps que Ubuntu 22.04
# no trae ya por WebKitGTK (nss, nspr, alsa, gbm, vulkan, cups, fuentes Liberation); wget no, porque Chromium no lo necesita.
# Sandbox: Chromium corre sin el suyo (--no-sandbox, que Playwright pasa por defecto) porque con cap_drop ALL,
# no-new-privileges y el seccomp por defecto de Docker no puede crear espacios de nombres de usuario ni usar el SUID. La
# excepción vale solo acá: el contenedor es el aislamiento y solo carga la app local (127.0.0.1:4200).
FROM devenv AS e2e
USER root
RUN --mount=type=secret,id=extra_ca,required=false with-ca.sh sh -c 'apt-get update && apt-get install -y --no-install-recommends \
      libnss3 libnspr4 libasound2 libgbm1 libvulkan1 libcups2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 \
      libatk-bridge2.0-0 fonts-liberation' && rm -rf /var/lib/apt/lists/*
RUN --mount=type=secret,id=extra_ca,required=false with-ca.sh install-tool.sh chromium
ENV DBM_CHROMIUM=/opt/chromium/chrome
USER 1000:1000

# Imagen de desarrollo por defecto (la de `make verify`, compose y .devcontainer): sin Chromium.
FROM devenv AS dev
