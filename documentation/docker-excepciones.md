# Excepciones de Docker

> **Para quién**: cualquiera que escriba pruebas, toque `docker/` o `.github/workflows/`, o tenga que decidir dónde se prueba algo que no corre en un contenedor. Supone que sabés qué es un contenedor y qué es una máquina virtual (VM), y que leíste `documentation/ci-cd.md`.

## Para qué sirve

Este documento lista lo que **no** corre en Docker, por qué no corre, y dónde o cómo se prueba en su lugar. La regla es una sola: **lo que no está acá corre en Docker**. Si algo no corre en Docker, tiene que tener una fila con su alternativa. Nada se excluye sin esa fila (015 FR-017).

Si una alternativa todavía no existe, la fila lo dice con la palabra «pendiente». No la presentes como hecha.

## Componentes que no corren en Docker

| Componente | Por qué no corre en Docker | Alternativa | Dónde se prueba | Feature/tarea relacionada |
|---|---|---|---|---|
| SQL Server 2008 a 2016 | No hay imágenes oficiales de Microsoft para esas versiones. | VM Windows en Hyper-V, creada por script (NC-005.3). | Local: `make test-legacy-sqlserver` crea las VM por script en el Hyper-V del PC (Express para 2008, 2008 R2 y 2012; Developer para 2014 y 2016). El workflow `nightly` en runners propios es un espejo. Script `scripts/ci/legacy-sqlserver.ps1` (pendiente, Etapa 1). | 005; 011 T001 y T003; 015 T028 |
| Instalador Windows: SSPI, Credential Manager, instalación NSIS y `.msi` | Son APIs y procesos de Windows. El `.msi` solo se genera en Windows y la firma usa una herramienta externa. | VM o runner Windows creado por script. | Local: `make build-windows` y `scripts/windows/build-windows.ps1` (genera NSIS y MSI sin firmar, y comprueba que `better-sqlite3` carga). Runner propio `hyperv` y job de Windows de `ci.yml` (`scripts/ci/verify-windows.ps1`, pendiente, Etapa 1) como espejo. | 012 S2; 005; 015 T004 |
| E2E en WebView2 (Windows) | WebView2 es el WebView de Windows. El E2E de Linux usa WebKitGTK, que es otro motor. | VM o runner Windows creado por script. | Local: `scripts/windows/s4-run.ps1` en una VM Windows (pendiente de una persona, ADR-0007). El job de Windows de `ci.yml` es un espejo. | 012 S4; 015 T011 |
| Windows ARM64 (app y sidecar) | Docker corre contenedores Linux y no hay un equipo Windows ARM64 en el entorno de trabajo. | Equipo Windows ARM64 real o runner propio, a cargo de una persona. | Pendiente de una persona (ADR-0005, ADR-0006 y ADR-0014). | 012 S1 y S2; 014 T002 |
| Db2 for z/OS e IBM i | No tienen imagen de contenedor. | Contrato emulado en cada PR, y prueba en el entorno del cliente. | Contrato emulado en local. La versión real corre en el entorno del cliente o en un runner propio con el jar de licencia que aporta el usuario. | 014 T008; 013 |
| Teradata | Vantage Express se distribuye como VM, no como imagen. | VM creada por script, o entorno propio documentado. | Entorno propio documentado (Etapa 9). Sin imagen gratuita conocida: ver la sección «Lo que no corre gratis en local y su sustituto». | 014 T011; 013 T009 a T011 |

Dos notas sobre la tabla:

- `documentation/ci-cd.md` describe el workflow `nightly` solo con SQL Server 2008 a 2016. La regla de `documentation/ROADMAP.md` suma Db2 for z/OS, IBM i, Teradata y las funciones solo de Windows. Ambas fuentes tienen que quedar iguales.
- Un contrato emulado **no es** una prueba contra el motor real. Si una fila usa solo un contrato, decílo en la columna de alternativa.

## Casos parciales: corren en Docker con salvedades

- **Instalador NSIS con `cargo-xwin` (experimental)**. Tauri lo documenta como posible, con salvedades y poco probado. Usalo solo si no hay VM ni CI de Windows. El `.msi` sale solo en Windows, y la firma se hace fuera del contenedor (015 T004).
- **Chromium sin su sandbox (imagen `e2e`, 015 T022)**. Chromium corre con `--no-sandbox`, que Playwright pasa por defecto. El sandbox necesita crear espacios de nombres de usuario o usar el SUID, y con `cap_drop: ALL`, `no-new-privileges` y el seccomp por defecto de Docker no puede. La excepción vale solo para la imagen `e2e` (perfil `test-e2e`, `make test-e2e-web`). El contenedor sigue con `cap_drop: ALL` y `no-new-privileges`: carga solo la app local en `127.0.0.1:4200`, con el IPC simulado (pendiente: 001 T031), y no publica otros puertos. Chromium no es el WebView real (WebKitGTK en Linux, WebView2 en Windows); el E2E de la app real es `make test-e2e` (tauri-driver, pendiente: 015 T011).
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
  - AWS Emulator **no sirve para pruebas de seguridad ni de políticas IAM** (FR-028). Los controles de IAM, como que el rol de publicación no pueda borrar objetos, se verifican con análisis estático de la política (Terraform, `checkov` o equivalente) y en la cuenta real. `documentation/ci-cd.md` y `documentation/SECURITY.md` lo indican en cada control afectado.

### Pendientes de verificar (corren en Docker, pero no se midieron)

- **Debian 12 y 13, y Fedora**. El script `scripts/distro-matrix.sh` no se corrió. El proxy del entorno bloqueó los repositorios de Debian y los espejos de Fedora (ADR-0005). Pendiente de una persona.
- **Linux ARM64** (app, sidecars y `better-sqlite3`). Los scripts están listos y no se ejecutaron (ADR-0005, ADR-0006 y ADR-0014). Pendiente de una persona con un host ARM64.

## Lo que no corre gratis en local y su sustituto

Regla de 015 FR-036: todo se valida en el PC del desarrollador con herramientas gratuitas, sin cuentas pagas, licencias ni GitHub Actions. CI repite los mismos targets de `make` y es un espejo. Lo que no puede correr así tiene que figurar acá con su sustituto local gratuito. Si el sustituto no existe todavía, la celda dice «pendiente».

| Prueba o componente | Por qué no corre local y gratis | Sustituto local gratuito | Cuándo se corre la versión real (y quién) |
|---|---|---|---|
| Db2 en RDS | RDS es un servicio de AWS pago; AWS Emulator no lo implementa o lo reproduce con baja fidelidad (RDS no está confirmado: 015 T021). | Db2 Community en Docker, o el runner propio. Lo que cubre es el motor, no RDS. | En la corrida real mensual (NC-013.6) y antes de un release, con cuenta de AWS a cargo de una persona. |
| Corrida real mensual en la nube (NC-013.6) | Usa AWS real y tiene costo. | Contratos emulados con las restricciones de cada servicio, contra AWS Emulator (`make test-aws`). | Una vez por mes, a cargo de una persona con la cuenta de AWS. Nunca un agente (CLAUDE.md). |
| Teradata | No hay imagen gratuita conocida: Vantage Express se distribuye como VM (014 T011). | Pendiente: se resuelve en la Etapa 9, con VM por script o entorno propio documentado. | Etapa 9, a cargo de una persona. Hasta entonces, sin prueba contra el motor real. |
| SQL Server 2008 a 2016 | No hay imágenes oficiales para esas versiones. | VM Hyper-V creada por script: Express para 2008, 2008 R2 y 2012, Developer para 2014 y 2016, con ISOs de evaluación de Windows Server. Comando: `make test-legacy-sqlserver`. | Local, en el PC con Hyper-V. El `nightly` en runner propio lo repite como espejo. |
| Db2 for z/OS e IBM i | No tienen imagen de contenedor ni versión gratuita. | Contratos emulados en cada PR. No son una prueba contra el motor real. | En el entorno del cliente, a cargo de una persona (con el jar de licencia que aporta el usuario). |
| Firma de instaladores y del updater | La firma usa claves y certificados que custodia una persona (NC-011.6; clave del updater: 012 T015). | Instaladores **sin firmar** con `make build-linux` y `make build-windows`. | La firma la hace una persona durante el release. Ningún agente toca las claves. |
| APIs de AWS | AWS real tiene costo y cuenta. | AWS Emulator con `make test-aws` (fuerza su *endpoint*). El RPM del emulador todavía hay que fijarlo (pendiente de persona; ver `docker/aws-emulator/README.md`). No sirve para seguridad ni políticas IAM (FR-028). | Políticas IAM: análisis estático y cuenta real. APIs no soportadas (`501`): corrida real mensual o prueba de humo del release, a cargo de una persona. |

Las filas de esta sección no reemplazan a las de «Componentes que no corren en Docker»: aquella dice **qué no corre en Docker**, esta dice **qué no corre gratis en local** y con qué se lo sustituye.

## Cómo se agrega una excepción nueva

Un componente entra en esta lista cuando no puede correr en un contenedor del perfil que le corresponde. Antes de agregarlo, probá si corre en Docker. Si no corre, agregá una fila con estos datos:

1. **Componente y versión** exacta, o el rango que cubre la fila.
2. **Por qué no corre en Docker**: la causa concreta (no hay imagen, requiere Windows, requiere licencia o hardware) y la fuente (ADR o investigación).
3. **Alternativa**: VM creada por script, runner propio del `nightly`, entorno del cliente o contrato emulado.
4. **Dónde se prueba**: el script o workflow, y la fecha de la última corrida real. Si no hubo corrida, escribí «pendiente».
5. **Feature o tarea** (`documentation/specs/NNN-*/tasks.md`).
6. **Estado**: «probado», «a verificar» o «pendiente de una persona».

Reglas:

- **Un ADR es obligatorio** si la fila reemplaza un emulador (por ejemplo, otro emulador de AWS en lugar de AWS Emulator). Sin ADR, no se agrega la fila (FR-027).
- **No pongas credenciales, datos de licencia ni datos personales** en la fila. Tampoco rutas de equipos de una persona.
- El job de CI de verificación de excepciones se activa cuando existe este archivo (`documentation/ci-cd.md`).

Ejemplo de fila mínima, solo para ver el formato:

> Teradata · Vantage Express se distribuye como VM · VM por script · Entorno propio documentado, pendiente · 014 T011 · a verificar
