# Índice de precedencia: texto fuente reemplazado o ajustado

> Ubicación única desde 2026-12-13 (antes estaba en la carpeta de la feature 012). Cubre todas las features, no solo la 012.

> **Orden de precedencia entre documentos** (constitución 1.8.1, ADR-0019), de mayor a menor: (1) este índice, en lo que marca como reemplazado o ajustado; (2) la constitución con todas sus enmiendas (Arts. I–XX): una enmienda siempre prevalece sobre un texto más viejo de un anexo; (3) los anexos A–E; (4) el `spec.md` de la feature; (5) el `plan.md`; (6) el `tasks.md`. `documentation/ESTADO-VIGENTE.md` es un resumen no normativo: si difiere, el resumen está mal y se corrige. Los comandos de Spec-kit aplican este índice antes de usar `research.md` o cualquier texto congelado.

> **Regla de precedencia (enmienda de la constitución 1.2.0)**: el texto fuente conservado en los cinco archivos originales de `documentation/` (`00-` a `04-`), `.specify/memory/anexos/` y `documentation/specs/*/{research,implementation-details,contracts,data-model}` **no se modifica**. Donde este índice lo marca «reemplazado» o «ajustado», prevalece lo indicado aquí y en el `spec.md` de la feature que figura en la fila (ADR-0002, ADR-0003). Todo lo que no figura en este índice sigue vigente.

| Texto fuente | Estado | Qué lo reemplaza |
|---|---|---|
| §2.1 stack: Electron 44.6.0, `electron-vite`, `electron-builder`, `@electron/fuses` | **Reemplazado** | Tauri 2.x (shell Rust), Angular CLI (`@angular/build`) para el renderer, bundler de Tauri; versiones a fijar en Fase 0 |
| §2.1/§2.3 «Node embebido en Electron» | **Reemplazado** | Binario Node 24.21.0 oficial, empaquetado como sidecar y lanzado por nosotros |
| §3.2 Linux «glibc ≥ 2.28 aprox., Ubuntu 20.04+» | **Reemplazado** (NC-012.1) | Mínimos determinados por WebKitGTK 4.1 y por el Node empaquetado |
| Textos congelados que dicen «glibc ≥ ~2.28 / Ubuntu 20.04, Debian 11, Fedora y Rocky 8» (001 FR-001 y US5 AC2 en su versión original, 011 `plan.md`) | **Reemplazado** (NC-012.1, tercera auditoría 2026-12-21, H-12) | «Linux con WebKitGTK 4.1: Ubuntu 22.04/24.04, Debian 12/13, Fedora vigente»; esas distros más viejas no traen WebKitGTK 4.1 |
| §4.1–4.2 capas y matriz (`main`, `preload`) | **Ajustado** | `preload` desaparece; `main` pasa a ser el sidecar `core` (TS); aparece `src/backend/shell/` (Rust, shell). Matriz en `plan.md` |
| §4.6 modelo de procesos | **Reemplazado** | Shell Rust ↔ `core` (Node) ↔ `engine` (Node) ↔ drivers Go (ver `plan.md`) |
| §5/§5.2 `electron.vite.config.ts`, `electron-builder.yml`, entradas `main/preload` | **Reemplazado** | `src/backend/shell/tauri.conf.json`, `angular.json`, entradas `core`, `engine`, workers |
| §10.1 hardening de Electron | **Reemplazado** | Tabla de equivalencias en `spec.md` (FR-004) |
| §10.2/§12.2 credenciales y protocolo por `MessagePort` | **Ajustado** | Misma regla (solo en `StartRun`/`ResumeRun`), transporte por tubería con mensajes enmarcados |
| §12.1 IPC con `preload` y `senderFrame.url` | **Reemplazado** | Comandos de Tauri + capacidades + relay validado (NC-012.5) |
| §10.9 `electron-updater` | **Reemplazado** (NC-012.7) | Updater de Tauri con firma (decidido; detalle en S6) |
| §10.3 `electron.safeStorage` | **Reemplazado** (NC-012.2) | Almacén de claves del SO desde el shell con contraseña maestra de respaldo (decidido) |
| `webContents.printToPDF` (reportes) | **Reemplazado** (NC-012.3) | Maquetación PDF en Rust como proceso hijo del shell (FR-015) |
| §15.4 supervisor/watchdog | **Ajustado** | Shell supervisa `core`; `core` supervisa `engine`; `engine` lanza y supervisa los drivers (contrato de la 011) |
| §16/§17 `ELECTRON_RUN_AS_NODE`, `electron-builder install-app-deps` | **Reemplazado** | Los tests nativos corren con Node normal 24.21.0 |
| `hardening-electron-y-cadena-de-suministro.md`, `build-empaquetado-ci.md`, `arquitectura-y-procesos.md` | **Parcialmente reemplazados** | Según las filas anteriores; el resto (cadena de suministro, SBOM, firma) sigue |
| §3.4 artefactos (NSIS/MSI/portable, AppImage/deb/rpm) | **Ajustado** | Lo que ofrezca el bundler de Tauri (por verificar en S1) |
| Referencias a React (§5, §16.1–16.2, §18 Fase 0, §25.1–25.2, §27.2, §28.3 #26, §28.4) | **Reemplazado** (NC-001.2) | Equivalentes Angular según NC-001.2 |
| §2.1 TypeScript 7.0.2 | **Reemplazado** (NC-001.4) | TypeScript 6.0.x (lo exige Angular 22); TS 7 solo opcional en paralelo |
| §29.3 y `sqlserver-2008-en-adelante.md`: SQL Server con `tedious`, NTLM de tedious, `authMethod` | **Reemplazado** (NC-011.1, NC-003.2) | Driver Go `go-mssqldb` para todas las versiones; `authMethod` con `windows_integrated` |
| §6.3/§4.7 máquina de estados | **Ajustado** (NC-007.1, NC-007.2) | Grafo completo en 007 |
| §7.1 `DialectPlugin` | **Ajustado** (NC-004.1) | Puertos opcionales nuevos |
| §17.2 matriz de CI con Node 20/22 | **Reemplazado** (NC-001.1) | Node 24.21.0 exacto |
| §23.3/§23.4 `batch` opcional | **Reemplazado** (NC-002.3) | Obligatorio con columnas de recuperación |
| 002 `data-model.md` (congelado): columnas `batch` como opcionales | **Reemplazado** (NC-002.3, tercera auditoría 2026-12-21, H-22) | Las columnas `batch` son obligatorias; el esquema de `trace.db` y su prueba las exigen |
| §9.2 paso 3, §15.6 backup; §9.x staging-swap | **Ajustado** (NC-007.6, NC-007.5) | Copia `_dbm_bak_*` + nativo opcional; reglas de staging-swap |
| §0 regla 18 «servicio central de autorización» | **Ajustado** (NC-001.9) | Puerto `OperationAuthorizer` |
| §6.5 valores canónicos y §8.1–8.2 tipos y matriz | **Ajustado** (NC-004.3, NC-004.4) | Nanosegundos; sin `nchar`/`nvarchar` canónicos; filas nuevas de la matriz |
| §9.6 codificación canónica y digests | **Ajustado** (NC-008.1 a NC-008.4) | HMAC por Run, digest nativo en *passthrough*, tipos nuevos, tablas sin PK |
| §22.6 parada de emergencia «revierte el lote en curso» | **Ajustado** (NC-009.1) | Aborta lo no confirmado; lotes en commit pueden quedar `commit_uncertain` |
| §22.4 `global_snapshot` recomendado para réplicas | **Reemplazado** (NC-004.7) | En réplica PostgreSQL, `per_chunk` por defecto |
| §16 estrategia de testing, §25 documentación | **Ampliado** (feature 015) | Pruebas adversariales por agente separado, perfil endurecido, todo en Docker, OWASP, comentarios en español, documentación por Haiku/Sonnet |
| §16 y §25: quién desarrolla, prueba y revisa (agentes de desarrollo) | **Ampliado** (015 FR-044, ADR-0028, pedido de Gerardo, 2026-12-26) | Orquestador Fable 5.1 y expertos Opus 5.5; `test-breaker` Opus 5.5 y `code-reviewer` Fable 5.1 |
| §9.5 camino caliente (007 `implementation-details/fases-pipeline-y-rendimiento.md`, congelado) y §25 Clean Code (Anexo D) | **Ampliado** (015 FR-045, ADR-0029, pedido de Gerardo, 2026-12-26) | §9.5 sigue vigente. Se suma la menor complejidad algorítmica en todos los lenguajes y SQL, su declaración en la documentación y sus controles (T036) |
| §2.2 drivers y lenguajes | **Ajustado** (features 011 y 014) | Sidecars Go y Java; Rust solo en el shell |
| §1 lista de motores | **Ampliado** (feature 013) | Nube (v1.1); Db2, Informix, SAP ASE, Teradata, HANA, Firebird, Access, dBase/FoxPro, Excel (v2) |
| §1 MongoDB como motor soportado | **Reemplazado** (NC-004.6; ajustado por decisión del usuario, 2026-12-13) | Obligatorio en la Etapa 10 de `documentation/ROADMAP.md` (tareas MongoDB de 013); las etiquetas v1/v2 quedan como hitos internos |
| §2.1 `@angular/localize`; §5/§27.6 `es.json`/`en.json` | **Reemplazado** (NC-010.4, NC-010.2) | Catálogos JSON ICU compartidos (Transloco + `intl-messageformat`); solo `es-AR` en v1 |
| §27.2 `@tabler/icons-react`, `@mantine/charts` | **Reemplazado** (NC-010.1) | Material Symbols y Apache ECharts (`ngx-echarts`) |
| §28.3 #27 regla `no-literal-string` | **Reemplazado** (NC-001.6) | Regla propia `dbm/no-literal-text` |
| §10.1 CSP `style-src 'unsafe-inline'` | **Ajustado** (NC-001.7) | *Nonce* de Angular; `unsafe-inline` solo para estilos y solo si S4 lo exige |
| §9.9, §11.7, §27.7 confirmación tipada | **Reemplazado** (NC-003.1) | Nombre de la base destino; + mantener 3 s si es producción y destructiva |
| §12.1 contrato IPC (`run:start`, canales de Resultados, `plan:confirm`) | **Ajustado** (NC-006.4, NC-002.9) | Canales nuevos y `confirmationId` |
| §11.6 `MigrationOptions` | **Ajustado** (NC-006.3) | `autoResume`, `respectMaintenanceWindows` |
| §4.2 matriz (lista de infraestructura de `engine-host`, `DriverTransport`) | **Ajustado** (NC-001.8, NC-011.3) | Lista cerrada y arista nueva |
| §5 directorio `plugins/` (MariaDB) | **Ajustado** (NC-004.9) | MariaDB dentro de `plugins/mysql` |
| §29.1 tabla de ciclo de vida de SQL Server | **Ajustado** (NC-005.1) | 2016 fuera de soporte; insignia calculada por fecha |
| §2.1 `electron-vite` + Vite | **Reemplazado** (NC-001.3) | `@angular/build` para el renderer; esbuild para `core`, `engine-host` y workers |
| §23.3 DDL del TraceStore (tipo de `created_by`, orden de creación, `fidelity`, tablas nuevas) | **Ajustado** (NC-002.1, 002.2, 002.5, 002.6, 002.7) | Según esas aclaraciones resueltas |
| §14 App DB | **Ajustado** (NC-006.5) | Tabla `preset` |
| §7.1 `DialectManifest` y *capability* `consistency` | **Ajustado** (NC-004.2, NC-004.8) | `settings` agregado; correspondencia entre *capability* y `consistency.mode` |
| §11.8.1 fases y pesos | **Ajustado** (NC-007.3) | `PhaseCode` de 12 valores |
| §18 orden de fases | **Ajustado** (NC-007.7, NC-007.10) | Producción antes que robustez/rollback; requisitos sin fase asignados |
| §9.11 rollback | **Ajustado** (NC-007.8) | Alcance (`mode`) separado de la estrategia |
| §2.2 y `documentation/specs/004-plugins-y-mapeo-de-tipos/plan.md`: drivers `mssql`/`tedious` y `mongodb` en Node | **Reemplazado** (NC-011.1, NC-004.6, NC-014.3) | Matriz de `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md` |
| §2.2 Oracle por OCI (`godror`) | **Reemplazado** (NC-014.3) | Oracle 12.1+ en TS con `oracledb` Thin; anteriores a 12.1 en Java con `ojdbc8` |
| §0 regla 3, §28.1 «`npm run verify`» como único comando | **Ajustado** (feature 015) | `make verify` dentro de Docker es el paraguas; `npm run verify` queda como la parte TS/Angular |
| §17 CI genérico | **Ampliado** (feature 015) | Workflows en `.github/workflows/` y criterios en `documentation/ci-cd.md` |
| §18 plan por fases con corte de MVP | **Reemplazado** (decisión del usuario, 2026-12-13) | Desarrollo completo por etapas en `documentation/ROADMAP.md`, con todos los motores y lenguajes |
| §5 y `documentation/` original: `documentation/ARCHITECTURE.md` (también en 001 FR-026 y T009) | **Reemplazado** (015 FR-023) | `documentation/arquitectura.md` (diagramas C4) |
| §5 `src/backend/main/windows.ts`, §10.1 `render-process-gone`, `app://` servido por `main` | **Reemplazado** (NC-012.5, 012 FR-004) | La ventana, el protocolo propio y la recreación del WebView son del shell Rust (`src/backend/shell/`); `core` solo reenvía el último *snapshot* del Run por el relay |
| §5 `src/backend/infrastructure/secrets/SafeStorageVault` (y su mención en 003 `plan.md`) | **Reemplazado** (NC-012.2) | `ShellKeystoreVault` (clave maestra custodiada por el shell en el almacén del SO, entregada a `core` una vez por sesión) más `MasterPasswordVault` de respaldo |
| §29.2 / §5 estructura interna de `plugins/mssql` con `connection/` y `reader/` (y `sqlserver-2008-en-adelante.md` en lo que implica código TS de conexión) | **Reemplazado** (NC-011.1) | `src/backend/plugins/mssql` solo contiene dialecto y mapeo; conexión, TLS, TDS, NTLM, lector y carga masiva en `src/backend/drivers/go/mssql/` (011 T014–T017 y T030) |
| ANALISIS-DE-BRECHAS 1.4 y §2.2 (OCI/Instant Client): «Oracle Instant Client» en `THIRD-PARTY-NOTICES` | **Reemplazado** (NC-014.3, NC-001.13) | Sin Instant Client (`oracledb` Thin es TypeScript puro); se declaran el runtime Java de `jlink` y los *jars* que aporta el usuario |
| §18 «Fase 15» y «Fases 1–5 y 15» como referencia de fases de la feature 001 | **Ajustado** | Numeración real de `documentation/specs/001-fundacion-plataforma/tasks.md` (Fase 10 = campaña final, Etapa 11 de `documentation/ROADMAP.md`); la «Fase 15» original solo se cita como origen |
| 011 `spec.md` NC-011.5 («`go-ora` para el resto») y 011 `research.md` (candidatos Oracle `godror`, `xo/oracle`, `go-ora`, `rust-oracle`) | **Reemplazado** (NC-014.3) | Oracle 12.1+ en TS con `oracledb` Thin; anterior a 12.1 en Java con `ojdbc8`; sin `go-ora` ni OCI |
| 011 `research.md` «Go ≥ 1.25» | **Ajustado** (NC-014.5, 011 `plan.md`) | Go 1.27.x; versión exacta fijada en `src/backend/drivers/go/go.mod` y `toolchain` en la Etapa 0 (011 T003) |
| 013 `spec.md` NC-013.7 («MongoDB … según demanda») | **Reemplazado** (decisión del usuario, 2026-12-13) | MongoDB obligatorio en la Etapa 10 de `documentation/ROADMAP.md` |
| 011 `tasks.md` T002 (spike Oracle en Go) y T021 (excepción de Rust); «Go o Rust» en 011 | **Reemplazado** (NC-014.3, NC-014.5, Art. XII) | T002 y T021 retiradas con el ID conservado; segundo lenguaje de drivers: Java |
| 011 `tasks.md` T006/T009 condicionales a NC-011.3/NC-011.4 | **Ajustado** | Incondicionales: ambas aclaraciones están resueltas |
| §1 lista de motores con etiquetas v1.1/v2 | **Ajustado** (`documentation/ROADMAP.md`) | Etapas 7 a 10; v1.0–v2.2 son hitos internos de publicación |
| Anexo B «`npm run db:up`» (Compose desde el host con `docker/docker-compose.test.yml`) | **Reemplazado** (Art. XV, 015 FR-014, T002) | `make db-up` dentro de Docker con `docker/compose.yaml` |
| Rutas de documentación en el texto fuente y en los archivos congelados: `docs/…`, `specs/…`, `PROGRESS.md`, `DECISIONS.md`, `handoff.md`, `ROADMAP.md`, `ESTADO-VIGENTE.md`, `REVISION.md`, `ANALISIS-DE-BRECHAS.md` en la raíz | **Ajustado** (pedido de Gerardo, 2026-12-19) | Toda la documentación vive en `documentation/`: `docs/X` pasa a `documentation/X`, `specs/NNN-*/` a `documentation/specs/NNN-*/` y los archivos de la raíz a `documentation/<archivo>.md`. Quedan en su lugar `CLAUDE.md`, `README.md` (portada de GitHub) y las carpetas de herramientas (`.specify/`, `.claude/`, `.github/`) |
| Rutas de código del texto fuente congelado (§5, `contracts/`, `implementation-details/`, `data-model.md`): `src/renderer/…`, `src/{domain,application,infrastructure,plugins,engine-host,main,shared}/…`, `src-tauri/`, `drivers/` | **Ajustado** (001 FR-007a, pedido de Gerardo, 2026-12-19) | `src/renderer/` pasa a `src/frontend/`; las capas TS pasan a `src/backend/<capa>/`; `src-tauri/` pasa a `src/backend/shell/`; `drivers/` pasa a `src/backend/drivers/`. La matriz de imports de §4.2 no cambia |
| §5 `implementation-details/estructura-del-repositorio.md` (congelado): estructura de carpetas del código | **Ampliado** (ADR-0023, constitución 1.10.0, pedido de Gerardo, 2026-12-19) | La estructura suma `src/backend/lib/` (TS), `src/backend/drivers/go/internal/lib/`, `src/backend/drivers/jvm/lib/` y `src/backend/shell/crates/` para los módulos genéricos y agnósticos del backend; la matriz de imports de §4.2 suma la fila de `lib` (no importa ninguna capa; no la importan `domain` ni `renderer`) |
| `documentation/specs/001-fundacion-plataforma/research.md`: versiones de herramientas (Electron 44.6.0, TypeScript 7.0.2, Go 1.27.x sin número exacto) | **Reemplazado** (ADR-0002, NC-001.4, ADR-0019, pedido de Gerardo, 2026-12-19) | Las versiones exactas son las de `docker/dev/tools.lock` (con *hashes*), este índice y los ADR aceptados: Tauri 2 en lugar de Electron (ADR-0002), TypeScript 6.0.x (NC-001.4) y Go 1.27.5 (`tools.lock`; antes estaba en 1.26.12, que contradecía la spec). `research.md` es histórico |
| `documentation/specs/011-drivers-nativos-go-rust/`: el nombre de la carpeta («go-rust») | **Ajustado** (Art. XII, NC-014.5) | Nombre histórico: no se renombra para no romper enlaces. Los drivers son Go y Java; Rust no se usa para drivers |
| 007 `implementation-details/recuperacion-idempotencia-y-rollback.md` §9.10: «tabla de control del destino» | **Reemplazado** (NC-007.12, NC-007.16, Gerardo, 2026-12-19) | Ledger `_dbm_batch_ledger` (nombre corregido por NC-007.16; antes `dbm_batch_ledger`), definido en NC-007.12 |
| 004 `contracts/puertos-del-plugin-de-dialecto.md` (congelado): `DialectCapabilities` | **Ajustado** (NC-004.11, reauditoría 2026-12-19) | Suma `transactionalWrites: 'per_batch' \| 'none'` (por tabla donde el motor lo decida) y `supportsLedger: boolean`; el `BatchReconciler` elige por ellas |
| 007 `implementation-details/recuperacion-idempotencia-y-rollback.md` y §9.10 (congelado): estados de lote y de la máquina de NC-007.1 | **Ajustado** (NC-002.12, NC-007.14, reauditoría 2026-12-19) | Estado de lote `partial`; transición `cancelling → commit_uncertain`; sin reanudación automática de `commit_uncertain`, `recovery_required` ni `manual_intervention_required` |
| 011 `contracts/driver-protocol.md` (vigente, no congelado) y §9.10: escritura de lote y ledger | **Ajustado** (NC-011.7, reauditoría 2026-12-19) | `WriteBatch` y `CopyChunk` llevan `batch{…}` y `ledger_write`; mensaje `CommitState` por lote |
| 008 §9.6 (congelado): clave de los digests y reglas de redondeo, `timestamptz`, Oracle `''`, fechas cero, `inf`/`nan`, `CHAR` | **Ajustado** (NC-008.6, NC-008.7, reauditoría 2026-12-19) | Dos claves (instalación y por Run, cifrada en el vault); reglas nuevas en `documentation/CANONICAL_ENCODING.md` |
| 008 `implementation-details/` §9.6: «decimales con escala del tipo destino» y «fecha/hora ISO-8601 UTC» | **Reemplazado** (NC-008.5, Gerardo, 2026-12-19) | Decimal exacto sin redondeo; fecha/hora *naive* sin convertir; etiqueta de ancho para `float` y `-0` → `+0`; XML con Canonical XML 1.1 (`documentation/CANONICAL_ENCODING.md`) |
| 008 `spec.md` NC-008.3: regla de tipo `unknown` | **Reemplazado** (NC-008.5) | Un tipo desconocido bloquea la Revisión |
| 009 `spec.md` NC-009.1: «hasta agotar el plazo» de la parada de emergencia | **Reemplazado** (NC-009.6, Gerardo, 2026-12-19) | Plazo total de 10 s y `EMERGENCY_COMMIT_WAIT_MS=5000` (rango 1000–8000) |
| 011 `research.md` (línea 74): cita el *fork* `ikeboy003/pgx` | **Reemplazado** | El módulo es `github.com/jackc/pgx/v5`. `xo/oracle` queda retirado como candidato (NC-014.3) |
| §1.4 fuera de alcance (v1): CDC/replicación continua y ejecución headless | **Ampliado** (pedido de Gerardo, 2026-12-19) | Features 016 (CLI headless) y 017 (migración incremental solo lectura; sin replicación continua en tiempo real ni modo log de PostgreSQL) |
| 006 FR-003 e Historia 2 (el destino se calcula desde el origen y se renombra con texto libre validado) | **Ampliado** (pedido de Gerardo, 2026-12-19) | Feature 019: con el check opt-in «Mapear a un destino existente», el destino se elige entre los objetos reales (tablas y columnas, 1:1), solo con tipos sin pérdida y con las estrategias `append`, `upsert` y `truncate_and_load`. Sin el check, 006 sigue igual. Enmiendas escritas el 2026-12-19: NC-006.7 y NC-006.8 (006), NC-007.13 y NC-007.17 (007), NC-008.8 (008); 019 T003 queda hecha |
| §4.2 matriz de dependencias: `lib` no aparecía en la matriz | **Ajustado** (constitución 1.10.1, ADR-0023/ADR-0025) | Fila `lib`: `application`, `infrastructure`, `plugins`, `engine-host` y `main` pueden importar `lib`; `domain`, `renderer` y `shared` no; `lib` no importa nada de la app |
| Ubicación de los crates Rust propios de la app (ADR-0023 y 1.10.0 los ponían en `src/backend/shell/crates/`) | **Ajustado** (1.10.1) | Crates propios de la app en `src/backend/shell/app-crates/<crate>/`; `src/backend/shell/crates/` solo para módulos genéricos |
| Todo lo demás (dominio, plugins, tipos, integridad, producción segura, UX, trazabilidad) | **Vigente** | — |
