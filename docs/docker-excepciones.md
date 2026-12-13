# Excepciones de Docker

> **Para quién**: cualquiera que escriba pruebas, toque `docker/` o `.github/workflows/`, o tenga que decidir dónde se prueba algo que no corre en un contenedor. Supone que sabés qué es un contenedor y qué es una máquina virtual (VM), y que leíste `docs/ci-cd.md`.

## Para qué sirve

Este documento lista lo que **no** corre en Docker, por qué no corre, y dónde o cómo se prueba en su lugar. La regla es una sola: **lo que no está acá corre en Docker**. Si algo no corre en Docker, tiene que tener una fila con su alternativa. Nada se excluye sin esa fila (015 FR-017).

Si una alternativa todavía no existe, la fila lo dice con la palabra «pendiente». No la presentes como hecha.

## 1. Componentes que no corren en Docker

| Componente | Por qué no corre en Docker | Alternativa | Dónde se prueba | Feature/tarea relacionada |
|---|---|---|---|---|
| SQL Server 2008 a 2016 | No hay imágenes oficiales de Microsoft para esas versiones. | VM Windows en Hyper-V, creada por script (NC-005.3). | Workflow `nightly` en runners propios. Script `scripts/ci/legacy-sqlserver.ps1` (pendiente, Etapa 1). | 005; 011 T001 y T003 |
| Instalador Windows: SSPI, Credential Manager, instalación NSIS y `.msi` | Son APIs y procesos de Windows. El `.msi` solo se genera en Windows y la firma usa una herramienta externa. | VM o runner Windows creado por script. | Runner propio `hyperv`. Script `scripts/windows/build-windows.ps1` (genera NSIS y MSI, y comprueba que `better-sqlite3` carga). Job de pruebas en Windows de `ci.yml` (`scripts/ci/verify-windows.ps1`, pendiente, Etapa 1). | 012 S2; 005; 015 T004 |
| E2E en WebView2 (Windows) | WebView2 es el WebView de Windows. El E2E de Linux usa WebKitGTK, que es otro motor. | VM o runner Windows creado por script. | `scripts/windows/s4-run.ps1` (pendiente de una persona, ADR-0007) y job de Windows de `ci.yml`. | 012 S4; 015 T011 |
| Windows ARM64 (app y sidecar) | Docker corre contenedores Linux y no hay un equipo Windows ARM64 en el entorno de trabajo. | Equipo Windows ARM64 real o runner propio, a cargo de una persona. | Pendiente de una persona (ADR-0005, ADR-0006 y ADR-0014). | 012 S1 y S2; 014 T002 |
| Db2 for z/OS e IBM i | No tienen imagen de contenedor. | Contrato emulado en cada PR, y prueba en el entorno del cliente. | Runner propio del workflow `nightly`, con el jar de licencia que aporta el usuario. | 014 T008; 013 |
| Teradata | Vantage Express se distribuye como VM, no como imagen. | VM creada por script, o entorno propio documentado. | Entorno propio documentado (Etapa 9). Runner propio del `nightly` cuando esté disponible. | 014 T011; 013 T009 a T011 |

Dos notas sobre la tabla:

- `docs/ci-cd.md` describe el workflow `nightly` solo con SQL Server 2008 a 2016. La regla de `ROADMAP.md` suma Db2 for z/OS, IBM i, Teradata y las funciones solo de Windows. Ambas fuentes tienen que quedar iguales.
- Un contrato emulado **no es** una prueba contra el motor real. Si una fila usa solo un contrato, decílo en la columna de alternativa.

## 2. Casos parciales: corren en Docker con salvedades

- **Instalador NSIS con `cargo-xwin` (experimental)**. Tauri lo documenta como posible, con salvedades y poco probado. Usalo solo si no hay VM ni CI de Windows. El `.msi` sale solo en Windows, y la firma se hace fuera del contenedor (015 T004).
- **Oracle 12c y 19c (hay que construir la imagen)**. Se construyen con los scripts oficiales de `oracle/docker-images`. El instalador lo descarga una persona, porque la licencia no permite que lo descargue el repositorio (Oracle 12.1 o superior en TypeScript, Etapa 3).
- **SAP ASE (hay que construir la imagen)**. No hay imagen oficial conocida. Se construye desde el instalador de la edición para desarrolladores, si la licencia lo permite. El jConnect lo aporta el usuario (014 T010; 013).
- **SAP HANA (a verificar)**. Existió HANA Express en contenedor. Hay que confirmar si sigue vigente (013 T009, Etapa 9).
- **Firebird (a verificar)**. La imagen es de la comunidad Firebird. Hay que verificar que sea la vigente (013 T009, Etapa 9).
- **Oracle 11.2 XE (a verificar)**. La imagen es la comunitaria `gvenzl/oracle-xe`. Hay que verificarla. ADR-0015 no buscó una imagen de 11g; queda para 014 T012.
- **Kerberos y NTLM**. Samba AD en contenedor cubre el lado Linux (015 FR-021). El comportamiento real de SSPI está en la fila de VM Windows.
- **SQL Server y TLS viejo**. La imagen 2017 se puede forzar a TLS 1.0 o 1.1, pero el cliente necesita ajustes especiales (ADR-0011). La imagen 2019 **no puede servir TLS 1.0**, ni siquiera a un cliente legacy. Por eso los escenarios de TLS 1.0 con 2008 a 2016 van a la VM y no a Docker.
- **AWS Emulator** (015 FR-026 a FR-028):
  - Las APIs que el emulador no implementa responden `501 Not Implemented`. Otras las reproduce con baja fidelidad. Pruebas independientes confirmaron S3, SQS, DynamoDB, Lambda y STS. CloudFront y RDS **no** están confirmados: 015 T021 los verifica.
  - Si una API no sirve, la prueba se marca como excepción en esta página. Se cubre con la corrida real mensual (NC-013.6) o con la prueba de humo del release. **Nunca** se reemplaza por otro emulador sin un ADR (FR-027).
  - AWS Emulator **no sirve para pruebas de seguridad ni de políticas IAM** (FR-028). Los controles de IAM, como que el rol de publicación no pueda borrar objetos, se verifican con análisis estático de la política (Terraform, `checkov` o equivalente) y en la cuenta real. `docs/ci-cd.md` y `docs/SECURITY.md` lo indican en cada control afectado.

### Pendientes de verificar (corren en Docker, pero no se midieron)

- **Debian 12 y 13, y Fedora**. El script `scripts/distro-matrix.sh` no se corrió. El proxy del entorno bloqueó los repositorios de Debian y los espejos de Fedora (ADR-0005). Pendiente de una persona.
- **Linux ARM64** (app, sidecars y `better-sqlite3`). Los scripts están listos y no se ejecutaron (ADR-0005, ADR-0006 y ADR-0014). Pendiente de una persona con un host ARM64.

## 3. Cómo se agrega una excepción nueva

Un componente entra en esta lista cuando no puede correr en un contenedor del perfil que le corresponde. Antes de agregarlo, probá si corre en Docker. Si no corre, agregá una fila con estos datos:

1. **Componente y versión** exacta, o el rango que cubre la fila.
2. **Por qué no corre en Docker**: la causa concreta (no hay imagen, requiere Windows, requiere licencia o hardware) y la fuente (ADR o investigación).
3. **Alternativa**: VM creada por script, runner propio del `nightly`, entorno del cliente o contrato emulado.
4. **Dónde se prueba**: el script o workflow, y la fecha de la última corrida real. Si no hubo corrida, escribí «pendiente».
5. **Feature o tarea** (`specs/NNN-*/tasks.md`).
6. **Estado**: «probado», «a verificar» o «pendiente de una persona».

Reglas:

- **Un ADR es obligatorio** si la fila reemplaza un emulador (por ejemplo, otro emulador de AWS en lugar de AWS Emulator). Sin ADR, no se agrega la fila (FR-027).
- **No pongas credenciales, datos de licencia ni datos personales** en la fila. Tampoco rutas de equipos de una persona.
- El job de CI de verificación de excepciones se activa cuando existe este archivo (`docs/ci-cd.md`).

Ejemplo de fila mínima, solo para ver el formato:

> Teradata · Vantage Express se distribuye como VM · VM por script · Entorno propio documentado, pendiente · 014 T011 · a verificar
