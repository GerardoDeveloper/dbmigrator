# Spike 014-java (T002 y T003)

Mide el runtime `jlink` del sidecar Java (T002) y prueba dos `ojdbc` en cargadores aislados (T003).
Los resultados y las decisiones están en `documentation/adr/0014-spike-runtime-jlink.md` y
`documentation/adr/0015-spike-ojdbc-cargadores-aislados.md`. Todo lo medido sale de `results/`.

## Requisitos
- Docker (imagen `eclipse-temurin:25-jdk`) o un JDK 25 local con `jlink`, `jdeps` y `jar`.
- `mvn` solo para bajar los jars de Maven Central (`scripts/fetch-jars.sh`; versiones fijas en `poms/`).
- Los jars van a `jars/` (ignorado por git). `scripts/fetch-jars.sh` los verifica contra los SHA-256 fijados en `jars.sha256` (versionado) y falla si no coinciden; lo bajado queda en `jars/SHA256SUMS.txt`.

## Cómo correr (Linux x64, lo medido en esta sesión)
```bash
scripts/fetch-jars.sh                                # baja jars (JCC, Teradata, ojdbc8 19.28, ojdbc11 23.26, UCanAccess, JUnit)
scripts/docker-run.sh scripts/t002-linux.sh linux-x64 11   # T002 -> results/t002-linux-x64.txt
scripts/docker-run.sh scripts/t003-run.sh                  # T003 sin base -> 7 pruebas
# T003 con Oracle real (levanta uno solo, ~2 GB de RAM, y bajalo al terminar):
docker run -d --name dbm-spike-oracle -p 127.0.0.1:1521:1521 -e ORACLE_PASSWORD=<clave-de-prueba> gvenzl/oracle-free:23-slim-faststart
ORACLE_URL=jdbc:oracle:thin:@//127.0.0.1:1521/FREEPDB1 ORACLE_USER=system ORACLE_PASSWORD=<clave-de-prueba> \
  DOCKER_NETWORK=host scripts/docker-run.sh scripts/t003-run.sh --with-db
docker rm -f dbm-spike-oracle
```

## Pendiente para una persona (T002 en otras plataformas)
Cada corrida deja `results/t002-<plataforma>.txt`; devolvé ese archivo y el `uname -a` / `systeminfo` del equipo.
Anotá además el modelo de CPU, la RAM y si había antivirus activo (en Windows pesa en el arranque).

| Plataforma | Dónde | Comando |
|---|---|---|
| Linux ARM64 | equipo o VM ARM64 con JDK 25 (o `docker run --platform linux/arm64`) | `scripts/t002-linux.sh linux-arm64 11` (tras `scripts/fetch-jars.sh`) |
| Windows x64 | Windows 10/11 con JDK 25 y `mvn` | `powershell -ExecutionPolicy Bypass -File scripts\t002-windows.ps1 -Platform windows-x64` |
| Windows ARM64 | Windows 11 ARM64 con JDK 25 ARM64 nativo (no x64 emulado) | igual, con `-Platform windows-arm64` |

Qué medir y devolver en cada una: tamaño del runtime `jlink`, mediana de arranque sin y con caché AOT
(variantes B y C), RSS en reposo, y si la caché AOT se pudo crear (en Windows ARM64 es lo más probable que
falle: anotá el mensaje exacto). `t002-windows.ps1` no se pudo probar acá (no hay Windows): si falla,
devolvé el error tal cual.
