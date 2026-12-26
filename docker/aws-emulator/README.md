# AWS Emulator (imagen para pruebas)

Imagen de `aws-emulator` según FR-026 a FR-028 de la 015: `amazonlinux:2023-minimal` + RPM oficial del canal LTS, sin
privilegios, telemetría apagada. El servicio se llama `aws-emulator` en `docker/compose.yaml`.

## Pendiente de persona: fijar el RPM (x86_64 y aarch64)

El host `downloads.aws.com` no estaba permitido por el proxy del entorno donde se escribió esto, así que no se pudo
bajar el RPM ni calcular su hash. La guía oficial usa `.../packages/aws-emulator/LTS/latest/aws-emulator-<arch>.rpm`,
que no es reproducible. Para cerrarlo, desde una red con acceso:

1. Bajá `aws-emulator-x86_64.rpm` y `aws-emulator-aarch64.rpm` del canal LTS (URL con versión, no `latest`).
2. `sha256sum aws-emulator-*.rpm`.
3. Completá los `ARG AWS_EMULATOR_RPM_URL_*` y `AWS_EMULATOR_RPM_SHA256_*` del `Dockerfile` (o exportá esas variables
   de entorno antes de `docker compose build aws-emulator`).
4. Corré `make test-aws`.

Mientras estén vacíos, el build falla con un mensaje en español; no hay modo de saltearlo.
