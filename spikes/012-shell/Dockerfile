# Imagen única de los spikes S1/S2/S4 de la feature 012 (Ubuntu 24.04; x64 y ARM64 según el host donde se construya).
# Build: ver README.md (usa --network host y el secreto extra_ca solo en este entorno).
# BASE=ubuntu:22.04 produce la imagen de compilación con el glibc más viejo soportado (binarios portables a 22.04/24.04).
ARG BASE=ubuntu:24.04
FROM ${BASE}
ARG RUST_VERSION=1.97.0
ARG NODE_VERSION=24.21.0
ENV DEBIAN_FRONTEND=noninteractive
COPY docker/with-ca.sh /usr/local/bin/with-ca.sh

# Paquetes base. Con el secreto del proxy se usa apt por https (el proxy solo admite https).
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then \
      for f in /etc/apt/sources.list /etc/apt/sources.list.d/ubuntu.sources; do [ -f $f ] && sed -i 's#http://archive.ubuntu.com#https://archive.ubuntu.com#; s#http://security.ubuntu.com#https://security.ubuntu.com#' $f; done; \
      cp /run/secrets/extra_ca /tmp/apt-ca.crt && chmod 644 /tmp/apt-ca.crt; \
      printf 'Acquire::https::CaInfo "/tmp/apt-ca.crt";\n' > /etc/apt/apt.conf.d/99ca; \
    fi; \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates curl xz-utils && \
    rm -f /etc/apt/apt.conf.d/99ca /tmp/apt-ca.crt && \
    with-ca.sh sh -c 'apt-get install -y --no-install-recommends \
      build-essential pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev \
      libayatana-appindicator3-dev libssl-dev libxdo-dev xvfb webkit2gtk-driver \
      rpm file patchelf dbus dbus-x11 xdg-utils squashfs-tools git python3 unzip \
      fonts-dejavu-core strace && \
      (apt-get install -y --no-install-recommends libfuse2t64 || apt-get install -y --no-install-recommends libfuse2)' && \
    rm -rf /var/lib/apt/lists/*

# Node oficial de nodejs.org con verificación de la suma SHA-256 publicada.
RUN --mount=type=secret,id=extra_ca,required=false \
    with-ca.sh sh -c '\
      cd /tmp && case "$(uname -m)" in x86_64) NA=x64;; aarch64) NA=arm64;; *) echo arquitectura no soportada; exit 1;; esac && \
      F=node-v${NODE_VERSION}-linux-$NA.tar.xz && \
      curl -fsSLO https://nodejs.org/dist/v${NODE_VERSION}/$F && \
      curl -fsSLO https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt && \
      grep " $F\$" SHASUMS256.txt | sha256sum -c - && \
      tar -xJf $F -C /usr/local --strip-components=1 && rm -f $F SHASUMS256.txt' && node --version

# Rust fijado con rustup-init de static.rust-lang.org.
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
RUN --mount=type=secret,id=extra_ca,required=false \
    with-ca.sh sh -c '\
      curl -fsSL https://static.rust-lang.org/rustup/dist/$(uname -m)-unknown-linux-gnu/rustup-init -o /tmp/rustup-init && \
      chmod +x /tmp/rustup-init && /tmp/rustup-init -y --profile minimal --default-toolchain ${RUST_VERSION} && rm /tmp/rustup-init' \
    && rustc --version

ENV CARGO_TARGET_DIR=/cache/target CARGO_HOME=/cache/cargo APPIMAGE_EXTRACT_AND_RUN=1
WORKDIR /work
