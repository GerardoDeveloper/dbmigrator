# Registro de revisión (2026-12-12)

Revisión de los archivos **redactados a mano** (constitución, `CLAUDE.md`, y `spec.md`/`plan.md`/`quickstart.md`/`tasks.md` por feature) contra el spec original v5.1.0. El texto fuente conservado en `documentation/`, `.specify/memory/anexos/` y `documentation/specs/*/{research,data-model,contracts,implementation-details}` **no se tocó**.

Criterio: corregir lo que *yo* escribí mal (citas de sección erróneas, contenido inventado, rutas que no existen en §5, omisiones). Las inconsistencias del propio original siguen como `[NEEDS CLARIFICATION]`.

## Contenido inventado o contradictorio con el original (corregido)

| Archivo | Problema | Corrección |
|---|---|---|
| 009 | Modos de consistencia `snapshot\|replica\|frozen_source\|best_effort` inventados | Los reales: `global_snapshot`, `flashback_scn`, `per_chunk`, `database_snapshot`, `frozen_source` (§22.4, §11.6) |
| 009 | «Lectura desde réplica» como modo | Es una práctica recomendada (§22.3) |
| 009 | Parada de emergencia con frase tipada / «comando nuevo» | Un solo clic (§22.6, §27.7); `emergencyStop` ya está en `MigrationEngine` (§9.1) |
| 008 | Tabla de niveles de integridad incorrecta | Reescrita con L0–L7 de §9.6 |
| 003 | «Confiar tras mostrar la huella» (TLS), KDF «argon2id o scrypt» | TLS: degradar solo con confirmación, badge rojo, CA propia; SSH: TOFU con `ssh2`. KDF fijo: `scrypt` N=2^17, r=8, p=1, AES-256-GCM |
| 005 | Keyset con `ROW_NUMBER` | `TOP (@n)`; `FOR XML PATH` solo en introspección |
| 005 | Plugin `sqlserver` | `mssql` (driver `tedious`) |
| 005 | NTLM ausente, TLS heredado sin condiciones | NTLM soportado; modo heredado exige no-producción o túnel SSH/VPN, «Zona de riesgo» e insignia «Cifrado obsoleto» |
| 006 | Estados de objetos programáticos `migrable…` | Los 6 de `SchemaObjectStatus` (§9.13) |
| 007 | Tabla temporal `_dbm_new_*` | `_dbm_stage_<tabla>` / `_dbm_old_<tabla>` |
| 010 | WCAG 2.1; inglés «completo» | WCAG 2.2 AA; inglés «preparado» |
| Constitución | «Lectura desde réplica» como default; flecha de dependencias imprecisa | Corregidos según §22.3 y la matriz de §4.2 |

## Citas de sección corregidas
003 (TLS §10.4, vault §10.3, test de conexión §11.2), 004 (§16.3, §1.2), 005 (§29.3, §29.5, §29.9), 007 (§9.3/§22.2/§9.7/§9.11), 010 (§27.4, §27.6, §27.8).

## Omisiones agregadas
- 003: auto-lock de 15 min, «No guardar contraseña», etapas de `profiles:test`, `SourceWriteForbiddenError`, exportación de perfiles.
- 005: SQL Server como destino (§29.7), RDS PostgreSQL (§29.8), opciones de sesión y `TEXTSIZE` (§29.4), snapshot de base (§29.5).
- 007: preflight, dry-run, `plan:measureSpeed`, supervisor/watchdog (§15.4; también en 001).
- 009: checklist de producción, ventanas con reanudación automática, `frozen_source`.
- 004: `FR-010` (contenido de la suite de contract tests, §16.3).
- 010: confirmaciones (§27.7), rendimiento percibido (§27.9), criterio de 10 minutos (§27.10).

## Rutas alineadas con §5
`connections/`, `object-selection/`, `renderer/i18n/`, `renderer/shared-ui/`, `renderer/app/theme.ts`, `application/pipeline`, `application/policies`, `application/preflight`, `use-cases/profiles`, `ConfirmPlan`/`ValidatePlan`/`PreviewPlan`, `plugins/mssql`. Lo que §5 no lista está marcado «(propuesto)».

## Aclaraciones pendientes (62 → 70)
- **Reescritas** (el original ya definía parte): NC-003.1, 003.3, 005.1–005.4, 006.1, 006.4–006.6, 007.9, 009.x.
- **Eliminada**: NC-005.4 original (era débil; §29.10 lista esas excepciones).
- **Nuevas**: NC-004.8 (enum de consistencia en capabilities vs §11.6), NC-004.9 (MariaDB sin directorio en §5), NC-008.1–008.4, NC-009.4–009.5, NC-010.4 (`@angular/localize` vs `es.json`), NC-003.2/003.4/003.5 reordenadas.

La lista consolidada está en `README.md`.

## Pendiente de tu revisión
- NC-001.1 (Node `[20,22]` vs 24 obligatorio) y NC-009.1 (parada de emergencia vs `commit_uncertain`) son las de mayor riesgo; conviene resolverlas primero.
- No verifiqué en línea las afirmaciones de librerías (por ejemplo la regla `no-literal-string`, compatibilidad de TypeScript 7); siguen como NC.

---

# Ampliación (2026-12-12): feature 011 — drivers nativos Go/Rust y documentación por función

**No proviene del spec original.** Se añadió a pedido del usuario; el texto fuente conservado no se tocó.

- **Nueva feature** `documentation/specs/011-drivers-nativos-go-rust/`: investigación de drivers por motor (`research.md`), marco de decisión TS/Go/Rust con gates y puntaje (`decision-framework.md`), propuesta de protocolo para sidecars (`contracts/driver-protocol.md`), estándar de documentación por función (`documentation-standard.md`), revisión de arquitectura (`architecture-review.md`), más `spec.md`, `plan.md`, `tasks.md`, `quickstart.md`.
- **Constitución 1.1.0**: Art. IX (documentación obligatoria en cada función) y Art. XII (drivers políglotas con ADR). Falta registrar el ADR de enmienda en `documentation/DECISIONS.md` cuando exista el repositorio.
- **`CLAUDE.md`**: dos reglas nuevas (documentación, drivers).
- **001** (FR-006) y **004** (NC-004.10, nota en `plan.md`): enlace a la feature 011.
- **Nuevas aclaraciones**: NC-011.1 a NC-011.6 y NC-004.10 (total 77).
- **Límite de la investigación**: solo búsqueda web; no se ejecutó ningún driver. Los mínimos de `go-mssqldb` y de `node-oracledb` Thin, SQLite y el rendimiento quedaron **sin verificar** (ver `research.md` §7). Los spikes T001–T003 existen para cerrarlos.

---

# Ampliación (2026-12-12): feature 012 — Electron sustituido por Tauri 2 + sidecar Node

**Decisión del usuario («opción 1»)**: el shell pasa a ser Tauri 2 (Rust, mínimo); la lógica TypeScript se conserva en sidecars Node 24 (`core` y `engine`); los drivers legacy van en sidecars Go (feature 011).

- **Nueva feature** `documentation/specs/012-shell-tauri-y-sidecar-node/`: `research.md`, `spec.md` (tabla de equivalencias del hardening de §10.1), `plan.md` (modelo de procesos y ajuste de la matriz §4.2), `tasks.md` (spikes S1–S7 antes de implementar), `quickstart.md`, `adr-0002-shell-tauri.md` y **`supersede.md`** (índice de texto fuente reemplazado).
- **El texto fuente no se editó.** Lo que lo contradice queda reemplazado por el índice `supersede.md`; la constitución (1.2.0) y `CLAUDE.md` establecen esa precedencia.
- **Archivos redactados a mano actualizados**: constitución, `CLAUDE.md`, 001 (spec, plan, tasks, quickstart), 002 (spec, plan, tasks: PDF), 003 (spec, plan, tasks: vault), 011 (R-1, T001, NC-011.6).
- **Aclaraciones**: NC-012.1 a NC-012.8, **resueltas el 2026-12-12**: Linux (Ubuntu 22.04/24.04, Debian 12/13, Fedora); clave maestra en almacén del SO + contraseña de respaldo; PDF en Rust; hash + firma para sidecars; un comando Tauri tipado por canal; tuberías con `engine` aparte; updater de Tauri con firma; línea base Safari 16.
- **Sin equivalente confirmado** (se resuelven en spikes): PDF de reportes, almacén de claves del SO, auto-actualización, *fuses*/integridad de sidecars, relay IPC, procesos huérfanos, Angular 22 sobre WebKitGTK antiguo.
- **Límite**: nada de esto se construyó ni se probó; son decisiones de diseño apoyadas en documentación y en issues públicos.

## Revisión de las decisiones de la 012 (2026-12-12)

- **NC-012.8 corregida**: el dato «Ubuntu 22.04 = WebKitGTK 2.36 (Safari 16)» era la versión de lanzamiento; la distro recibe WebKitGTK nuevo por seguridad (2.48.x en 2025). Además Angular 22 no soporta Safari 16. La línea base pasa a ser el conjunto de navegadores de Angular 22, con chequeo al arrancar (SC-005).
- **NC-012.1 cerrada**: Node 24 oficial pide glibc ≥ 2.28; las cinco distros lo cumplen.
- **Windows unificado**: 10 1809+/11 y Server 2016+ (x64), ARM64 en 10+/11 (Node *Tier 2*). Antes 012 decía «22H2» y la constitución «1809+».
- **Integridad (FR-014)**: el hash solo del binario Node dejaba sin proteger `core.js`/`engine.js` y `better_sqlite3.node`; ahora un manifiesto cubre todo lo que se ejecuta o carga, con modelo de amenaza y firma por plataforma.
- **Tuberías (FR-005)**: `stdout` reservado al protocolo, marca y tamaño de trama, lectura continua de `stderr`.
- **Procesos huérfanos (FR-008)**: `PR_SET_PDEATHSIG` no alcanza a los nietos; regla común «cerrar `stdin` ⇒ terminar».
- **PDF en Rust (FR-015)**: corre como proceso hijo del shell para que un fallo no mate un Run; mismo esquema JSON que el HTML y tests *golden*.
- **Updater (FR-016)**: nunca con un Run activo; clave de firma con respaldo.
- **Eventos core→UI (FR-013)**: faltaban (progreso); tipados y generados como los comandos.
- **Quién lanza a quién**: `engine` lanza los drivers (contrato de la 011); el plan decía `core`.
- **Codegen TS→Rust**: los esquemas de IPC solo con construcciones exportables a JSON Schema.

## Asignación de lenguajes por fortaleza y análisis de brechas (2026-12-12)

- **Constitución 1.3.0**, Art. XII: Angular solo UI; Node/TS decide y orquesta; Go ejecuta E/S legacy, bombeo directo, sondeo y túnel SSH; Rust shell, SO, claves, updater y PDF. Matriz y motivos en `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`.
- **011**: protocolo con `CopyChunk` (bombeo directo con plan de conversión declarativo de conjunto cerrado y *digest* L1 en Go) y `Probe`; FR-012 a FR-015; tareas T024–T030; regla de bombeo para pasar un destino (p. ej. PostgreSQL) a Go solo con ganancia medida.
- **003**: túnel SSH y probador en el proceso que abre la conexión. **008**: segunda implementación de la codificación canónica atada por vectores dorados. **010**: Angular solo presenta. **012**: diagrama actualizado.
- **Nuevo** `documentation/ANALISIS-DE-BRECHAS.md`: 5 brechas N0, 5 N1, 5 N2 y 6 opcionales N3.

## Brechas N1 y N2 incorporadas (2026-12-12)

- Nuevos requisitos: 001 FR-027/028, 003 FR-014, 004 FR-011, 006 FR-010, 007 FR-014/015/016, 009 FR-012, 010 FR-010, 012 FR-017. Tareas nuevas en esas features y en 011 (T026 apunta a `tests/golden/`).
- Nuevas aclaraciones: **NC-001.13** (licencia de la app y licencias permitidas) y **NC-007.11** (metas de rendimiento de la ruta legacy), ambas con propuesta.
- Corrección del propio análisis: la brecha 1.5 era parcial; §9.8 ya fijaba metas para PG→PG.
- Detalle y mapa brecha → requisito en `documentation/ANALISIS-DE-BRECHAS.md`.

## Aclaraciones resueltas sin decisión del usuario (2026-12-12)

- **19 resueltas** por ser errores del texto con respuesta obvia: NC-001.2, 001.3, 001.5, 001.10, 002.1, 002.2, 002.5, 002.6, 002.7, 002.8, 003.4, 004.2, 004.8, 006.2, 006.5, 007.3, 007.7, 007.8, 007.10. Cada una dice su resolución en el `spec.md` de su feature; los cambios al texto fuente quedan indexados en `supersede.md`.
- **5 duplicadas** cerradas y apuntando a la que decide: 005.4 → 003.2, 009.5 → 003.1, 009.3 → 006.3, 009.4 → 004.7, 010.3 → 001.6.
- **NC-001.11** cerrada (resuelta por NC-012.1). Quedan **54** abiertas.
- Correcciones: el índice `supersede.md` decía que `core` supervisa a los drivers (es `engine`); la brecha 1.2 ya tenía una huella en el Preflight de §9.2 (007 FR-015 ahora lo dice).

## Ronda de aclaraciones 1 (2026-12-12)

- **NC-001.4** (verificada en fuentes): TypeScript 7.0 no sirve con Angular 22, que exige `>=6.0.0 <6.1.0`, porque 7.0 no tiene API programática. Se fija TypeScript 6.0.x; TS 7 solo opcional en paralelo.
- **NC-003.2**: autenticación integrada de Windows en v1, completa, vía Go (`windows_integrated`, `kerberos`, `ntlm`).
- **NC-011.1**: SQL Server entero (todas las versiones) al sidecar Go; el resto según gates.
- **NC-007.1** y, derivada, **NC-007.2**: grafo completo de la máquina de estados; «terminal» = sin trabajo en curso.
- **NC-004.1**: nueve puertos opcionales nuevos en `DialectPlugin`.
- Consecuencias: nota en NC-005.2 (los certificados SHA-1 ahora son un problema de Go), filas nuevas en `supersede.md`, marco de decisión de la 011 actualizado (y corregida su fila de Rust, que contradecía la asignación de lenguajes). Quedan **48** abiertas.

## Ronda de aclaraciones 2 (2026-12-12)

- Resueltas por el propio spec: **NC-001.1** (CI con Node 24.21.0), **NC-002.3** (`batch` obligatorio con columnas de recuperación), **NC-002.4** (códigos de fase y de chunk).
- Decididas por el usuario: **NC-001.9** (puertos de aplicación + `OperationAuthorizer`), **NC-007.5** (reglas de staging-swap), **NC-007.6** (copia en la misma base + respaldo nativo opcional), **NC-011.6** (mantenimiento por agentes de IA).
- Consecuencia de NC-011.6: la constitución deja de exigir «responsable nombrado»; lo reemplazan guía para agentes por lenguaje, toolchain fijado y gates de CI. Las claves de firma y la aprobación de releases quedan en una persona. Tareas T031–T032 en 011.
- Quedan **41** abiertas.

## Ronda de aclaraciones 3 — datos e integridad (2026-12-12)

- **NC-008.1**: el modelo de amenaza incluye manipulación intencional del destino; el hash de fila pasa a HMAC-SHA256 con clave secreta por Run (el hash del servidor queda marcado «solo errores accidentales»).
- **NC-008.2**: en *passthrough*, L1 con digest nativo y L2 con hash del servidor o relectura.
- **NC-008.3**: reglas de codificación para boolean, uuid, xml, enum, array, interval, geometry, unknown y números en JSON.
- **NC-008.4**: tablas sin PK validadas por cubos sobre la fila completa, con multiconjuntos para localizar diferencias.
- **NC-004.3**: sin `nchar`/`nvarchar` canónicos; matriz completada.
- **NC-004.4**: fecha/hora canónica en nanosegundos.
- Consecuencias: el protocolo de la 011 lleva la clave del Run en `digest_spec`; filas nuevas en `supersede.md`. Quedan **35** abiertas.

## Ronda de aclaraciones 4 — producción (2026-12-12)

- **NC-009.1** (derivada de §9.10): la parada de emergencia aborta lo no confirmado; los lotes con `COMMIT` enviado sin respuesta quedan `commit_uncertain`.
- **NC-009.2**: `frozen_source` = confirmación + verificación técnica de mejor esfuerzo (conteos y marcadores de cambio del motor).
- **NC-004.7**: en réplica PostgreSQL, `per_chunk` por defecto; `global_snapshot` solo con *delay* suficiente.
- **NC-007.9**: hardware de referencia de dos máquinas con red de 1 Gbps. **NC-007.11**: metas provisorias aceptadas.
- Quedan **30** abiertas.

## Ronda 5 — las 30 restantes con la opción recomendada (2026-12-12)

- Por pedido del usuario se aplicó la opción recomendada a las 30 aclaraciones que quedaban. Cada una dice «RESUELTO 2026-12-12 (opción recomendada)» y su resolución en el `spec.md` de su feature; los cambios al texto original quedan en `supersede.md`.
- Verificado en fuentes antes de decidir: Vitest es el *runner* por defecto de Angular desde la 21 (NC-001.12); Go rechaza certificados SHA-1 y retiró `x509sha1` en 1.24 (NC-005.2); Angular aplica *nonce* a sus estilos con `CSP_NONCE` (NC-001.7, a confirmar con Material en S4).
- Decisiones de producto tomadas por defecto y reversibles: licencia propietaria hasta decidir publicarla (NC-001.13); MongoDB fuera de v1 (NC-004.6); no redistribuir Oracle Instant Client (NC-011.5).
- Consecuencias: `PhaseCode` pasa a 12 (se agrega `programmable_objects`); comentarios de código en inglés; S4 de 012 verifica el *nonce* de la CSP.
- **Quedan 0 aclaraciones abiertas.** Siguen pendientes los spikes (012 S1–S7, 011 T001/T006/T024) y que una persona provea el equipo de pruebas y custodie las claves.

## Ampliación: feature 013 — motores ampliados (2026-12-12)

- Pedido del usuario: sumar los motores que soportan las herramientas de la industria. Nueva feature `documentation/specs/013-motores-ampliados/` (research, spec, plan, tasks, quickstart), alcance posterior a v1: nube en v1.1 (perfiles de servicio sobre los plugins existentes, autenticación IAM y Entra ID); Db2/Informix, SAP ASE, Firebird, SAP HANA, Teradata, Access, dBase/FoxPro y Excel en v2.
- Hallazgos que condicionan el diseño: el driver Go puro oficial de SAP ASE está archivado desde 2025; los drivers oficiales de Db2 (Node y Go) dependen del cliente nativo de IBM y el de Go exige cgo; `go-hdb` (HANA) y `firebirdsql` son Go puro; `mdb-reader` (Access) es solo lectura; el driver oficial de Teradata tiene licencia propia.
- **7 aclaraciones nuevas** (NC-013.1 a NC-013.7), cada una con propuesta recomendada. La más importante: NC-013.2 (binario Go nativo opcional, requiere enmendar el Art. XII).
- **2026-12-12**: NC-013.1 a NC-013.7 resueltas con la opción recomendada. Constitución **1.4.0** (Art. XII: un binario puro por lenguaje y, como máximo, uno nativo opcional). Quedan **0** aclaraciones abiertas.

## Ampliación: feature 014 — sidecar Java (2026-12-12)

- Pedido del usuario: agregar Java para tener soporte completo. Nueva feature `documentation/specs/014-sidecar-java/` (research, spec, plan, tasks, quickstart y ADR-0003).
- Hallazgo: los drivers de referencia de Db2 (JCC), Informix, Teradata y Oracle son JDBC en Java puro en Maven Central; jConnect (SAP ASE) es Java puro pero viene en el SDK de SAP; UCanAccess/Jackcess leen y escriben Access en cualquier plataforma. Eso haría innecesario el binario Go nativo con cgo de la 013.
- 5 aclaraciones nuevas (NC-014.1 a NC-014.5). Las decisiones de la 013 afectadas quedan con una nota de «revisión propuesta», sin cambiar hasta que se resuelvan.
- **2026-12-13**: NC-014.1 a NC-014.5 resueltas con la opción recomendada. ADR-0003 aceptado. Constitución **1.5.0** (Art. XII): sidecars de drivers **Go y Java**, un binario por lenguaje; se retira el binario Go nativo de la 1.4.0; Rust solo en shell y PDF. Reescritas las decisiones de la 013 (ASE con jConnect, Access lectura y escritura en todas las plataformas, Teradata JDBC, licencia Db2 Connect como *jar*), el marco de decisión de la 011 y la asignación de lenguajes; excepción de licencia para el runtime Java en NC-001.13; el manifiesto de integridad de la 012 incluye la JVM. Quedan **0** aclaraciones abiertas.

## Ampliación: feature 015 — calidad, pruebas adversariales, Docker, OWASP y documentación (2026-12-13)

- Pedido del usuario. Nueva feature transversal `documentation/specs/015-calidad-pruebas-docker/` (spec, plan, tasks, research, quickstart, lista de revisión) y **constitución 1.6.0** con los artículos XIII (calidad, simplicidad, idioma, revisión), XIV (pruebas que intentan romper el código y emulación de producción, NO NEGOCIABLE), XV (todo en Docker), XVI (OWASP ASVS 5.0 nivel 2, Top 10:2025, CWE Top 25, CIS) y XVII (documentación para cualquier nivel, escrita por Haiku o Sonnet, nunca Opus ni Fable).
- Agentes nuevos en `.claude/agents/`: `code-reviewer` (Sonnet), `test-breaker` (Sonnet), `doc-writer` (Haiku) y `doc-writer-arquitectura` (Sonnet). Plantilla de PR en `.github/`.
- **NC-011.2 revisada**: los comentarios y la documentación del código pasan a español latinoamericano neutro (antes inglés); el código sigue en inglés; la UI sigue en `es-AR`.
- Límites declarados, no ocultos: SQL Server 2008–2016, funciones exclusivas de Windows, Db2 for z/OS, IBM i y Teradata no corren en Docker (VM o entorno del cliente); la compilación de Windows en Docker es experimental; ningún control automático puede verificar qué modelo escribió un texto.
- **2026-12-13 (idioma de la interfaz)**: por pedido del usuario, la UI, los reportes, la ayuda y los mensajes de error pasan de rioplatense (`es-AR`, voseo) a **español latinoamericano neutro (`es-419`)**, el mismo registro que los comentarios del código. Las fechas y los números se formatean según la configuración regional del sistema operativo. NC-010.2 revisada; catálogo `src/shared/i18n/es-419.json`; ajustes en 002 y 010 y fila nueva en `supersede.md`.
- **2026-12-13 (aclaración del usuario)**: «español latino» significa **español de Argentina (`es-AR`, con voseo)**. Se aplica a todo: UI, reportes, ayuda, mensajes de error, comentarios y documentación del código, e instrucciones de los agentes. Se revierte el cambio a `es-419` de la entrada anterior; los formatos vuelven a `es-AR` (coma decimal). El código sigue en inglés.

## Correcciones de la revisión general, organización y CI/CD (2026-12-13)

**Sección 1 (errores concretos)**
- Matriz de lenguajes: SQL Server salió de la fila TS; la fila Go ahora es SQL Server (todas las versiones), HANA y Firebird. `decision-framework.md`: Oracle cerrado según NC-014.3. Planes de 004 y 005: drivers alineados con la matriz (`go-mssqldb` en lugar de `tedious`).
- Constitución, «Restricciones tecnológicas»: se sumaron Go, Java 25 LTS, toolchain de Rust, TS 6.0.x, Docker y CI/CD; se quitó la nota de aclaraciones pendientes. Sin cambio de versión (corrige la tabla para que refleje enmiendas ya aprobadas).
- `make verify` (en Docker) es el comando paraguas; `npm run verify` queda como su parte TS/Angular (FR-024 de la 001). Reemplazado en la constitución, `CLAUDE.md`, la 011 y los `tasks.md` de 001 y 003–012.
- Creados `documentation/PROGRESS.md` (plantilla) y `documentation/DECISIONS.md` (índice de ADR-0002, 0003 y 0004 y decisiones de alcance).
- Regla de congelamiento aclarada: solo los cinco archivos originales de `documentation/` están congelados; el resto de `documentation/` es documentación viva.
- `CLAUDE.md`: línea de drivers (ya no menciona Rust para drivers), orden de lectura y estado de las aclaraciones.

**Sección 2 (organización)**
- El índice de precedencia se movió a `.specify/memory/supersede.md` (queda un aviso en la ruta vieja) y sumó cinco filas: drivers Node viejos, Oracle OCI, `npm run verify`, CI genérico y plan con corte de MVP.
- Nuevo `documentation/ESTADO-VIGENTE.md`: punto de entrada de una página.
- Nuevo `documentation/ROADMAP.md`: **sin MVP** por decisión del usuario; 12 etapas (0 a 11) que cubren todos los motores y los cuatro lenguajes, cada una con criterios de salida.

**CI/CD (ADR-0004)**
- `.github/workflows/`: `ci.yml`, `security.yml`, `nightly.yml`, `release.yml`, `rollback.yml`; más `dependabot.yml` y `CODEOWNERS`.
- Despliegue en AWS S3 + CloudFront por OIDC con aprobación humana; Terraform en `infra/aws/`; scripts `scripts/ci/publish-aws.sh` y `smoke-release.sh`; guía en `documentation/ci-cd.md`.
- Verificado: YAML válido, zizmor 1.33 sin hallazgos, `bash -n` de los scripts. No se pudo correr actionlint (su descarga fue bloqueada en este entorno) ni `terraform validate` (Terraform no está instalado).

## Handoff entre sesiones (2026-12-13)

- Nuevo `documentation/handoff.md` (objetivo, dónde me quedé, archivos en uso, qué cambió, qué falló y por qué, siguientes pasos) como ayuda memoria para agentes. `CLAUDE.md` lo pone primero en la lectura inicial y pide actualizarlo al cerrar cada sesión.
- Constitución: la nota «pendientes de registrar en `documentation/DECISIONS.md`» pasó a «registradas», porque ya existe ese índice.
- `documentation/handoff.md`: la sección «Qué falló y por qué» ahora indica en qué sección del proyecto y en qué archivo ocurrió cada falla, y lista también las secciones verificadas sin fallas.

## AWS Emulator en las pruebas (2026-12-13)

- Pedido del usuario: las pruebas usan el emulador oficial de AWS, **AWS Emulator** (`aws/aws-emulator`, lanzado el 2026-11-11). Se verificó en la web que existe y cómo se usa.
- 015: nuevos FR-026 a FR-028 (alcance, forma de uso en Docker y límite de seguridad), SC-006, caso límite, sección en `research.md` y tarea T021 en la Fase 1.
- 013: FR-004a y T005 ampliada para los perfiles `aws-rds` y `aws-aurora`.
- `documentation/ci-cd.md`: sección «Pruebas contra AWS Emulator». `documentation/ROADMAP.md` (Etapa 0), `documentation/ESTADO-VIGENTE.md` y `documentation/DECISIONS.md` actualizados.
- Pendiente de verificar en T021: soporte de CloudFront y RDS en el emulador.

## Privacidad en peticiones externas (2026-12-13)

- Pedido del usuario: `CLAUDE.md` suma en «Reglas críticas» la prohibición de enviar su email en el `User-Agent` (y en cualquier cabecera, URL o cuerpo hacia un servicio externo). Registrado en `documentation/DECISIONS.md`.

## Ciclo de autocorrección de los agentes (2026-12-13)

- Pedido del usuario: que los agentes se autocorrijan corriendo pruebas, leyendo logs y abriendo Chrome para probar los cambios, hasta que no queden errores.
- 015: nuevos FR-029 a FR-031 (ciclo, prueba en el navegador, límite de 5 intentos o 3 repeticiones y salida), SC-007 y tarea T022.
- `CLAUDE.md`: sección «Ciclo de autocorrección» con el flujo por tarea actualizado. Nuevos `.claude/commands/autocorregir.md` y `.claude/settings.json` (permite los comandos del ciclo; bloquea publicación, firma, tags y lectura de `.env`).
- `test-breaker`: devuelve los fallos para que el desarrollador corra el ciclo. Registrado en `documentation/DECISIONS.md`.

## Memoria viva en CLAUDE.md (2026-12-13)

- Pedido del usuario: `CLAUDE.md` pasa a ser memoria viva; cada falla actualiza ese archivo para no repetir el error, igual que la tabla de errores de `documentation/handoff.md`.
- `CLAUDE.md`: sección «Lecciones aprendidas» con cuándo y cómo escribir, formato de una línea, deduplicación, límite de 40 y promoción a regla a las 3 repeticiones. Primera lección L-001 (validaciones que el entorno no pudo correr). Lectura obligatoria al iniciar y paso 6 del ciclo de autocorrección.
- 015: FR-032 y tarea T023 (control de formato en `make verify`). `/autocorregir` y `documentation/handoff.md` enlazados. Registrado en `documentation/DECISIONS.md`.

## Delegación en subagentes (2026-12-13)

- Pedido del usuario: delegar en subagentes las tareas aisladas para mantener limpia la memoria del agente principal.
- `CLAUDE.md`: sección «Delegación en subagentes» (tabla de tarea → subagente, cómo pedir, qué no delegar, verificación y escritor único de `documentation/handoff.md` y lecciones).
- Nuevo `.claude/agents/verify-runner.md` (Haiku): corre pruebas y logs y devuelve un resumen; no edita. `/autocorregir` y `.claude/settings.json` lo usan.
- 015: FR-033 y tarea T024. Registrado en `documentation/DECISIONS.md`.
- Revisión de consistencia (hecha por un subagente, aplicada por el principal): orden de SC-006/SC-007 y de FR-004a; nota de numeración por fecha en la 015; `make test-aws` como única vía para probar scripts de AWS y Terraform contra el emulador; evidencia de `verify-runner` en `reports/verify/`; targets `dev-web`, `aws-emulator-up`, `test-aws` y `bench` declarados en T002, `plan.md` y `documentation/handoff.md`; dos filas nuevas en `DECISIONS.md` (refinamiento del flujo de la constitución y registros de trabajo fuera del Art. XVII).

## Rigor, no parches (2026-12-13)

- Pedido del usuario: si una solución sale mediocre, se descarta completa y se rehace desde cero con lo aprendido.
- `CLAUDE.md`: bloque «Rigor, no parches» dentro del ciclo de autocorrección, con qué cuenta y qué no cuenta como mediocre, cómo rehacer (lección primero, se descarta el código pero no las pruebas ni la spec, contador en cero) y tope de una reescritura por tarea.
- `code-reviewer`: nuevo veredicto «rehacer». `/autocorregir` y `documentation/handoff.md` enlazados. 015: FR-034. Registrado en `documentation/DECISIONS.md`.

## Enmienda 1.6.1 de la constitución (2026-12-13)

- Aprobada por el usuario. Tipo parche: no agrega ni quita principios, ajusta la redacción del flujo y aclara el alcance de un artículo.
- «Flujo de desarrollo y puertas de calidad», paso 3: suma el ciclo de autocorrección (antes y después de `test-breaker`), la reescritura de soluciones mediocres, la delegación en subagentes y el registro de fallas y lecciones.
- Art. XVII: `documentation/handoff.md`, las lecciones de `CLAUDE.md` y las entradas de `PROGRESS.md` y `DECISIONS.md` son registros de trabajo, no documentación; los ADR sí lo son.
- Revisado el `plan.md` afectado (015, «Verificación de la constitución»). `documentation/handoff.md` pasa a 1.6.1. Registrado en `documentation/DECISIONS.md`.

## Auditoría integral de la especificación y el plan (2026-12-13)

- Pedido del usuario: analizar qué falta, errores e inconsistencias, aplicar las acciones recomendadas y decir si el plan está listo para ejecutarse por etapas.
- Método: tres auditorías de solo lectura en paralelo (gobierno y 015; features 001–014 contra `documentation/ROADMAP.md`; CI, infraestructura y scripts) y tres agentes `doc-writer-arquitectura` para aplicar las correcciones de documentación. El principal corrigió workflows, scripts y registros. ≈95 hallazgos; aplicados los que no cambian el objetivo.
- Constitución 1.6.2 (parche de redacción) y ADR-0005 para las enmiendas 1.6.0–1.6.2.
- `documentation/ROADMAP.md`: reordenamiento por dependencias reales (ver `documentation/DECISIONS.md`), MongoDB obligatorio en la Etapa 10, Etapa 11 con tareas propias (001 T047–T052 y T055–T058), salida de la Etapa 0 compatible con CI por job.
- Features 001–014: sin marcas de MVP; restos de Electron, Rust como lenguaje de drivers, `tedious`, Oracle OCI/Instant Client y Go ≥ 1.25 corregidos; 011 T002 y T021 retiradas con el ID conservado; tareas «Aplicar NC» con su artefacto o prueba; línea «Salida» por fase en 003–014; tareas MongoDB (013 T019–T024) y dBase/FoxPro (013 T026); 001 T055–T058; Java/Javadoc en el estándar de documentación; 009 alineada con NC-009.1.
- 015: FR-035 (privacidad) y SC-008; tareas T025 (FR-034), T026 (FR-035) y T027 (secretos y escáneres); T002 con `db-up`, `docs` y `build-linux`; T021 con job `test-aws` y guarda de endpoint; checklist de revisión, plan, quickstart, plantilla de PR y de `PROGRESS.md` alineados.
- CI/CD: triggers `main` (inexistente) → `gerardo`/`develop`/`master`; `release.yml` llamaba a CI con una ruta inválida (`$/…`); nightly comparaba contra `main`; activación por job; job `test-aws`; `SHA256SUMS` ya no se lista a sí mismo; la prueba de humo verifica un artefacto real; `RELEASES_BASE_URL` obligatorio; `SHA256SUMS` se sube último con escritura condicional; `aws-guard.sh`; `.github/actionlint.yaml`; `.gitignore`; Dependabot hacia `develop`.
- `supersede.md`: filas nuevas (ARCHITECTURE→arquitectura, ventana/`app://`, `SafeStorageVault`, `plugins/mssql` interno, Instant Client, numeración de fases de 001, NC-011.5, Go ≥ 1.25, NC-013.7, 011 T002/T021, `npm run db:up`, etiquetas v1.1/v2).
- Corrección a la entrada «spikes pendientes» de más arriba (este archivo es solo para agregar): los spikes de 011 de la Etapa 0 son T001, T003 y T024; T006 es una elección de formato, no un spike.
- `.claude/settings.json` ampliado con aprobación de Gerardo (el modo automático lo había bloqueado): permite `make test-mutation`, `make bench`, `make db-up` y push a `gerardo`; bloquea `aws`, `gh workflow run`, `cosign`, push a `develop`/`master` y las variantes `bash`/`./` de los scripts de publicación.


## 2026-12-13 — Rama de trabajo de los agentes en CLAUDE.md

- `CLAUDE.md`: nueva sección «Git y flujo de ramas»: todo lo que suben los agentes va a `gerardo` (pedido de Gerardo); fetch + merge antes de empujar, sin *force push*; Gerardo fusiona a `develop`.

## Desarrollo sin costo y validación local (2026-12-13)

- Pedido del usuario: la Etapa 0 y todo el desarrollo sin costo, y poder correr la app y todas las pruebas en su PC; GitHub sigue para versionar.
- `documentation/ROADMAP.md`: Etapa 0 con «Cuentas y equipos (sin costo)»; bloque «Antes del primer release público» (certificado, cuenta de AWS, `terraform apply`, environments, `CODEOWNERS`); Etapa 1 con instaladores sin firmar; reglas de validación local y presupuesto de minutos; Etapa 7 con créditos gratuitos.
- 015: FR-036 y SC-009 (validación local sin costo), T028; T002 suma `dev`, `build-windows` y `test-legacy-sqlserver`.
- 005: VM de 2008–2016 con Developer gratuita (2014, 2016) y Express (2008, 2008 R2, 2012) e ISOs de evaluación, armadas en la PC del usuario. 012 T011: firma diferida al primer release público.
- Workflows: nightly semanal (domingo); job de Windows solo en `develop`, `master`, tags y manual; integración y E2E no corren en push a `gerardo`; un push nuevo a `gerardo` cancela la corrida anterior.
- `documentation/ci-cd.md`, `documentation/ESTADO-VIGENTE.md` y `documentation/ANALISIS-DE-BRECHAS.md` (0.4) actualizados. ADR de las enmiendas renumerado a ADR-0016.


## 2026-12-13 — Etapa 0: entorno Docker y spikes

- 015 T001/T002/T005: contenedor `dev`, `compose.yaml`, `Makefile` (con `dev`, `build-windows` y `test-legacy-sqlserver`) y `documentation/docker-excepciones.md` (con la sección de FR-036).
- ADR-0002: sección «Validación por spikes» (012 S7). ADR-0005 a ADR-0015 nuevos (Propuesto).
- `ci.yml`: `has-aws` requiere el RPM de AWS Emulator fijado. `infra/aws/.terraform.lock.hcl` versionado.
- `CLAUDE.md`: lecciones L-002 a L-008; L-001 pasa a 2.

## 2026-12-14 — Enmienda 1.7.0: patrones de diseño

- Pedido de Gerardo: que los agentes usen patrones de diseño (creacionales, estructurales y de comportamiento; ejemplos: Singleton, Factory, Repository, CQRS) y que elijan el más acorde a cada solución e implementación.
- Constitución 1.7.0 (menor): Art. XVIII nuevo; Art. XIII ajustado (los patrones del catálogo no requieren ADR). Art. II sin cambios: la instancia única se crea en el *composition root* y se inyecta.
- 015: FR-037, SC-010, T029; FR-003 remite a FR-037; plan verificado contra 1.7.0; punto de patrones en `code-review-checklist.md`; guía `patrones-de-diseno.md` y ADR-0017 escritos por `doc-writer-arquitectura` (Sonnet).
- `CLAUDE.md` (regla crítica), `code-reviewer`, `test-breaker`, `documentation/ESTADO-VIGENTE.md`, `documentation/ROADMAP.md`, `documentation/handoff.md` y `documentation/DECISIONS.md` actualizados. Pendiente: los `plan.md` de 001–014 re-verifican el Art. XVIII en su próximo `/speckit-plan`.

## 2026-12-18 — Enmienda 1.7.1: Strategy cuando es pertinente

- Pedido de Gerardo: que el agente use Strategy cuando sea necesario y pertinente, además de los otros patrones.
- Constitución 1.7.1 (parche: precisa el Art. XVIII; Strategy ya estaba en el catálogo). FR-037, `CLAUDE.md`, `code-review-checklist.md`, `code-reviewer`, plan de la 015, `documentation/ESTADO-VIGENTE.md`, `documentation/handoff.md` y `documentation/DECISIONS.md` actualizados. Guía (sección 1.1) y addendum del ADR-0017 por `doc-writer-arquitectura` (Sonnet).

## 2026-12-19 — Enmienda 1.8.0: SDD para construir, ODD para corregir

- Pedido de Gerardo: SDD para el desarrollo desde cero y ODD para correcciones y bugs. Como ODD no es un estándar reconocido, el proyecto lo define: prueba que reproduce el fallo, fix mínimo, mismas puertas de calidad y registro breve; la spec sigue siendo la fuente de verdad; si el fix toca más de un módulo o cambia un contrato, pasa a SDD.
- Constitución 1.8.0 (menor): Art. XIX nuevo y pasos 4 y 6 del flujo de desarrollo. 015 FR-038 y verificación del plan; punto de metodología en `code-review-checklist.md` y en `code-reviewer`; `CLAUDE.md`, `documentation/ESTADO-VIGENTE.md`, `documentation/ROADMAP.md`, `documentation/handoff.md` y `documentation/DECISIONS.md` actualizados. ADR-0018 por `doc-writer-arquitectura` (Sonnet).

## 2026-12-19 — Enmienda 1.10.1 y correcciones de la reauditoría
- Pedido de Gerardo: corregir con la opción recomendada los 49 hallazgos de la reauditoría (2 N0, 17 N1, 18 N2, 12 N3).
- Constitución 1.10.1 (parche, aclaraciones): matriz con la fila `lib` en el texto, `Result<T,E>` en `shared`, Adapter donde corre su tecnología (`ShellChannel`), crates de la app en `shell/app-crates/`. ADR-0025.
- NC nuevas en 002, 004, 006, 007, 008, 009, 011, 013, 016, 017, 018 y 019 (lista en `documentation/DECISIONS.md`); protocolo de drivers con ledger y `CommitState`; `CANONICAL_ENCODING.md` con reglas para conversiones con pérdida; ROADMAP con 015 T033 por lenguaje, 010 T016 en la Etapa 1, 007 T030 a T032 reubicadas y la Etapa 12 con las integraciones de CLI en 016; skills de Spec-kit con `supersede.md` y plantillas en es-AR; control `check-frozen` en `make verify`.

## 2026-12-19 — Feature 010: atajos de teclado y pestañas numeradas

- Pedido de Gerardo: agregar al uso de la interfaz los atajos de teclado y las pestañas numeradas. Es SDD (funcionalidad nueva sobre la 010); no cambia la constitución.
- `documentation/specs/010-experiencia-de-usuario/spec.md`: historia 6, FR-012 (catálogo único de atajos), FR-013 (organismo `dbm-tabs`), SC-004, SC-005, casos límite y NC-010.5 a NC-010.7 (opción recomendada, pendientes de ratificación de Gerardo). `plan.md` suma `src/frontend/app/keyboard/` y `shared-ui/organisms/tabs/` (propuestos); `tasks.md` suma la fase de la historia 6 (T017 a T019, Etapa 6). Los atajos de §27.8 (texto congelado) no se tocaron: ahora tienen requisito en `spec.md`.

## 2026-12-20 — Verificación formal con `tla-ts`

- Pedido de Gerardo: usar `tla-ts` en las specs solo cuando sea necesario y útil, con todas las pruebas en una carpeta `tla-tsTest`, y que los agentes evalúen los resultados y corrijan con las buenas prácticas de la herramienta. Es SDD (suma una dependencia y cambia contratos de prueba); no cambia la constitución (la regla vive en 015 FR-043 y el Art. XIV la admite como técnica de prueba).
- 015: FR-043 (criterio de cuándo sí y cuándo no, herramienta fijada en 0.0.22, carpeta `src/backend/tla-tsTest/`, tabla de códigos de salida, ciclo de evaluación y prohibiciones), SC-013, NC-015.1, T034, plan y punto en `code-review-checklist.md`. Modelos: 007 (FR-018, NC-007.18, T040), 009 (FR-013, NC-009.8, T025), 012 (FR-018, NC-012.10, T018), 016 (FR-046, NC-016.17, T074) y 017 (FR-025, NC-017.11, T042). ADR-0026 (Propuesto) por `doc-writer-arquitectura`. `CLAUDE.md`, `/autocorregir`, `verify-runner`, `documentation/ESTADO-VIGENTE.md`, `documentation/ROADMAP.md` y `documentation/DECISIONS.md` actualizados. Pendiente: `research.md` de la 015 no se tocó (es histórico; las versiones salen de `docker/dev/tools.lock`).

## 2026-12-21 — Tercera auditoría de la spec

- Pedido de Gerardo: revisar la spec, clasificar los errores por nivel y aplicar los fix con la opción recomendada. Resultado: 64 hallazgos (0 N0, 11 N1, 33 N2, 20 N3). Es SDD sobre varias features; no cambia la constitución (queda en 1.10.1).
- NC nuevas: NC-001.14 (cuelgue con un lote en vuelo), NC-005.5 (instancia Go dedicada para el TLS heredado) y NC-007.19 (huella del destino por tabla emparejada). Ajustadas: NC-003.5, NC-004.6, NC-006.8, NC-007.12, NC-008.1, NC-008.8, NC-012.9, NC-012.10, NC-015.1, NC-017.7, NC-017.11 y NC-019.13. Tareas nuevas: 011 T036, 014 T023, 003 T023 y 007 T041. ADR-0027 por `doc-writer-arquitectura`.
- Archivos compartidos: `documentation/ROADMAP.md` (010 T019 a la Etapa 1; 012 T017 y la parte (b) de T018 a la Etapa 2; tareas nuevas ubicadas), `.specify/memory/supersede.md` (`PhaseCode` de 12 valores; filas de plataformas Linux y de `batch` obligatorio), `documentation/DECISIONS.md` (ADR-0023 y ADR-0027 en el índice, tres filas movidas a la tabla, fila de esta auditoría y recuento de ratificaciones: 181 NC, 112 pendientes) y `documentation/ESTADO-VIGENTE.md` (clave maestra una vez por proceso `core`). Ningún archivo congelado se tocó.

## 2026-12-26 — Enmienda 1.11.0: equipo de agentes (orquestador y expertos)

- Pedido de Gerardo: un orquestador Fable 5.1 que reparta las tareas, pruebe y revise el código, devuelva los resultados a los agentes para que ajusten y junte lo que hacen; cada agente, experto en algo, con Opus 5.5.
- Constitución 1.11.0 (menor): Art. XX. 015 FR-044, SC-014, NC-015.2 a 015.5, T035, plan, quickstart y lista de revisión; ADR-0028; `CLAUDE.md`, `supersede.md`, ROADMAP, ESTADO-VIGENTE y plantilla de PR, por `doc-writer-arquitectura` (Sonnet). Agentes nuevos en `.claude/agents/`: `orchestrator` y ocho `expert-*`; `test-breaker` y `code-reviewer` cambian de modelo.

## 2026-12-26 — Enmienda 1.12.0: eficiencia algorítmica

- Pedido de Gerardo: que los agentes desarrollen código eficiente, con la menor complejidad algorítmica posible, sobre todo en Node.js (heap) y también en los otros lenguajes.
- Constitución 1.12.0 (menor): aclaración del Art. XIII, sin artículo nuevo. 015 FR-045, SC-015, NC-015.6 y 015.7 (pendientes de ratificación), T036, plan y lista de revisión; `documentation-standard.md` (punto «Efectos»); ADR-0029; `CLAUDE.md`, `supersede.md` (§9.5 y §25 ampliados), ROADMAP, ESTADO-VIGENTE, DECISIONS y plantilla de PR, por `doc-writer-arquitectura`. Ningún archivo congelado se tocó.

## 2026-12-28 — Analyze de Spec-kit: 50 hallazgos (enmienda 1.12.1)

- Pedido de Gerardo: «Aplica los fix recomendados a cada uno». Es SDD sobre varias features.
- Constitución 1.12.1 (parche): la documentación va en la misma fusión que el código y se fija el alcance del Art. XVII (015 NC-015.9). ADR-0030.
- Integridad (007, 008): sin truncar ni borrar por rango en tablas que el Run no creó; el rollback de `truncate_and_load` avisa las filas posteriores; *staging* validado antes del intercambio; pausa y reinicio; `generation` del lote; bombeo directo; cubos con tope; tipo canónico del plan.
- Incremental, comparador y destino existente (017, 018, 019): último delta del corte, deriva, `delta_apply` destructiva, estados de la cadena, criterios del estimador, valores solo en el reporte cifrado y `TARGET_ROWS_CHANGED`.
- Plataforma, conexiones y plan (001 a 006, 010): `OperationAuthorizer`, una sola derivación de claves, huella de certificado, filtro SQL sin subconsultas, `previewHash`, borradores y dueños únicos.
- Shell, drivers, CLI y calidad (011 a 016): almacén de claves, PDF y updater; watchdog; Informix por JDBC; comandos sobre un Run vivo; planificador; umbrales de *mutation score*.
- Etapas: controles de calidad antes del código que controlan y doble del registro de seguridad en la Etapa 2 (003 T012).
- 23 NC nuevas (opción recomendada, pendientes de ratificación) y 22 tareas nuevas; además, 012 T018 se partió en T018a y T018b. Ningún archivo congelado se tocó.

## 2026-12-29 — Segundo Analyze de Spec-kit: 48 hallazgos (enmienda 1.12.2)

- Pedido de Gerardo: «Si, aplica las correcciones necesarias y recomendadas». Es SDD sobre varias features.
- Constitución 1.12.2 (parche): `check:docs` es parte de `make verify` y las NC-011.x figuran resueltas. ADR-0031 (Aceptado entero por Gerardo ese día).
- Integridad (007, 008, 011): recuperación solo con autoría probada; rollback por estrategia con control de conteo; nombres auxiliares por Run; estado por tabla y transiciones nuevas; `generation` por *chunk*; validación por lote; `ledger_write` y `pre_write` en el protocolo, con borrado aparte si no hay ledger.
- Incremental, comparador y destino existente (017, 018, 019): límite superior por tipo de marca, estados de la cadena, rollback de cadena, delta a medias, `appendOnly` en orden, estimador sin historia «sin medir» y reproceso tras `TARGET_ROWS_CHANGED`.
- Conexiones, plan, producción y CLI (001 a 006, 009, 016): identidad de origen y destino en la confirmación, ciclo del *database snapshot*, programación separada de la ocurrencia, modo de solo lectura y aprobación que un rechazo no consume.
- Etapas y dueños (001 a 016): tareas sin dueño creadas y varias partidas por etapa; detalle en `documentation/ROADMAP.md`.
- 6 NC nuevas (007.25, 007.26, 007.27, 008.11, 016.20 y 017.16; opción recomendada, ratificadas por Gerardo ese día) y 10 tareas nuevas (001 T060, 002 T037 y T038, 003 T024 y T025, 004 T024, 006 T022, 007 T049, 008 T031 y 012 T022). Ningún archivo congelado se tocó.
- Una auditoría independiente del diff encontró 42 observaciones, corregidas en la misma entrega.

## 2026-12-29 — Revisión independiente posterior a `6f4122b` (RI-1 a RI-19)

- Integridad (007, 011, 017): avance de la cadena por tabla (RI-1), rollback siempre confirmado (RI-2), *triggers* en cadenas (RI-3), estrategias de la base (RI-4), cubos y comprobación antes de borrar (RI-5), sonda del ledger (RI-6), DDL antes del `DROP` (RI-7), orden del delta (RI-8), lote vacío (RI-9), partición de rangos (RI-10) y cadena cancelada con backup (RI-11).
- CLI y estimador (016, 018): el 70 solo con `--plan` y 65 con `--schedule` (RI-12), datos de escritura en la calibración (RI-13) y etiquetas por cantidad de muestras (RI-14).
- Orden y tareas (ROADMAP, 001, 015): 015 T022 antes de 010 T004 (RI-15), 011 T010 en el orden (RI-16), 001 T001 sin `src/backend/shell/` (RI-17), esqueleto de `pruebas.md` en 015 T036a (RI-18) y 001 T033 partida (RI-19).
- Sin IDs nuevos. Ningún archivo congelado se tocó. ADR-0031, sección «Revisión independiente».
- Rondas posteriores, *triggers* por motor: recreación en `staging_swap` y `drop_and_create`, nombre único por esquema y motores que no saben desactivarlos.
- Restricciones que no validan: tablas `failed`; frenan el delta, no una base nueva que las recargue.
- Reenvío con clave duplicada: se revierte entero y se vuelve a consultar el ledger.
- Cadena cancelada: pendientes descartados, delta sin reanudar y «reactivar» siempre; el rollback de la cadena suma las restricciones.

## 2026-12-29 — La Etapa 1 arranca en Linux x64 con N0 abierto

- Decisión de Gerardo. ADR-0005 a 0015 aceptados para Linux x64; lo no medido queda «pendiente de persona».
- Windows, ARM64, Debian, Fedora, SQL Server 2008 R2, el RPM de AWS Emulator e Hyper-V frenan solo lo que los usa. Ninguna tarea se marca hecha en una plataforma sin medirla ahí.
- Sin decidir: formato Linux del updater, `Channel`, PAC y proxy autenticado, y revisión legal de `ojdbc`.
- Tocados: ADR-0002 y 0005 a 0015, ROADMAP, ESTADO-VIGENTE, ANALISIS-DE-BRECHAS, 011 `tasks.md` y 012 `plan.md`, `tasks.md` y `quickstart.md`. Sin IDs nuevos, casillas ni congelados.
- Gerardo aprobó las 7 NC que esperaban su decisión (007.12, 007.20, 007.25, 007.26, 017.13, 017.14 y 017.15). ADR-0031 queda Aceptado entero.
- 015: T001, T002 y T005 van antes que cualquier código; T003 y T004, en la Etapa 1 después de 012 T001.

## 2026-12-29 — Probar la app en Docker, en la PC y en un servidor (NC-015.10)

- Pedido de Gerardo, solo para desarrollo. Eligió «PC y servidor, por túnel SSH»; descartó el acceso web directo y «solo en la PC». Los usuarios finales siguen con la instalación nativa.
- 015 FR-016: `make dev` con noVNC, puerto 6080 solo en `127.0.0.1`, contraseña por arranque, volumen de datos, solo bases de prueba y Docker Engine 28 o posterior, en la PC y en el servidor. FR-036: el servidor es opcional.
- Tareas T003 (salida verificable) y T028 (camino del servidor; su corrida real no bloquea el cierre). Pasos nuevos al final del `quickstart.md`.
- Sin medir: que WebKitGTK abra con `cap_drop: [ALL]` y `no-new-privileges`. Sin ADR, sin feature ni cambio de constitución; ningún congelado.
