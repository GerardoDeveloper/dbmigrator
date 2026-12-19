# Investigación: Docker, estándares y límites (feature 015)

> **Estado**: investigación en la web (2026-12-13). Nada se ejecutó. Las imágenes y versiones se fijan por *digest* al implementar.

## Estándares de seguridad vigentes
- **OWASP ASVS 5.0** (mayo de 2025): estándar de verificación por niveles. Se apunta al nivel 2 en los capítulos que aplican.
- **OWASP Top 10:2025** (noviembre de 2025): incorpora A03 «Fallas de la cadena de suministro de software» y A10 «Manejo incorrecto de condiciones excepcionales».
- **CWE Top 25** y **CIS Benchmarks** por motor como base de configuración de los servidores de prueba.

## Qué corre en Docker

| Componente | En Docker | Cómo |
|---|---|---|
| Toolchains (Node, Rust, Go, Java) y compilación Linux | Sí | Contenedor de desarrollo |
| Instalador Windows (NSIS) | Sí, **experimental** | `cargo-xwin` + NSIS en Linux; Tauri lo documenta como posible con salvedades, poco probado y para usar si no hay VM o CI Windows; `.msi` solo en Windows; la firma requiere herramienta externa |
| E2E de la app en Linux | Sí | `xvfb` + `tauri-driver` + WebKitWebDriver |
| E2E en Windows (WebView2), SSPI, Credential Manager, instalación NSIS | **No** | VM o *runner* Windows creado por script (NC-005.3) |
| PostgreSQL, MySQL, MariaDB, SQLite | Sí | Imágenes oficiales |
| SQL Server 2017, 2019, 2022, 2025 | Sí (x64) | Imágenes oficiales de Microsoft |
| SQL Server 2008 a 2016 | **No** | Sin imágenes oficiales; VM Windows (NC-005.3) |
| Oracle 23ai/26ai Free | Sí | Imagen oficial |
| Oracle 11.2 XE | Sí (comunitaria) | Imagen comunitaria `gvenzl/oracle-xe` (verificar) |
| Oracle 12c/19c | Sí, construyéndola | Scripts oficiales `oracle/docker-images` con el instalador que descarga una persona |
| Db2 LUW | Sí | `icr.io/db2_community/db2` (Community Edition, requiere modo privilegiado) |
| Informix | Sí | `icr.io/informix/informix-developer-database` |
| Db2 for z/OS e IBM i | **No** | Contratos emulados + entorno del cliente |
| SAP HANA | A verificar | Existió HANA Express en contenedor; confirmar vigencia |
| SAP ASE | A verificar | Sin imagen oficial conocida; construir desde el instalador de la edición para desarrolladores si la licencia lo permite |
| Teradata | **No** | Vantage Express se distribuye como VM |
| Firebird | Sí | Imagen de la comunidad Firebird (verificar) |
| Access, dBase/FoxPro, Excel | Sí | Son archivos; no necesitan servidor |
| Kerberos/NTLM | Sí | Samba AD en contenedor (lado Linux) |
| Fallas de red | Sí | Toxiproxy |
| APIs de AWS (S3, CloudFront, IAM, STS, RDS) | Sí | AWS Emulator, imagen construida con el RPM oficial (ver la sección siguiente) |

## AWS Emulator (pedido del usuario, 2026-12-13)

- **Qué es**: emulador local **oficial** de las APIs de AWS, publicado por AWS el 11 de noviembre de 2026 (repositorio `github.com/aws/aws-emulator`, guía en `docs.aws.amazon.com/emulator`). Sin costo y sin cuenta de AWS. Licencia CC0 1.0 (Apache 2.0 en `vendor/`).
- **Cómo corre**: un proceso que sirve un *endpoint* HTTPS en `127.0.0.1:9297` con certificado autofirmado; el CA queda en `~/.aws/emulator/`. También tiene un modo embebido para pruebas en Rust. Chequeo de salud: `/__admin/health`.
- **Docker**: AWS **no publica imagen**. La guía oficial da un Dockerfile de pocas líneas sobre `amazonlinux:2023-minimal` que instala `aws-emulator-x86_64.rpm` o `aws-emulator-aarch64.rpm` del canal LTS, corre como el usuario 1000 y usa `EMULATOR_BIND_ADDRESS=0.0.0.0`. Recomienda `--memory=2g` y publicar el puerto solo en `127.0.0.1`.
- **Fidelidad**: cada servicio se genera desde los modelos de API de AWS; lo no implementado responde `501`. AWS publica puntajes de fidelidad por servicio en cada release y una suite de evaluación (`aws/aws-emulator-evaluation-suite`). Pruebas independientes confirmaron S3, SQS, DynamoDB, Lambda y STS; **CloudFront y RDS no están confirmados** y se verifican en la Etapa 0 (015 T021).
- **Límites**: estado solo en memoria (se pierde al reiniciar); no sirve para pruebas de seguridad ni de políticas IAM; telemetría encendida por defecto (se apaga con `EMULATOR_TELEMETRY=off`); URLs prefirmadas en estilo *path* (`https://127.0.0.1:9297/<bucket>/...`); cuenta fija `000000000000`.
- **Alternativas descartadas**: LocalStack (no oficial) y moto (no oficial, en Python). El usuario pidió el emulador oficial.

## Agentes y modelos
Claude Code permite definir subagentes en `.claude/agents/*.md` con un campo `model` (`haiku`, `sonnet`, `opus` o `inherit`). La regla de documentación (Haiku o Sonnet, nunca Opus ni Fable) se implementa así; ningún control automático puede verificar después qué modelo escribió un texto.
