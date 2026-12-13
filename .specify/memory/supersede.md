# Índice de precedencia: texto fuente reemplazado o ajustado

> Ubicación única desde 2026-12-13 (antes estaba en la carpeta de la feature 012). Cubre todas las features, no solo la 012.

> **Regla de precedencia (enmienda de la constitución 1.2.0)**: el texto fuente conservado en los cinco archivos originales de `docs/` (`00-` a `04-`), `.specify/memory/anexos/` y `specs/*/{research,implementation-details,contracts,data-model}` **no se modifica**. Donde este índice lo marca «reemplazado» o «ajustado», prevalece lo indicado aquí y en el `spec.md` de la feature que figura en la fila (ADR-0002, ADR-0003). Todo lo que no figura en este índice sigue vigente.

| Texto fuente | Estado | Qué lo reemplaza |
|---|---|---|
| §2.1 stack: Electron 44.6.0, `electron-vite`, `electron-builder`, `@electron/fuses` | **Reemplazado** | Tauri 2.x (shell Rust), Angular CLI (`@angular/build`) para el renderer, bundler de Tauri; versiones a fijar en Fase 0 |
| §2.1/§2.3 «Node embebido en Electron» | **Reemplazado** | Binario Node 24.21.0 oficial, empaquetado como sidecar y lanzado por nosotros |
| §3.2 Linux «glibc ≥ 2.28 aprox., Ubuntu 20.04+» | **Reemplazado** (NC-012.1) | Mínimos determinados por WebKitGTK 4.1 y por el Node empaquetado |
| §4.1–4.2 capas y matriz (`main`, `preload`) | **Ajustado** | `preload` desaparece; `main` pasa a ser el sidecar `core` (TS); aparece `src-tauri/` (Rust, shell). Matriz en `plan.md` |
| §4.6 modelo de procesos | **Reemplazado** | Shell Rust ↔ `core` (Node) ↔ `engine` (Node) ↔ drivers Go (ver `plan.md`) |
| §5/§5.2 `electron.vite.config.ts`, `electron-builder.yml`, entradas `main/preload` | **Reemplazado** | `src-tauri/tauri.conf.json`, `angular.json`, entradas `core`, `engine`, workers |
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
| §9.2 paso 3, §15.6 backup; §9.x staging-swap | **Ajustado** (NC-007.6, NC-007.5) | Copia `_dbm_bak_*` + nativo opcional; reglas de staging-swap |
| §0 regla 18 «servicio central de autorización» | **Ajustado** (NC-001.9) | Puerto `OperationAuthorizer` |
| §6.5 valores canónicos y §8.1–8.2 tipos y matriz | **Ajustado** (NC-004.3, NC-004.4) | Nanosegundos; sin `nchar`/`nvarchar` canónicos; filas nuevas de la matriz |
| §9.6 codificación canónica y digests | **Ajustado** (NC-008.1 a NC-008.4) | HMAC por Run, digest nativo en *passthrough*, tipos nuevos, tablas sin PK |
| §22.6 parada de emergencia «revierte el lote en curso» | **Ajustado** (NC-009.1) | Aborta lo no confirmado; lotes en commit pueden quedar `commit_uncertain` |
| §22.4 `global_snapshot` recomendado para réplicas | **Reemplazado** (NC-004.7) | En réplica PostgreSQL, `per_chunk` por defecto |
| §16 estrategia de testing, §25 documentación | **Ampliado** (feature 015) | Pruebas adversariales por agente separado, perfil endurecido, todo en Docker, OWASP, comentarios en español, documentación por Haiku/Sonnet |
| §2.2 drivers y lenguajes | **Ajustado** (features 011 y 014) | Sidecars Go y Java; Rust solo en el shell |
| §1 lista de motores | **Ampliado** (feature 013) | Nube (v1.1); Db2, Informix, SAP ASE, Teradata, HANA, Firebird, Access, dBase/FoxPro, Excel (v2) |
| §1 MongoDB como motor soportado | **Reemplazado** (NC-004.6) | Fuera de v1 (v2) |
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
| §11.8.1 fases y pesos | **Ajustado** (NC-007.3) | `PhaseCode` de 11 valores |
| §18 orden de fases | **Ajustado** (NC-007.7, NC-007.10) | Producción antes que robustez/rollback; requisitos sin fase asignados |
| §9.11 rollback | **Ajustado** (NC-007.8) | Alcance (`mode`) separado de la estrategia |
| §2.2 y `specs/004-plugins-y-mapeo-de-tipos/plan.md`: drivers `mssql`/`tedious` y `mongodb` en Node | **Reemplazado** (NC-011.1, NC-004.6, NC-014.3) | Matriz de `specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md` |
| §2.2 Oracle por OCI (`godror`) | **Reemplazado** (NC-014.3) | Oracle 12.1+ en TS con `oracledb` Thin; anteriores a 12.1 en Java con `ojdbc8` |
| §0 regla 3, §28.1 «`npm run verify`» como único comando | **Ajustado** (feature 015) | `make verify` dentro de Docker es el paraguas; `npm run verify` queda como la parte TS/Angular |
| §17 CI genérico | **Ampliado** (feature 015) | Workflows en `.github/workflows/` y criterios en `docs/ci-cd.md` |
| §18 plan por fases con corte de MVP | **Reemplazado** (decisión del usuario, 2026-12-13) | Desarrollo completo por etapas en `ROADMAP.md`, con todos los motores y lenguajes |
| Todo lo demás (dominio, plugins, tipos, integridad, producción segura, UX, trazabilidad) | **Vigente** | — |
