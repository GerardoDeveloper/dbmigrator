# Roadmap de DBMigrator: desarrollo completo por etapas

> **Decisión del usuario (2026-12-13)**: no hay MVP ni recorte de alcance. El sistema se desarrolla **completo**, con todos sus motores y los cuatro lenguajes (TypeScript, Go, Java y Rust). Las etapas ordenan el trabajo para que cada una se apoye en la anterior y se pueda probar sola; no son versiones «mínimas». Las versiones v1.0, v1.1 y v2.x de la feature 013 (NC-013.7) quedan como **hitos internos de publicación** dentro de este plan.

## Reglas para todas las etapas

- Una etapa se cierra solo con **todos** sus criterios de salida demostrados por pruebas y con la salida real de `make verify` registrada en `documentation/PROGRESS.md`.
- En cada tarea: código con sus pruebas → **ciclo de autocorrección** (`/autocorregir`, hasta cero errores; una solución mediocre se descarta y se rehace desde la especificación, una sola vez por tarea: «Rigor, no parches») → `test-breaker` intenta romper el código, con el ciclo de autocorrección sobre sus hallazgos → `doc-writer` o `doc-writer-arquitectura` documenta (antes de `verify`, porque `check:docs` exige la documentación de cada función) → `make verify` corre en Docker → `code-reviewer` aprueba (mismo orden que la constitución 1.8.1; constitución, flujo de desarrollo y Arts. XIII–XVIII; detalle en `CLAUDE.md` y 015 FR-029 a FR-034).
- **Equipo de agentes** (Art. XX, 015 FR-044, ADR-0028): las tareas de implementación se hacen con `claude --agent orchestrator`. El orquestador reparte, hace probar, devuelve y junta; los `expert-*` escriben el código. El ciclo de la viñeta de arriba no cambia: cambia quién hace cada paso. La primera corrida real es 015 T035, en la Etapa 1.
- **Eficiencia algorítmica** (Art. XIII 1.12.0, 015 FR-045, ADR-0029): cada función que depende del volumen o del esquema declara su complejidad y, si corresponde, trae su prueba de escala. Los controles se activan por lenguaje con 015 T036: T036a (TS y Angular) y T036d (Rust) en la Etapa 1, T036b (Go) en la Etapa 3, T036c (Java) en la Etapa 8 y la prueba de heap de T036a en la Etapa 4, con 007 T007.
- **Controles de `lib` por lenguaje** (Art. II; reauditoría 2026-12-19, hallazgo 10): ningún código entra en la `lib` de un lenguaje antes de su control. 015 T033 se parte en T033a (TS), T033b (Go), T033c (Java) y T033d (Rust); cada uno se cumple cuando aparece el primer manifiesto de su lenguaje (ver Etapa 1, Etapa 3 y Etapa 8).
- **Metodología** (Art. XIX, constitución 1.8.0): las tareas de las etapas se construyen con SDD; los defectos que aparezcan se corrigen con ODD (prueba que reproduce el fallo, fix mínimo, mismas puertas, registro breve) salvo que crucen el criterio de corte, que los manda a SDD.
- Las pruebas de migración corren en el perfil `test-hardened` (servidores configurados como en producción: TLS obligatorio, usuarios con mínimo privilegio, auditoría activa).
- Cada etapa termina con un tag `vX.Y.Z` que pasa por el pipeline de release (`documentation/ci-cd.md`); la publicación la aprueba siempre una persona.
- Los motores que no corren en Docker (SQL Server 2008–2016, Db2 z/OS e IBM i, Teradata, funciones solo de Windows) se prueban en los runners propios del workflow `nightly` (`documentation/docker-excepciones.md`).
- **Desarrollo sin costo** (decisión del usuario, 2026-12-13): todo el desarrollo y las pruebas de todas las etapas son sin costo. El presupuesto de minutos de GitHub Actions (repo privado, ~2.000 por mes) se controla según `documentation/ci-cd.md`, «Presupuesto de minutos».
- **Validación local** (decisión del usuario, 2026-12-13; 015 FR-036): los criterios de salida de cada etapa se demuestran localmente en el PC del usuario. GitHub Actions es un espejo, no un requisito. El código se versiona en GitHub, en la rama `gerardo`.

## Etapa 0: spikes, entorno y compras

Resuelve lo que hoy es incierto.

**La Etapa 1 arranca en Linux x64 con esta etapa abierta** (decisión de Gerardo, 2026-12-29). Los ADR-0005 a ADR-0015 están aceptados para Linux x64. Reglas:

- Las pruebas de Windows, el RPM de AWS Emulator e Hyper-V con sus VM frenan solo las tareas que las usan. Lo mismo vale para ARM64, Debian, Fedora y SQL Server 2008 R2 real (tabla en `documentation/ANALISIS-DE-BRECHAS.md`).
- Una tarea no se marca hecha en una plataforma sin medirla ahí.
- Una etapa no se cierra con una plataforma suya sin medir. Las tareas siguientes que no la usan pueden arrancar en Linux x64.
- Las compras y las claves siguen siendo de una persona y frenan solo la firma y la publicación.

| Bloque | Tareas |
|---|---|
| Shell y empaquetado | 012 S1–S7 (Tauri + Angular, Node empaquetado, procesos huérfanos, CSP, PDF en Rust, almacén de claves y updater) |
| Drivers Go | 011 T001 (TLS con SQL Server 2008 R2), T003 (mínimos de `go-mssqldb`), T024 (bombeo mixto frente a directo) |
| Sidecar Java | 014 T002 (runtime `jlink`), T003 (dos `ojdbc` en cargadores aislados) |
| Docker y CI | 015 T001, T002 y T005 (contenedor `dev`, `compose.yaml`, `Makefile`, excepciones; T003 y T004 van en la Etapa 1) (ajustado 2026-12-29, decisión de Gerardo: la Etapa 1 arranca en Linux x64), 015 T021 (AWS Emulator para las pruebas que tocan AWS) y activación de `.github/workflows/` |
| Cuentas y equipos (**sin costo; los hace una persona**) | Claves GPG para Linux y del updater (`gpg`, `tauri signer`, gratuitas; NC-011.6). Runners `hyperv` y `bench` (NC-007.9) en PC propios: Windows 11 Pro trae Hyper-V; el de benchmarks necesita dos equipos en red de 1 Gbps. SQL Server Express 2008, 2008 R2 y 2012, y Developer 2014 y 2016, en VM, con ISOs de evaluación de Windows Server (180 días, recreadas desde scripts) y sin suscripción de Visual Studio. Windows ARM64 usa runners ARM64 alojados por GitHub cuando haga falta. Cuentas de nube con créditos gratuitos (Etapa 7). Runners solo para `nightly.yml`. *Jars* de licencia que aporta el usuario (SAP ASE, Db2 Connect) en la Etapa 8 |

> **Antes del primer release público** (no bloquea ninguna etapa): el certificado Authenticode (SSL.com OV/IV con firma en la nube eSigner, ≈ USD 309/año; Azure Artifact Signing no está disponible en Argentina) y la cuenta de AWS de `infra/aws/`. Hasta entonces los builds son sin firmar, válidos para pruebas.

**Salida** (cierra la Etapa 0; no es requisito para empezar la Etapa 1 en Linux x64): ADR de cada spike en `documentation/DECISIONS.md`; `make verify` corre en el contenedor `dev` aunque no haya producto; los jobs de CI se activan **por job según sus propias entradas** (`hashFiles`, ver `documentation/ci-cd.md`): al cerrar la etapa `detect` informa `has-code=true` y están en verde los jobs cuyas entradas ya existen (`workflows-lint` y `verify` en el contenedor `dev`); el resto se activa cuando aparecen sus archivos; `actionlint` y `terraform validate` corridos dentro del contenedor `dev` sin hallazgos; `make test-aws` contra AWS Emulator en verde (015 T021); la persona responsable confirma que están creadas las claves GPG y del updater, que los PC propios están registrados como runners y que `make test-aws` funciona. Además, `make dev` muestra la ventana de la app (cuando exista 012 S1) y el `Makefile` tiene los targets de 015 FR-036.

## Etapa 1: fundación

Features **001** (plataforma), **012** (shell Tauri y sidecars Node), **015** (calidad y Docker) y la base de la **010** (sistema de diseño). Orden interno:

1. 001 Fase 1 (T001–T009).
2. 015 T006, la parte TS de T008, 011 T010 (con 015 T008), T033a y T036a (a) y (b) (con el esqueleto de `documentation/pruebas.md`): los controles van antes de cualquier código TS de producto.
3. 015 T022 (autocorrección y `make dev-web`; crea también la pantalla mínima de Angular), antes de 010 T004; después 001 T036 y la parte de cobertura de T034, 010 T002 y T004 (ajustado 2026-12-29, tercer Analyze, TA-14 y TA-15), y 001 Fase 2 (T010–T014 y T059, el `OperationAuthorizer`; T015 (a) va en el paso 5 y T015 (b), en la Etapa 3) (ajustado 2026-12-31, orden de T015). 015 T035, la corrida de prueba del equipo, va con la primera tarea de código de producto.
4. 001 T029 y T031 (`ipc.ts`), y 001 T024 y T025 (a) (`protocol.ts`, que 012 T003 extiende).
5. 015 T033d y T036d, antes del primer código Rust; después 012 Fase 1 (que crea los puntos de entrada de `core` y `engine`; con 012 T002 va 001 T015 (a), los dos *composition roots* sin registro de plugins) (ajustado 2026-12-31, orden de T015), 011 T011 y la parte Rust de 011 T012 y T013, y T032. Después de 012 T001, 015 T003 (noVNC) y T004 (NSIS experimental), porque necesitan la app (ajustado 2026-12-29, decisión de Gerardo: la Etapa 1 arranca en Linux x64). Los E2E de 012 FR-004 se cierran con 001 T028 y T030, no en la salida de la Fase 1.
6. Resto de la 015, con T034 (`tla-ts` y `src/backend/tla-tsTest/`, FR-043) y 012 T018a (modelo del ciclo de vida de procesos). También 015 T037 (análisis estático de la política IAM) (agregada 2027-01-01, hueco encontrado en 015 T017).
7. Resto de 010 Fases 1–2 (T001, T003, T005), con T016, las pruebas de unidad de T017 (a), el catálogo y servicio de atajos de T018 (sin la pantalla de ayuda) y, después de ellos, T019 (organismo `dbm-tabs`) (ajustado 2026-12-29, tercer Analyze, TA-26): de ellas dependen las tareas de UI de 002, 003, 006, 007 y 009.
8. 001 Fases 3 a 9 (de T033, solo la parte (a): contract con dobles), T053, T054 (`tests/golden/`) y T060, 012 Fases 2–3, 012 T021 (updater con clave de prueba, antes de 001 T044; la clave real la custodia una persona) y 012 T022 (aviso por WebView viejo o pantalla en blanco).

De 015 T033 la Etapa 1 exige solo **T033a** y **T033d**; **T033b** (Go) se cumple en la Etapa 3 y **T033c** (Java) con 014 T004 (Etapa 8). De 015 T036 van **T036a**, sin la prueba de heap, y **T036d**. `theme.ts` lo crean 001 T014 y 010 T004: **010 T004 es su dueña**; 001 T014 solo agrega layout base, textos y el manejador de errores, y consume ese tema. Los demás modelos `tla-ts` se entregan en la etapa de su feature: 007 T040 (Etapa 4), 009 T025 (Etapa 5), 016 T074 y 017 T042 (Etapa 12). De la 012, T017, T018b, T019 y T020 van en la Etapa 2.

**Salida**: la app abre en Windows x64/ARM64 y Linux x64/ARM64; `core` y `engine` corren como sidecars supervisados; CSP, capacidades y entorno mínimo verificados; instaladores **sin firmar** salen del pipeline de release a un bucket de prueba (la firma Authenticode se verifica cuando se compre el certificado, antes del primer release público); mutación con umbral activo. La app abre desde `make dev` y desde un instalador sin firmar construido localmente (`make build-linux`).

## Etapa 2: trazabilidad y conexiones

- **002** (TraceStore, reportes, PDF en Rust), salvo T036 (Etapa 4) y T035 (Etapa 10). T030 entrega solo los canales. Incluye T037 (`security_event` encadenado y acciones auditadas; reemplaza el doble de 001 T059) y T038 («reporte no generado» y regenerar).
- **003** T001–T012, T014, T017, T018, T020, T021, T023, T024 (entorno del perfil), T025 (desbloqueo y restablecimiento del vault) y T026 (control de TLS en `check:forbidden`; agregada 2027-01-01, hueco encontrado en 015 T017) (bóveda, perfiles, CA corporativas del SO). T014 trae los tests unitarios de la política TLS; los de Toxiproxy son T013 (Etapa 3). T012 reemplaza el doble de `SecretVault` de 001 T043. T023 se escribe acá, pero su prueba de reanudación se cierra en la Etapa 4. T010 usa el tipo `ConnectionForm` (esa parte de 004 T001 se adelanta) y un manifiesto falso de prueba. El proxy corporativo no es parte de la 003: lo cubre 012 FR-017 (updater), en la Etapa 1.
- **012** T017 (límites de secretos del shell, NC-012.9), T018b (entrega única de la clave maestra; depende de T017 y T019), T019 (*crate* del almacén de claves) y T020 (*crate* PDF y `--render-pdf`, con 002 T023).
- **008** T026 (claves HMAC, NC-008.6), adelantada: va después de 003 T012, y de ella dependen 002 T013, T025, T034 y T037.

**Salida**: un Run vacío deja traza completa con la cadena HMAC firmada con la clave **por instalación** (NC-008.6); el PDF se genera desde el proceso hijo; las credenciales viven en el almacén del SO con contraseña maestra de respaldo; pruebas de canarios sin fugas.

## Etapa 3: plugins y sidecar Go

- **004** (contrato `DialectPlugin`, mapeo de tipos), con T022 (puertos del plano de control), T023 (réplica PostgreSQL) y T024 (a) en PostgreSQL, MySQL/MariaDB, SQLite y Oracle. De T019 a T021 van acá las partes de PostgreSQL, MySQL/MariaDB, Oracle y SQLite. El plugin SQL Server (T013) y la parte SQL Server de T019 a T022 y T024 (a) van en la Etapa 4 (ajustado 2026-12-29, tercer Analyze, TA-12); T016 (MongoDB), en la 10. T015 entrega acá solo *contract tests* e ida y vuelta de tipos (004 SC-003).
- **011** (protocolo Protobuf, sidecar `dbm-driver-go`, documentación por función). Las tareas de SQL Server T014–T017 y T030 van en la Etapa 4; T034 y T035, en la 4; T020, en la 10; la parte Java de T018, en la 8. T010, T011 y la parte Rust de T012, T013 y T032 ya se hicieron en la Etapa 1. T033 queda en verde contra un sidecar de prueba (doble); contra TS y Go, en la Etapa 4.
- **003** T013 (TLS con Toxiproxy) y T022 (confianza en el almacén del SO, TS y Go).
- **008** T002, T004, T006, T023, T025 y T030 (codificación canónica; el tag sale del plan, NC-008.10), con 011 T025–T026 y los vectores en `tests/golden/` (001 T054, Etapa 1).
- **001** T033 (b): contract en CI con PostgreSQL y SQLite reales.
- **001** T015 (b), con 004 T002: los dos *composition roots* importan el registro de plugins y se marca la casilla (ajustado 2026-12-31, orden de T015).

**Salida**: PostgreSQL, MySQL/MariaDB, SQLite y Oracle 12.1+ (TS) pasan la suite de conformidad; el sidecar Go levanta, responde al protocolo y muere al cerrarse `stdin`; codificación canónica idéntica en TS y Go contra `tests/golden/`.

## Etapa 4: SQL Server completo y motor de migración

- **005**, con T017 (huella SHA-256 del certificado, NC-005.2) y T015 (a) (conexión, introspección, DDL, tipos y conteo; T015 (b), en la 5), más 004 T013 y la parte SQL Server de 004 T019 a T022 y T024 (a).
- **011** T014–T017, T030, T034, T035, T036 (instancia dedicada con `GODEBUG` para TLS heredado, NC-005.5), T037 (huella en Go) y T038 (`CopyChunk` en Go).
- **006** completa, con T020 (casos de uso de planificación), T021 (borradores) y T022 (catálogo de ajustes y `AppSettings`), salvo T019 (Etapa 12).
- **007**, con T042 (orquestador de fases), T043 (`create`, `drop_and_create`, `truncate_and_load`), T045 (elección del bombeo directo), T046 (`documentation/CONTINGENCY.md`), T047 (recuperación y rollback en tablas que el Run no creó, NC-007.20), T049 (casos de uso y canales `run:*`) y las partes de Etapa 4 de T030 (Strategy `ledger`), T033, T036, T037 y T048 (`generation`). Van en otra etapa T021, T022, T044 y las partes de Etapa 5 de T030, T033, T036, T037 y T048; T031, T032 y parte de T036 (Etapa 10); y T041 con la parte `existing` de T038 y T039 (Etapa 12). En esta etapa la puerta de `staging_swap` usa el conteo (NC-007.21). Los casos con cadena (`cancelled`, `delta_apply`) de 007 T016, T030 y T048 no se prueban en las Etapas 4 ni 5: el código deja el punto de extensión y la prueba es de 017 T010 (Etapa 12) (ajustado 2026-12-29, tercer Analyze, TA-06).
- **003** T015, T016 y T019 (confirmación segura y origen solo lectura).
- **002** T036 (estado `partial` y limpieza del ledger).

**Salida**: SQL Server 2008 a 2025 con autenticación SQL, Windows (SSPI) y Kerberos/NTLM; migración de punta a punta entre todos los motores de la Etapa 3 más SQL Server, con *staging-swap*, reanudación y la máquina de estados completa; los conteos coinciden en todos esos pares (004 SC-003, parte de conteo).

## Etapa 5: integridad y producción segura

- **008** (integridad de datos, digests L1/L2): lo que no se hizo en las Etapas 2 y 3, salvo T027 (Etapa 12). Incluye T028 (`revalidate`), T029 (cubos con tope, NC-008.9) y T031 (validación por lote de tablas preexistentes, NC-008.11).
- **007** T021 y T022 (rollback por estrategia, NC-007.25, y backup verificado por digest), T044 (casos de uso de Resultados) y las partes de Etapa 5 de T030 (evidencia por conteo y digest, depende de 008 T010), T033, T036, T037 y T048 (puerta del `cutover` con L1/L2, NC-007.21, más NC-007.22 y la re-migración única).
- **004** T024 (b) (`BackupProvider` en todos los motores núcleo).
- **005** T015 (b) (L0 a L7 y aprobación de cada fila) y T009 (b) (*snapshot* ante `rolled_back` y `rerunFailedTables`, con 007 T022 y T044).
- **010**: solo el atajo de parada de 009 T011, sobre el catálogo y servicio de T018 que ya entregó la Etapa 1 (ajustado 2026-12-29, tercer Analyze, TA-26).
- **009** (producción segura: bloqueo del destino, backup, parada de emergencia, ventanas de mantenimiento, runbook de corte).

**Salida**: verificación de integridad en todos los pares de motores (L1 y L2 sin diferencias: cierra 004 SC-003); las pruebas de `test-hardened` cubren cortes, caídas de red y `commit_uncertain`.

## Etapa 6: experiencia de usuario

Feature **010** (UI en `es-AR`, accesibilidad, ECharts, Material Symbols), lo que no se hizo en las Etapas 1 y 5: Fases 3–7, pulido y brechas N2 (T006–T015, los E2E de T017 (b) y la pantalla de ayuda de T018).

**Salida**: flujo completo desde la UI con pruebas E2E en Windows y Linux; auditoría de accesibilidad sin fallos bloqueantes. Si la Etapa 8 ya cerró sin la ayuda de 013 T018, esa ayuda se suma a esta salida y ahí se marca la casilla (ajustado 2026-12-29, tercer Analyze, TA-30). **Hito v1.0** (motores núcleo: PostgreSQL, MySQL/MariaDB, SQL Server todas las versiones, Oracle 12.1+, SQLite).

## Etapa 7: motores en la nube

Feature **013**, bloque nube (NC-013.7; T003–T005): variantes administradas de los motores núcleo con sus restricciones (sin superusuario, TLS forzado, límites de conexiones). El perfil `aws-rds-db2` de T003 es de Db2 y va en la Etapa 8, salvo que la 8 haya cerrado antes (ver su dependencia).

**Cuentas con créditos gratuitos** para la corrida mensual real (NC-013.6): AWS (USD 200 por 6 meses), Azure (USD 200 por 30 días, más la oferta gratuita de Azure SQL Database) y GCP (USD 300 por 90 días). Se abren solo cuando hacen falta y el script destruye todo al terminar cada corrida.

**Db2 en RDS queda fuera del plan sin costo**: tiene costo de licencia de IBM. Db2 se prueba en Docker o en el runner propio; la decisión se toma antes de la Etapa 8.

**Salida**: tests de contrato con las restricciones emuladas en cada PR y la primera corrida real mensual aprobada (NC-013.6). Si la Etapa 8 ya cerró sin el perfil `aws-rds-db2` (013 T007), el perfil se suma a esta salida y ahí se marca la casilla (ajustado 2026-12-29, tercer Analyze, TA-30). **Hito v1.1**.

## Etapa 8: sidecar Java y motores empresariales

Feature **014** salvo Teradata (T011, Etapa 9) y Access y Excel (T013 y T014, Etapa 10): `dbm-driver-jvm`, cargadores aislados, runtime `jlink`, empaquetado y drivers de Db2 (T008), Informix (T009), SAP ASE (T010) y Oracle anterior a 12.1 (T012, `ojdbc8`). Informix usa Informix JDBC con un plugin `informix` propio. De la 013: **Db2/Informix** (JCC e Informix JDBC), **SAP ASE** (jConnect aportado por el usuario), **Oracle anterior a 12.1** y el perfil de servicio `aws-rds-db2` (013 T003). Suma **014 T023** (`Probe`, túnel SSH y CA del almacén del SO en el sidecar Java; tercera auditoría, H-15), **014 T024** (`CopyChunk` en Java), la parte Java de **003 T022** y la de **011 T018** (Oracle anterior a 12.1).

**Dependencia**: necesita el Load Governor de la 007 (el tope de heap de la JVM se ata a él, 014 T016), así que arranca cuando cierra la Etapa 4, no antes. Puede adelantarse a la 6 y la 7, salvo dos partes: el perfil `aws-rds-db2` de 013 T007 espera a 013 T003 (Etapa 7) y la ayuda de 013 T018 espera a 010 T014 (Etapa 6) (ajustado 2026-12-29, tercer Analyze, TA-30).

**Salida**: la suite de conformidad corre igual contra TS, Go y Java; Db2 z/OS e IBM i probados en el runner propio con el *jar* de licencia. La etapa puede cerrar sin el perfil `aws-rds-db2` de 013 T007 y sin la ayuda de 013 T018 si la 7 o la 6 no cerraron: esas partes pasan a la salida de la que cierre última (perfil: Etapa 7; ayuda: Etapa 6). Las casillas de T007 y T018 se marcan recién ahí (ajustado 2026-12-29, tercer Analyze, TA-30). **Hito v2.0**.

## Etapa 9: Firebird, SAP HANA y Teradata

De la 013 (T009–T011): **Firebird** y **SAP HANA** (`go-hdb`) en el sidecar Go; **Teradata** (JDBC oficial descargado a pedido, 014 T011) en el sidecar Java.

**Salida**: los tres motores pasan conformidad, integridad y `test-hardened`; Teradata con su prueba en el entorno propio documentado. **Hito v2.1**.

## Etapa 10: formatos de escritorio y MongoDB

De la 013 (T012–T015): **Access** (UCanAccess/Jackcess, origen y destino; 014 T013), **Excel** (Apache POI; 014 T014), **dBase/FoxPro** (`.dbf` con memo y página de códigos; lenguaje según los gates de 011) y **MongoDB** (NC-004.6), que es **obligatorio**: el usuario decidió el sistema completo, sin MVP; lo cubren las tareas MongoDB de 013, con **004 T016** (dialecto y mapeo; depende de 013 T019 a T022) y **011 T020** (ADR del driver legacy). Además, **007 T031 y T032** (MongoDB y dBase), la parte de Excel, MongoDB y dBase de **007 T036** y 002 T035 (TraceStore externo, NC-002.10), que necesita el `DdlDialect` de los plugins.

**Salida**: migración de archivos a cualquier base y de vuelta donde el formato lo permita; MongoDB con su mapeo documental; el TraceStore externo pasa su suite. **Hito v2.2: sistema completo.**

## Etapa 12: automatización, comparación e incremental

*(Añadida por pedido de Gerardo, 2026-12-19. Se numera 12 para no renumerar las referencias a la Etapa 11, pero **se cierra antes que la Etapa 11**: la campaña final la cubre.)*

Cuatro features nuevas, en este orden interno:

1. **018** (`documentation/specs/018-comparador-y-estimador/`): comparador de esquemas y datos sin migrar y estimador de tiempo y volumen. Va primero porque 017 usa su `ChunkDiffService` para detectar borrados. Los comandos `compare` y `estimate` de la CLI son tareas de 016 (T065 y T066).
2. **019** (`documentation/specs/019-mapeo-a-destino-existente/`): mapeo a un destino existente (check opt-in en el paso de mapeo: la persona elige tablas y columnas del origen y del destino real, 1:1, con tipos sin pérdida y solo `append`, `upsert` y `truncate_and_load`). Va segunda porque reutiliza `ObjectPair` de 018; las plantillas y la CLI de 016 guardan y validan los pares (019 T028 y T029 pasaron a 016 T068 y T069). Necesita 004, 006, 007, 008 y la UI de 010 (ya cubiertas por las Etapas 3 a 6). ADR: `documentation/adr/0024-mapeo-a-destino-existente.md`. La 019 es la dueña del modo `existing`: con ella van **006 T019**, **007 T041**, la parte `existing` de **007 T038 y T039** y **008 T027**, junto a 019 T020 y T021, sin repetir trabajo.
3. **016** (`documentation/specs/016-cli-programacion-y-plantillas/`): CLI headless `dbmigrator-cli`, programación de corridas y plantillas de plan. Necesita un spike propio (que el binario arranque sin WebKitGTK y reutilice los *crates* propios de la app de `shell/app-crates/`). Implementa también las integraciones movidas (NC-016.15): `compare`, `estimate`, origen «desde plantilla» y pares de 019 en plantillas y CLI (T065 a T069). ADR: `documentation/adr/0020-cli-headless-y-aprobacion-desatendida.md`.
4. **017** (`documentation/specs/017-migracion-incremental/`): migración incremental solo lectura (carga inicial, deltas y corte). Usa el comparador de 018 y puede programarse y correr desde la CLI de 016. ADR: `documentation/adr/0021-migracion-incremental-solo-lectura.md` (y `0022-comparador-y-estimador.md`, de 018). Orden definitivo de la etapa: **018 → 019 → 016 → 017** (NC-016.15).

**Dependencias**: Etapas 5 y 6 cerradas (necesita 006, 007, 008, 009 y la UI). La CLI de 016 corre sobre `core` y los *crates* de la Etapa 1. Puede correr **en paralelo con las Etapas 7 a 10**. El modo `log` de 017 de cada motor se entrega cuando ya existe su motor (Etapas 7 a 10); el modo `watermark` no espera a nadie.

**Salida**: comparar una migración recién validada da cero diferencias y el comparador no escribe en ningún lado con usuarios solo lectura (018); con el check apagado el plan es idéntico al de siempre y con el modo de destino existente no se ejecuta ningún DDL de estructura sobre las tablas emparejadas, un par con pérdida de tipo se bloquea y un cambio en el destino entre la Revisión y el preflight da `PLAN_CHANGED` (019); la CLI corre un plan guardado en un servidor Linux sin entorno gráfico y devuelve los códigos de salida fijos, y una programación fuera de lo acordado nunca arranca (016); una cadena de sincronización llega al corte con validación completa L1/L2 sin crear ni alterar nada en el origen (017); todo con pruebas en `test-hardened` y la salida real de `make verify` en `documentation/PROGRESS.md`.

## Antes del primer release público

Pasos que hace una persona antes del primer tag de release. No bloquean las etapas de desarrollo.

- **Certificado Authenticode** (SSL.com OV/IV con firma en la nube eSigner, ≈ USD 309/año). Se carga en el environment `release-build`; a partir de ahí los builds salen firmados. Ver `documentation/ci-cd.md`, «Firma de los builds».
- **Cuenta de AWS con `infra/aws/`**: completar `backend.tf` y `terraform.tfvars` y correr `terraform apply` (`documentation/ci-cd.md`, «Puesta en marcha», punto 1).
- **Environments** `production` y `release-build`, reglas de `develop`, `master` y tags, y `CODEOWNERS` (reemplazar `@REEMPLAZAR-USUARIO`).
- **Verificar la firma** del instalador con el certificado real antes de publicar.

## Etapa 11: campaña final de pruebas y endurecimiento

Campaña final de la 001 (T047–T052, que solo corre con 002–010 **y 016–019** completas, más las tareas nuevas T055–T058). Depende también de la Etapa 12: el inventario, las propiedades, Stryker, la matriz de pruebas y la revisión OWASP cubren la CLI, la programación, las plantillas, el modo incremental, el comparador, el estimador y el mapeo a un destino existente:

- 001 T047–T052: inventario y tests de cada función con las 10 técnicas, propiedades, Stryker sobre todo `src/`, integración/contract/caos/E2E en Linux y Windows, corrección de defectos en el código, `TEST_MATRIX.md` sin huecos y `SPEC_COVERAGE.md`.
- 001 T055: matriz completa origen × destino de todos los motores en `test-hardened`.
- 001 T056: pruebas de carga contra los objetivos de rendimiento (NC-007.9) en el hardware de referencia.
- 001 T057: revisión OWASP ASVS 5.0 nivel 2 completa y pentest externo (lo contrata una persona).
- 001 T058: documentación para perfiles junior, semi senior y senior revisada por `doc-writer-arquitectura`.

**Salida**: cero hallazgos críticos o altos abiertos; publicación en el canal estable aprobada por la persona responsable.

## Dependencias entre etapas

La flecha `0 → 1` no frena el arranque de la Etapa 1 en Linux x64 (ver Etapa 0).

```
0 → 1 → 2 → 3 → 4 → 5 → 6 → 7
                    4 → 8 → 9 → 10
          (5 y 8 deben estar cerradas antes de 9)
5, 6 → 12   (018 → 019 → 016 → 017; en paralelo con 7–10; el modo `log` de 017 espera a su motor)
6, 7, 10, 12 → 11
```

La Etapa 8 depende del protocolo de la Etapa 3 y del Load Governor de la 007 (Etapa 4): arranca cuando cierra la 4 y puede correr en paralelo con las Etapas 5, 6 y 7 si hay capacidad. No se adelanta a la 4. Puede adelantarse a la 6 y la 7, salvo las dos partes que figuran en la Etapa 8.
