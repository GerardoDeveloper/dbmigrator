# syntax=docker/dockerfile:1
# AWS Emulator para las pruebas (015 T021, FR-026 a FR-028). AWS no publica imagen: se instala el RPM oficial del canal LTS
# sobre amazonlinux:2023-minimal (digest fijado; tag 2023-minimal) y corre sin privilegios (uid 1000).
# El RPM se fija por URL y SHA-256 (FR-014), una por arquitectura. PENDIENTE (2026-12-13): downloads.aws.com no está permitido
# por el proxy del entorno donde se armó este archivo, así que los pines están vacíos y el build falla con un mensaje claro
# hasta que una persona los complete (ver docker/aws-emulator/README.md). No uses `latest`: no es reproducible.
ARG BASE=public.ecr.aws/amazonlinux/amazonlinux:2023-minimal@sha256:61651abb4788ccd16a5b9425e6f0827798b9750ec9d038b2e8c23181972edcfa
ARG TARGETARCH
# Los valores por defecto son marcadores («pendiente.invalid», hash de ceros): las guardas los rechazan.
ARG AWS_EMULATOR_RPM_URL_X86_64=https://pendiente.invalid/aws-emulator.rpm
ARG AWS_EMULATOR_RPM_SHA256_X86_64=0000000000000000000000000000000000000000000000000000000000000000
ARG AWS_EMULATOR_RPM_URL_AARCH64=https://pendiente.invalid/aws-emulator.rpm
ARG AWS_EMULATOR_RPM_SHA256_AARCH64=0000000000000000000000000000000000000000000000000000000000000000

# Descarga y verificación del RPM en una etapa aparte (alpine fijada por digest; tag 3.22), una por arquitectura. Si falta el
# pin de la arquitectura que se construye, el build se corta con una explicación; si el hash no coincide, también.
ARG FETCH_BASE=alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f

FROM ${FETCH_BASE} AS fetch-amd64
ARG AWS_EMULATOR_RPM_URL_X86_64
ARG AWS_EMULATOR_RPM_SHA256_X86_64
RUN case "$AWS_EMULATOR_RPM_URL_X86_64" in *pendiente.invalid*|"") bad=1;; esac; \
    case "$AWS_EMULATOR_RPM_SHA256_X86_64" in 0000000000000000000000000000000000000000000000000000000000000000|"") bad=1;; esac; \
    if [ -n "${bad:-}" ]; then echo "Falta fijar el RPM de AWS Emulator (x86_64): pasá --build-arg AWS_EMULATOR_RPM_URL_X86_64=<URL versionada del canal LTS> y --build-arg AWS_EMULATOR_RPM_SHA256_X86_64=<sha256> (o completá los ARG de este Dockerfile). No se usa 'latest': FR-014 exige versión y hash." >&2; exit 1; fi; \
    wget -q -O /aws-emulator.rpm "$AWS_EMULATOR_RPM_URL_X86_64" \
    && echo "$AWS_EMULATOR_RPM_SHA256_X86_64  /aws-emulator.rpm" | sha256sum -c -

FROM ${FETCH_BASE} AS fetch-arm64
ARG AWS_EMULATOR_RPM_URL_AARCH64
ARG AWS_EMULATOR_RPM_SHA256_AARCH64
RUN case "$AWS_EMULATOR_RPM_URL_AARCH64" in *pendiente.invalid*|"") bad=1;; esac; \
    case "$AWS_EMULATOR_RPM_SHA256_AARCH64" in 0000000000000000000000000000000000000000000000000000000000000000|"") bad=1;; esac; \
    if [ -n "${bad:-}" ]; then echo "Falta fijar el RPM de AWS Emulator (aarch64): pasá --build-arg AWS_EMULATOR_RPM_URL_AARCH64=<URL versionada del canal LTS> y --build-arg AWS_EMULATOR_RPM_SHA256_AARCH64=<sha256> (o completá los ARG de este Dockerfile). No se usa 'latest': FR-014 exige versión y hash." >&2; exit 1; fi; \
    wget -q -O /aws-emulator.rpm "$AWS_EMULATOR_RPM_URL_AARCH64" \
    && echo "$AWS_EMULATOR_RPM_SHA256_AARCH64  /aws-emulator.rpm" | sha256sum -c -

FROM fetch-${TARGETARCH} AS fetch

FROM ${BASE}
COPY --from=fetch /aws-emulator.rpm /tmp/aws-emulator.rpm
RUN rpm -i /tmp/aws-emulator.rpm && rm /tmp/aws-emulator.rpm \
    && mkdir -p /home/emulator/.aws/emulator && chown -R 1000:1000 /home/emulator
USER 1000
# EMULATOR_BIND_ADDRESS=0.0.0.0 para que Docker reenvíe el puerto; compose lo publica solo en 127.0.0.1.
# EMULATOR_TELEMETRY=off: la telemetría viene encendida por defecto (FR-027).
ENV HOME=/home/emulator EMULATOR_BIND_ADDRESS=0.0.0.0 EMULATOR_TELEMETRY=off
ENTRYPOINT ["aws-emulator"]
CMD ["-p", "9297"]
