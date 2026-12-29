# Especificación de Feature: Compatibilidad SQL Server 2008 en adelante

**Rama de feature**: `005-compatibilidad-sqlserver-2008`
**Creada**: 2026-12-12 (revisada 2026-12-12 contra §29)
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§29.1–§29.10; Fase 4 de §18)

> **Fuente normativa**: `implementation-details/sqlserver-2008-en-adelante.md` (§29, texto sin modificar). El plugin se llama `mssql` (`src/backend/plugins/mssql`) y **solo** contiene el dialecto y el mapeo (versión, consultas de introspección, tipos, DDL). El plano de datos (conexión, TLS, TDS, NTLM/SSPI/Kerberos, lectura y carga masiva) corre en el sidecar Go `dbm-driver-go` con `go-mssqldb`, en `src/backend/drivers/go/mssql/` (NC-011.1; el texto original con `tedious` está reemplazado, ver `.specify/memory/supersede.md`). Toda la lógica por motor de esta feature vive en esos dos lugares. Fuera de ellos solo se agregan los campos y capabilities genéricos de NC-005.6 (documentados en `DECISIONS.md`, §29.10).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Conectarme a SQL Server 2008/2008 R2 (Prioridad: P1)

Como operador quiero conectarme a instancias antiguas con el menor relajamiento de seguridad posible, para migrar bases antiguas sin comprometer el resto.

**Prueba independiente**: conectar a una instancia 2008 R2 (VM) y verificar que, con TLS 1.2 `verify-full`, `verify-ca` o certificado autofirmado confirmado, la conexión funciona y que solo el modo heredado relaja TLS, y solo en esa conexión.

**Escenarios de aceptación**:
1. **Dado** un servidor 2008–2014 sin la actualización de TLS 1.2, **cuando** el handshake falla, **entonces** el diagnóstico dice «El servidor no acepta TLS 1.2. Instalá la actualización de TLS 1.2 para SQL Server <versión> o usá un túnel SSH/VPN» (§29.3).
2. **Dado** un certificado autofirmado, **cuando** el operador elige entre instalar uno válido, cargar la CA/certificado como `caPath` (`verify-ca`) o `trustServerCertificate: true`, **entonces** esta última exige confirmación explícita, insignia roja y registro en `security_event`.
3. **Dado** que se activa `tls.allowLegacyProtocols`, **cuando** se evalúa el perfil, **entonces** se exige entorno distinto de producción **o** túnel SSH/VPN activo, confirmación en «Zona de riesgo» e insignia roja «Cifrado obsoleto» en todas las pantallas y en el reporte; solo afecta a esa conexión: el perfil heredado corre en una instancia dedicada de `dbm-driver-go` que `engine` lanza con el `GODEBUG` (`tlsrsakex=1` y, si hace falta, `x509negativeserial=1`) solo en el entorno de ese proceso y con `tlsmin=1.0` en el DSN; ninguna otra conexión usa esa instancia (NC-005.5).
4. **Dado** otra conexión del mismo Run con el modo heredado activo en un perfil, **cuando** se abre, **entonces** no se relaja TLS en ella: la prueba verifica que rechaza el intercambio de clave RSA (test).
5. **Dado** un servidor, **cuando** conecto con SQL, NTLM, Kerberos o autenticación integrada de Windows, **entonces** funciona (NC-003.2; 011 T030).
6. **Dado** una instancia con nombre (`SERVIDOR\SQLEXPRESS`), **cuando** pruebo la conexión, **entonces** se prueban SQL Browser (UDP 1434) y puerto fijo, informando cuál funcionó.

---

### Historia de usuario 2 — Detección de versión y SQL sin funciones modernas (Prioridad: P1)

Como operador quiero que el plugin detecte la versión y use solo la sintaxis disponible en ella.

**Escenarios de aceptación**:
1. **Dado** la conexión, **cuando** se detecta la versión, **entonces** el driver negocia la versión TDS más alta que el servidor acepta (de 7.4 hacia 7.3B y 7.3A), registrando el intento; se registra la versión TDS negociada.
2. **Dado** una versión detectada, **cuando** se construyen consultas, **entonces** se consulta un único objeto `MssqlFeatures` inmutable (`resolveFeatures(major, compatibilityLevel, edition)`) y nunca se comparan números de versión en otro lugar.
3. **Dado** una base con nivel de compatibilidad 90 sobre 2008, **cuando** se genera DDL o consultas, **entonces** se usa la sintaxis del mínimo entre servidor y nivel de compatibilidad.
4. **Dado** la lectura *keyset*, **cuando** se genera, **entonces** usa `SELECT TOP (@n) … WHERE <expansión de PK> ORDER BY <pk>` (no `OFFSET/FETCH` ni `ROW_NUMBER`); `FOR XML PATH` solo aparece en introspección donde la tabla de §29.2 lo indica.

---

### Historia de usuario 3 — Lectura correcta de datos antiguos (Prioridad: P1)

Como operador quiero que los textos y fechas antiguos lleguen íntegros.

**Escenarios de aceptación**:
1. **Dado** `text/ntext/image` de 10 MB, **cuando** se lee, **entonces** `SET TEXTSIZE 2147483647` evita el truncamiento silencioso.
2. **Dado** columnas `varchar/char/text`, **cuando** se decodifican, **entonces** se usa la code page de la colación **de cada columna** (no la del servidor) a UTF-8 (tests con `ñ` y otros).
3. **Dado** la sesión, **cuando** se abre, **entonces** aplica las opciones fijas de §29.4 (`ANSI_NULLS`, `QUOTED_IDENTIFIER`, `LOCK_TIMEOUT 2000`, `DEADLOCK_PRIORITY LOW`, `DATEFORMAT ymd`, `LANGUAGE us_english`, etc.).
4. **Dado** conteos y tamaños, **cuando** no hay `VIEW DATABASE STATE`, **entonces** se usa `sys.partitions.rows` marcado como estimación.

---

### Historia de usuario 4 — Consistencia de lectura en versiones antiguas (Prioridad: P2)

**Escenarios de aceptación**:
1. **Dado** `snapshot_isolation_state = ON`, **cuando** se elige consistencia fuerte, **entonces** se usa `SNAPSHOT`.
2. **Dado** `snapshot_isolation_state` desactivado, **cuando** se planifica, **entonces** la herramienta **nunca** cambia la configuración de la base; usa `per_chunk` con `READ COMMITTED` y L7 informa los cambios, y la Revisión explica que activar `ALLOW_SNAPSHOT_ISOLATION` es decisión del DBA (impacto en `tempdb`).
3. **Dado** Enterprise/Developer, **cuando** se activa la opción avanzada «Leer desde un database snapshot» (desactivada por defecto), **entonces** se crea `<db>_dbm_snap_<runId>` y se lee de él. Se conserva en `paused`, `commit_uncertain`, `recovery_required` y `manual_intervention_required`, y se reutiliza al reanudar; tras una caída **no** se borra. Se elimina cuando el Run llega a `completed`, `completed_with_warnings`, `failed`, `cancelled` o `rolled_back`. Por eso, reanudar desde `failed` o `cancelled` (o correr `rerunFailedTables`) cae en «ya no existe». Si al borrarlo no hay credencial, queda como limpieza pendiente visible y se hace al volver a desbloquear. Si al reanudar ya no existe, el Run no sigue solo: la persona acepta de forma explícita continuar con consistencia por tabla (queda en la traza y en el reporte) o cancela (ajustado 2026-12-29, segundo Analyze, ER-46). Es una escritura en el origen que requiere confirmación, se registra en `ddl_statement` y `security_event` y figura en el plan de contingencia. Es la **única** excepción a «origen en solo lectura» (§10.5).
4. **Dado** 2008/2008 R2, **cuando** se busca una réplica, **entonces** se admite log shipping en `STANDBY` o un snapshot sobre el *mirror*, y `LoadProbe` mide el retraso con `msdb.dbo.log_shipping_monitor_secondary` o `sys.database_mirroring`. El *snapshot* sobre el *mirror* lo crea el DBA: la app solo lee de él y nunca lo crea ahí (ajustado 2026-12-29, tercer Analyze, TA-29).

---

### Historia de usuario 5 — Mapeo de tipos SQL Server → PostgreSQL (Prioridad: P2)

**Escenarios de aceptación**:
1. **Dado** el dataset con todos los tipos de §29.6, **cuando** se migra a PostgreSQL, **entonces** cada tipo respeta la fidelidad de la tabla (por ejemplo `datetime2(7)` y `time(7)` son `LOSSY`; `datetimeoffset` es `LOSSY` con opción de columna `<col>_offset`; `rowversion` queda excluida por defecto; `sql_variant` es `UNSUPPORTED` por defecto).
2. **Dado** colaciones `_CI_AS` y PK de texto que difieren solo en mayúsculas, **cuando** corre el preflight de colisiones (§9.2), **entonces** se detecta y el reporte recomienda colaciones ICU no deterministas o `citext` sin aplicarlas.
3. **Dado** `geography/geometry`, **cuando** falta PostGIS en el destino, **entonces** se advierte y se propone instalarla (lo hace el DBA).

---

### Historia de usuario 6 — SQL Server antiguo como destino (Prioridad: P3)

**Escenarios de aceptación**:
1. **Dado** un destino 2008–2012, **cuando** se genera el DDL, **entonces** no usa `DROP IF EXISTS`, `CREATE OR ALTER` ni `SEQUENCE` (< 2012), y JSON se crea como `nvarchar(max)` sin `CHECK ISJSON` (< 2016).
2. **Dado** `staging_swap`, **cuando** se hace el cut-over, **entonces** usa `sp_rename` dentro de una transacción; el upsert usa `MERGE … WITH (HOLDLOCK)`; la carga usa la copia masiva de `go-mssqldb` o `INSERT` multi-fila de hasta 1.000 filas por `VALUES` y 2.100 parámetros.

---

### Historia de usuario 7 — AWS RDS PostgreSQL como destino (Prioridad: P3)

**Escenarios de aceptación**:
1. **Dado** un destino RDS PostgreSQL, **cuando** corre el preflight, **entonces** verifica extensiones con `pg_extension` (bloquea la tabla afectada si faltan), clase de instancia, almacenamiento libre (se pide confirmarlo o se estima con `pg_database_size`), `max_connections`, `max_wal_size` y retención de backups.
2. **Dado** la conexión a RDS, **cuando** se configura, **entonces** se recomienda TLS `verify-full` con `global-bundle.pem` como `caPath` y no se exige `rds_superuser`.
3. **Dado** la Revisión, **cuando** se muestra, **entonces** incluye las recomendaciones (EC2 en la misma región/VPC, security group, desactivar Multi-AZ/backups durante la carga como checklist, nunca aplicadas automáticamente).

---

### Historia de usuario 8 — Estado de soporte visible (Prioridad: P3)

**Escenarios de aceptación**:
1. **Dado** una versión detectada, **cuando** se muestra en Conexiones y Revisión, **entonces** aparecen versión, edición y service pack, con la insignia ámbar «Versión fuera de soporte de Microsoft» para 2008–2014 (informativa, no bloqueante) y el estado de §29.1 para las demás.

### Casos límite

- `datetime` vs `datetime2`, `text/ntext/image` deprecados; columnas calculadas (no se leen para insertar), *sparse*, *column sets*, FILESTREAM como `varbinary(max)` en stream.
- Tipos CLR definidos por el usuario → `UNSUPPORTED`.
- Certificados con SHA-1 o claves cortas fuera del modo heredado (ver NC-005.2).
- `IsHadrEnabled` puede ser NULL en < 2012; `sys.dm_os_sys_info.physical_memory_kb` no existe en 2008/2008 R2.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El plugin `mssql` DEBE soportar como origen y destino desde 2008 (`supportedVersions = { min: '10.0' }`) con detección de versión y `MssqlFeatures`. [§29.1, §29.2]
- **FR-002**: La conexión DEBE respetar §29.3 (TLS 1.2 por defecto, opciones de certificado, modo heredado acotado, SQL/NTLM/Kerberos/autenticación integrada según NC-003.2, instancias con nombre). [§29.3]
- **FR-003**: La lectura DEBE cumplir §29.4 (`TEXTSIZE`, code pages por columna, opciones de sesión, conteos, keyset con `TOP (@n)`, columnas especiales). [§29.4]
- **FR-004**: El SQL generado NO DEBE usar funciones posteriores a la versión del servidor o del nivel de compatibilidad (tabla de §29.2). [§29.2]
- **FR-005**: La consistencia de lectura DEBE seguir §29.5 y nunca modificar la configuración de la base de producción. [§29.5]
- **FR-006**: El mapeo de tipos DEBE respetar §29.6 incluidas colaciones. [§29.6]
- **FR-007**: SQL Server como destino DEBE cumplir §29.7. [§29.7]
- **FR-008**: RDS PostgreSQL como destino DEBE cumplir §29.8. [§29.8]
- **FR-009**: La UI DEBE mostrar versión, edición, service pack e insignia de soporte. [§29.1]
- **FR-010**: La matriz de pruebas DEBE ser la de §29.9 más SQL Server 2025 y la autenticación integrada/Kerberos. Una versión solo se declara soportada cuando su fila está aprobada: pasan todos los casos que la edición probada admite (los que Express no soporta se marcan «no aplica en esta edición», con motivo, y no bloquean). Mientras tanto, «Compatibilidad experimental». [§29.9, §28.3 #35] (ajustado 2026-12-28, Analyze, AN-44)

### Entidades clave

- **MssqlFeatures** / **SqlServerVersionInfo**, **LegacyTlsPolicy** (`tls.allowLegacyProtocols`), **VersionedQuerySet**

## Criterios de éxito *(obligatorio)*

- **SC-001**: Se cumplen los criterios `AC-F4-SQL2008-*` de §29.10: migración 2008 (sin parche TLS, por túnel SSH) → RDS PostgreSQL 16 con L0–L7 en verde o advertencias LOSSY explicadas; igual desde 2008 R2–2016 con TLS 1.2 `verify-full`; ningún texto truncado ni mal decodificado; el DDL y las consultas de introspección se ejecutan sin error de sintaxis en cada versión. La conexión, la introspección, el DDL, los tipos y el conteo se demuestran en la Etapa 4; L0 a L7 y la aprobación de cada fila, en la 5 (ajustado 2026-12-29, segundo Analyze, ER-22).
- **SC-002**: Para soportar estas versiones no hay ninguna lógica por motor fuera de `src/backend/plugins/mssql` y `src/backend/drivers/go/mssql`; fuera de ellos solo se agregan los campos y capabilities genéricos de NC-005.6. (ajustado 2026-12-28, Analyze, AN-44)
- **SC-003**: Toda conexión con TLS heredado o `trustServerCertificate` deja `security_event` e insignia roja.

## Supuestos

- Las imágenes/instaladores de VM para 2008–2016 se arman en la PC del usuario con Hyper-V a partir de scripts, con ediciones gratuitas e ISOs de evaluación (§29.9; ver el supuesto siguiente y 015 FR-036); las imágenes Docker oficiales existen solo desde 2017 y corren en cada PR; 2008–2016 corren nightly y antes de cada release.
- Las VM de 2008–2016 usan ediciones gratuitas: **SQL Server Developer** para 2014 y 2016 (donde exista, NC-005.3) y **Express** para 2008, 2008 R2 y 2012; además, las ISOs de evaluación de Windows Server (180 días; se recrean desde los scripts). No hay suscripción de Visual Studio. Los límites de Express (no incluye algunas funciones, por ejemplo SQL Server Agent, y tiene un tope de tamaño de 10 GB) aplican solo a esas tres versiones. Las pruebas que necesitan una función que Express no tiene se marcan «no aplica en esta edición», con motivo, y no bloquean la fila (NC-005.6).

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12 (opción recomendada): NC-005.1 — Se agrega SQL Server 2016 a la insignia «fuera de soporte» (su soporte extendido terminó el 14 de julio de 2026). La tabla de §29.1 pasa a ser **dato**, con fecha de fin de soporte por versión en el modelo de §29.2, y la insignia se calcula comparando con la fecha actual; actualizar la tabla es un cambio de datos, no de código.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-005.2 — Verificado: Go rechaza certificados firmados con SHA-1 desde 1.18 y retiró la opción `x509sha1` en 1.24. Salida: **fijar la huella SHA-256 del certificado del servidor** por perfil. El usuario la ve y la confirma la primera vez (como TOFU); a partir de ahí la conexión acepta ese certificado exacto y ningún otro, sin activar TLS 1.0/1.1. Se muestra con insignia ámbar «certificado heredado fijado» y queda en la traza.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-005.3 — Infraestructura de pruebas: un *runner* Windows propio con Hyper-V; las VM se construyen desde el repositorio con scripts (Packer) para que un agente pueda recrearlas. Licencias: SQL Server Express 2008 R2 y Developer (gratuita) donde exista; Windows Server de evaluación, recreado al vencer. Un dominio de pruebas (NC-003.2) en otra VM. **Una persona** provee y mantiene el equipo físico; los agentes mantienen los scripts (NC-011.6).]
- [RESUELTO 2026-12-12 (duplicada; se decide en NC-003.2): NC-005.4 — misma pregunta que NC-003.2.]
- [RESUELTO 2026-12-21 (opción recomendada, tercera auditoría, hallazgo H-01; pendiente de ratificar por Gerardo): NC-005.5 — `GODEBUG=tlsrsakex=1` (y quizá `x509negativeserial=1`) es de todo el proceso Go: con una sola instancia relajaría TLS para todas las conexiones del sidecar. Salida: el binario `dbm-driver-go` es uno, pero puede tener **una o más instancias** (011 FR-004); el perfil con `tls.allowLegacyProtocols` corre en una instancia dedicada que `engine` lanza con el `GODEBUG` solo en el entorno de ese proceso y con `tlsmin=1.0` en el DSN. Ninguna otra conexión usa esa instancia. La prueba de US1 AC4 verifica que otra conexión del mismo Run rechaza el intercambio de clave RSA. Tarea: 011 T036.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-44; pendiente de ratificar por Gerardo): NC-005.6 — **Alcance fuera del plugin y fila aprobada.** (1) Para soportar estas versiones no hay lógica por motor fuera de `src/backend/plugins/mssql` y `src/backend/drivers/go/mssql`. Fuera de ellos sí se agregan, como genéricos: `tls.allowLegacyProtocols`, el campo de la huella SHA-256 del certificado en `ConnectionProfile` (NC-005.2), los valores de `authMethod` (NC-003.2) y la capability `database_snapshot`. (2) Una fila de la matriz está aprobada cuando pasan todos los casos que la edición probada admite; los que Express no soporta se marcan «no aplica en esta edición», con motivo, y no bloquean. (3) La matriz suma SQL Server 2025 y la autenticación integrada/Kerberos.]
