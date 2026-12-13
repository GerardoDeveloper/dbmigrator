# Roadmap de DBMigrator: desarrollo completo por etapas

> **Decisión del usuario (2026-12-13)**: no hay MVP ni recorte de alcance. El sistema se desarrolla **completo**, con todos sus motores y los cuatro lenguajes (TypeScript, Go, Java y Rust). Las etapas ordenan el trabajo para que cada una se apoye en la anterior y se pueda probar sola; no son versiones «mínimas». Las versiones v1.0, v1.1 y v2.x de la feature 013 (NC-013.7) quedan como **hitos internos de publicación** dentro de este plan.

## Reglas para todas las etapas

- Una etapa se cierra solo con **todos** sus criterios de salida demostrados por pruebas y con la salida real de `make verify` registrada en `docs/PROGRESS.md`.
- En cada tarea: `test-breaker` intenta romper el código, `make verify` corre en Docker, `code-reviewer` aprueba y `doc-writer` documenta (constitución, Arts. XIII–XVII).
- Las pruebas de migración corren en el perfil `test-hardened` (servidores configurados como en producción: TLS obligatorio, usuarios con mínimo privilegio, auditoría activa).
- Cada etapa termina con un tag `vX.Y.Z` que pasa por el pipeline de release (`docs/ci-cd.md`); la publicación la aprueba siempre una persona.
- Los motores que no corren en Docker (SQL Server 2008–2016, Db2 z/OS e IBM i, Teradata, funciones solo de Windows) se prueban en los runners propios del workflow `nightly` (`docs/docker-excepciones.md`).

## Etapa 0: spikes, entorno y compras

Resuelve lo que hoy es incierto antes de escribir código de producto.

| Bloque | Tareas |
|---|---|
| Shell y empaquetado | 012 S1–S7 (Tauri + Angular, Node empaquetado, procesos huérfanos, CSP, PDF en Rust, almacén de claves y updater) |
| Drivers Go | 011 T001 (TLS con SQL Server 2008 R2), T003 (mínimos de `go-mssqldb`), T024 (bombeo mixto frente a directo) |
| Sidecar Java | 014 T002 (runtime `jlink`), T003 (dos `ojdbc` en cargadores aislados) |
| Docker y CI | 015 T001–T005 (contenedor `dev`, `compose.yaml`, `Makefile`, noVNC, NSIS experimental, excepciones), 015 T021 (AWS Emulator para las pruebas que tocan AWS) y activación de `.github/workflows/` |
| Compras y cuentas (**las hace una persona**) | Certificado Authenticode, clave GPG para Linux, claves del updater, cuenta de AWS con la infraestructura de `infra/aws/`, runner Windows con Hyper-V y licencias de evaluación de SQL Server, runner de benchmarks (NC-007.9), cuentas de nube para la corrida mensual (NC-013.6), *jars* de licencia que aporta el usuario (SAP ASE, Db2 Connect) |

**Salida**: ADR de cada spike en `docs/DECISIONS.md`; `make verify` corre en el contenedor `dev` aunque no haya producto; el job `detect` de CI pasa a `has-code=true`; la persona responsable confirma que tiene claves y cuentas.

## Etapa 1: fundación

Features **001** (plataforma), **012** (shell Tauri y sidecars Node) y **015** (calidad y Docker), en ese orden interno: 012 Fase 1 → 001 Fases 0–1 → 015 completa → 012 Fases 2–3.

**Salida**: la app abre en Windows x64/ARM64 y Linux x64/ARM64; `core` y `engine` corren como sidecars supervisados; CSP, capacidades y entorno mínimo verificados; instaladores firmados salen del pipeline de release a un bucket de prueba; mutación con umbral activo.

## Etapa 2: trazabilidad y conexiones

Features **002** (TraceStore, reportes, PDF en Rust) y **003** (conexiones, bóveda, proxy y CA corporativos).

**Salida**: un Run vacío deja traza completa con HMAC por Run; el PDF se genera desde el proceso hijo; las credenciales viven en el almacén del SO con contraseña maestra de respaldo; pruebas de canarios sin fugas.

## Etapa 3: plugins y sidecar Go

Feature **004** (contrato `DialectPlugin`, mapeo de tipos) y feature **011** completa (protocolo Protobuf, sidecar `dbm-driver-go`, documentación por función).

**Salida**: PostgreSQL, MySQL/MariaDB, SQLite y Oracle 12.1+ (TS) pasan la suite de conformidad; el sidecar Go levanta, responde al protocolo y muere al cerrarse `stdin`; codificación canónica idéntica en TS y Go contra `tests/golden/`.

## Etapa 4: SQL Server completo y motor de migración

Features **005** (SQL Server 2008 en adelante, ahora en Go), **006** (plan, mapeo y revisión) y **007** (motor de migración).

**Salida**: SQL Server 2008 a 2025 con autenticación SQL, Windows (SSPI) y Kerberos/NTLM; migración de punta a punta entre todos los motores de la Etapa 3 más SQL Server, con *staging-swap*, reanudación y la máquina de estados completa.

## Etapa 5: integridad y producción segura

Features **008** (integridad de datos, digests L1/L2) y **009** (producción segura: bloqueo del destino, backup, parada de emergencia, ventanas de mantenimiento, runbook de corte).

**Salida**: verificación de integridad en todos los pares de motores; las pruebas de `test-hardened` cubren cortes, caídas de red y `commit_uncertain`.

## Etapa 6: experiencia de usuario

Feature **010** (UI en `es-AR`, accesibilidad, ECharts, Material Symbols).

**Salida**: flujo completo desde la UI con pruebas E2E en Windows y Linux; auditoría de accesibilidad sin fallos bloqueantes. **Hito v1.0** (motores núcleo: PostgreSQL, MySQL/MariaDB, SQL Server todas las versiones, Oracle 12.1+, SQLite).

## Etapa 7: motores en la nube

Feature **013**, bloque nube (NC-013.7): variantes administradas de los motores núcleo con sus restricciones (sin superusuario, TLS forzado, límites de conexiones).

**Salida**: tests de contrato con las restricciones emuladas en cada PR y la primera corrida real mensual aprobada (NC-013.6). **Hito v1.1**.

## Etapa 8: sidecar Java y motores empresariales

Feature **014** completa (`dbm-driver-jvm`, cargadores aislados, runtime `jlink`) y, de la 013: **Db2/Informix** (JCC e Informix JDBC), **SAP ASE** (jConnect aportado por el usuario) y **Oracle anterior a 12.1** (`ojdbc8`).

**Salida**: la suite de conformidad corre igual contra TS, Go y Java; Db2 z/OS e IBM i probados en el runner propio con el *jar* de licencia. **Hito v2.0**.

## Etapa 9: Firebird, SAP HANA y Teradata

De la 013: **Firebird** y **SAP HANA** (`go-hdb`) en el sidecar Go; **Teradata** (JDBC oficial descargado a pedido) en el sidecar Java.

**Salida**: los tres motores pasan conformidad, integridad y `test-hardened`; Teradata con su prueba en el entorno propio documentado. **Hito v2.1**.

## Etapa 10: formatos de escritorio y MongoDB

De la 013: **Access** (UCanAccess/Jackcess, origen y destino), **Excel** (Apache POI), **dBase/FoxPro** (`.dbf` con memo y página de códigos; lenguaje según los gates de 011) y **MongoDB** (NC-004.6).

**Salida**: migración de archivos a cualquier base y de vuelta donde el formato lo permita; MongoDB con su mapeo documental. **Hito v2.2: sistema completo.**

## Etapa 11: campaña final de pruebas y endurecimiento

- Matriz completa origen × destino de todos los motores en `test-hardened`.
- Pruebas de carga contra los objetivos de rendimiento (NC-007.9) en el hardware de referencia.
- Revisión OWASP ASVS 5.0 nivel 2 completa y pentest externo (lo contrata una persona).
- Documentación para perfiles junior, semi senior y senior revisada por `doc-writer-arquitectura`.

**Salida**: cero hallazgos críticos o altos abiertos; publicación en el canal estable aprobada por la persona responsable.

## Dependencias entre etapas

```
0 → 1 → 2 → 3 → 4 → 5 → 6 → 7
                3 → 8 → 9 → 10
          (5 y 8 deben estar cerradas antes de 9)
6, 7, 10 → 11
```

La Etapa 8 puede empezar en paralelo con la 4 si hay capacidad, porque solo depende del protocolo de la Etapa 3.
