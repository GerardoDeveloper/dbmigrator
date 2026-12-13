# Estado vigente de DBMigrator (una página)

> Punto de entrada. Resume lo que **rige hoy** después de todas las features y aclaraciones. Si algo de acá contradice un documento más viejo, mandan este resumen y `.specify/memory/supersede.md`. Si contradice la constitución, manda la constitución y este archivo se corrige.

## Qué es

Aplicación de escritorio para migrar bases de datos entre motores con trazabilidad completa, verificación de integridad y protecciones para producción. Interfaz en español de Argentina (`es-AR`, con voseo). Plataformas: Windows 10 1809+/11 y Server 2016+ (x64 y ARM64) y Linux con WebKitGTK 4.1 (x64 y ARM64).

## Procesos

| Proceso | Lenguaje | Qué hace |
|---|---|---|
| Shell | Rust (Tauri 2, mínimo) | Ventana, capacidades, almacén de claves del SO, updater firmado, supervisa `core`; renderiza PDF como proceso hijo `--render-pdf` |
| UI | Angular 22 + TypeScript 6.0.x | Solo presentación; habla con `core` por comandos Tauri tipados |
| `core` | Node 24.21.0 (sidecar) | Raíz de composición, único escritor del TraceStore, bóveda, autorización de operaciones |
| `engine` | Node 24.21.0 (sidecar) + `worker_threads` | Planifica y ejecuta la migración; lanza y supervisa los drivers |
| `dbm-driver-go` | Go (binario estático) | SQL Server (todas las versiones, con SSPI/Kerberos/NTLM), SAP HANA, Firebird |
| `dbm-driver-jvm` | Java 25 LTS (`jlink`) | Db2/Informix, SAP ASE, Teradata, Oracle anterior a 12.1, Access, Excel |

`engine` ⇄ drivers: Protobuf enmarcado sobre `stdin`/`stdout`; `stdout` es solo del protocolo. Cuando origen y destino están en el mismo sidecar, el bombeo es directo.

## Motores

| Motor | Driver | Etapa (`ROADMAP.md`) |
|---|---|---|
| PostgreSQL, MySQL/MariaDB, SQLite, Oracle 12.1+ | TS (`pg`, `mysql2`, `better-sqlite3`, `oracledb` Thin) | 3 |
| SQL Server 2008 a 2025 | Go (`go-mssqldb`) | 4 |
| Variantes en la nube de los anteriores | Igual que su motor | 7 |
| Db2/Informix, SAP ASE, Oracle anterior a 12.1 | Java (JCC, jConnect, `ojdbc8`) | 8 |
| Firebird, SAP HANA / Teradata | Go / Java | 9 |
| Access, Excel / dBase-FoxPro / MongoDB | Java / según gates de 011 / según gates de 011 | 10 |

## Seguridad

Credenciales en el almacén del SO con contraseña maestra de respaldo; HMAC-SHA256 con clave por Run en la traza; manifiesto de integridad con *hashes*; updater con firma; bloqueo del destino y huella de esquema; *staging-swap* con backup `_dbm_bak_*` y backup nativo opcional. OWASP ASVS 5.0 nivel 2, Top 10:2025, CWE Top 25 y CIS (`docs/SECURITY.md`). Las claves de firma, la clave del updater y la aprobación de releases son de **una persona, nunca de un agente** (NC-011.6).

## Reglas de calidad

Código en inglés; comentarios y documentación en `es-AR`. SOLID, Clean Code y la arquitectura más simple que cumpla. Todo corre en Docker; `make verify` es el comando paraguas. `test-breaker` intenta romper cada cambio, `code-reviewer` aprueba, y la documentación la escriben solo Haiku o Sonnet. Documentación en cada función (TS, Go, Java, Rust).

## CI/CD

GitHub Actions (`.github/workflows/`): CI en cada PR, análisis de seguridad semanal, nightly con motores fuera de Docker, release por tag con firma, SBOM y procedencia SLSA, y publicación en AWS S3 + CloudFront por OIDC con aprobación humana. Las pruebas que tocan AWS corren contra **AWS Emulator**, nunca contra una cuenta real (015 FR-026). Detalle en `docs/ci-cd.md`.

## Orden de lectura

1. Este archivo.
2. `.specify/memory/constitution.md` (reglas no negociables).
3. `ROADMAP.md` (qué se construye y en qué orden).
4. `.specify/memory/supersede.md` (qué texto viejo quedó reemplazado).
5. `CLAUDE.md` (reglas para agentes) y `docs/DECISIONS.md` (ADRs).
6. El `spec.md`, `plan.md` y `tasks.md` de la feature en la que vas a trabajar.

## Precedencia

Constitución → este archivo y `supersede.md` → `spec.md` de la feature → `plan.md` → `tasks.md` → texto fuente congelado.
