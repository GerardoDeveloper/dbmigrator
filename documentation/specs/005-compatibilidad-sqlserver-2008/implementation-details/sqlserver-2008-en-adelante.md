# Compatibilidad extendida con SQL Server 2008 en adelante (resto de la sección)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §29 (encabezado) (líneas 2730–2734); §29.1 (líneas 2736–2749); §29.3 (líneas 2776–2781); §29.4 (líneas 2783–2789); §29.5 (líneas 2791–2795); §29.7 (líneas 2829–2833); §29.8 (líneas 2835–2841); §29.9 (líneas 2843–2847); §29.10 (líneas 2849–2854).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 29. COMPATIBILIDAD EXTENDIDA CON SQL SERVER 2008 EN ADELANTE

> Objetivo: el plugin `mssql` soporta como **origen y destino** todas las versiones desde **SQL Server 2008** (10.0) hasta la más reciente, en todas sus ediciones (Express, Web, Standard, Enterprise, Developer, Datacenter), incluidas las bases con niveles de compatibilidad antiguos. Todo lo de esta sección vive **exclusivamente** en `src/plugins/mssql`; el núcleo no cambia.
>
> Referencias: versiones TDS soportadas por tedious ([tedious README](https://github.com/tediousjs/tedious/blob/master/README.md), [opción `tdsVersion`](http://tediousjs.github.io/tedious/api-connection.html)); soporte de TLS 1.2 en versiones antiguas ([Microsoft Learn](https://learn.microsoft.com/en-us/troubleshoot/sql/database-engine/connect/tls-1-2-support-microsoft-sql-server), [anuncio de Microsoft](https://techcommunity.microsoft.com/blog/sqlserver/tls-1-2-support-for-sql-server-2008-2008-r2-2012-and-2014/384613)).

### 29.1 Versiones y detección
| Versión | Major (`ProductVersion`) | TDS | Estado de soporte de Microsoft |
|---|---|---|---|
| SQL Server 2008 | 10.0 | 7.3.A | Fuera de soporte |
| SQL Server 2008 R2 | 10.50 | 7.3.B | Fuera de soporte |
| SQL Server 2012 | 11 | 7.4 | Fuera de soporte |
| SQL Server 2014 | 12 | 7.4 | Fuera de soporte |
| SQL Server 2016 | 13 | 7.4 | Soporte extendido según ciclo de vida de Microsoft |
| SQL Server 2017 / 2019 / 2022 / posteriores | 14 / 15 / 16 / ≥ 17 | 7.4 (8.0 opcional en 2022+) | Vigentes |

- `manifest.supportedVersions = { min: '10.0' }`.
- **Detección**: conectar con `tdsVersion: '7_4'` (tedious negocia hacia abajo si el servidor no la soporta); si el login falla por error de protocolo, reintentar con `7_3_B` y luego `7_3_A`, registrando el intento en las trazas. La versión negociada se guarda en el perfil como sugerencia (`extraOptions.tdsVersion`) para próximas conexiones.
- Tras conectar, leer: `SERVERPROPERTY('ProductVersion')`, `'ProductLevel'` (SP), `'Edition'`, `'EngineEdition'`, `'Collation'`, `'IsHadrEnabled'` (puede ser NULL en < 2012) y `sys.databases.compatibility_level`, `snapshot_isolation_state`, `is_read_committed_snapshot_on`, `recovery_model_desc` de la base.
- Mostrar en Conexiones y en Revisión: versión, edición, service pack y una insignia ámbar **"Versión fuera de soporte de Microsoft"** para 2008–2014 (informativa, no bloqueante).

### 29.3 Conexión y seguridad en versiones antiguas
- **TLS 1.2**: 2008, 2008 R2, 2012 y 2014 lo soportan solo con las actualizaciones publicadas por Microsoft en 2016 (servidor y, si aplica, cliente). El preflight intenta TLS 1.2 con `verify-full`; si falla el handshake, el diagnóstico de conexión lo explica: "El servidor no acepta TLS 1.2. Instalá la actualización de TLS 1.2 para SQL Server <versión> o usá un túnel SSH/VPN".
- **Certificados**: muchos servidores antiguos usan el certificado autofirmado que genera SQL Server. Opciones en orden de preferencia: (1) instalar un certificado válido en el servidor; (2) cargar la CA o el certificado del servidor como `caPath` y validar con `verify-ca`; (3) `trustServerCertificate: true` solo con confirmación explícita, insignia roja y registro en `security_event`.
- **Modo TLS heredado** (último recurso, desactivado por defecto): nuevo campo `tls.allowLegacyProtocols: boolean` (por defecto `false`) en `ConnectionProfile` que habilita TLS 1.0/1.1 solo para esa conexión (`secureContext` con `minVersion: 'TLSv1'` y `ciphers: 'DEFAULT@SECLEVEL=0'`, nunca de forma global). Requiere: entorno distinto de producción **o** túnel SSH/VPN activo, confirmación en "Zona de riesgo", insignia roja "Cifrado obsoleto" en todas las pantallas y en el reporte. Test que verifica que la configuración no afecta a otras conexiones.
- **Autenticación**: SQL (usuario/contraseña) y **NTLM** de Windows (tipo `ntlm` de tedious: dominio, usuario, contraseña), muy comunes en instalaciones 2008. Autenticación integrada (SSO con la sesión de Windows) **no** se soporta en v1 porque requiere un driver nativo ODBC; se documenta como mejora futura. Ajustar `authMethod` a `['password', 'ntlm', 'kerberos', 'none']` y mostrar en el formulario solo los métodos que declare el manifest.
- **Instancias con nombre** (`SERVIDOR\\SQLEXPRESS`): soportar `instanceName` (resolución por SQL Browser, UDP 1434) o puerto fijo; el diagnóstico de conexión prueba ambos e informa cuál funcionó.

### 29.4 Lectura correcta de datos en versiones antiguas
- **`SET TEXTSIZE 2147483647`** al abrir cada sesión: sin esto, los tipos `text`, `ntext` e `image` pueden llegar **truncados** sin error (falla silenciosa típica). Test de integración con valores de 10 MB.
- **Code pages de `varchar`/`char`/`text`**: los tipos no Unicode se almacenan en la code page de la colación de la columna (por ejemplo `Modern_Spanish_CI_AS` y `SQL_Latin1_General_CP1_CI_AS` → Windows-1252). El codec del plugin decodifica según la colación **de cada columna** (no la del servidor) a UTF-8. Tests con `ñ`, `á`, `ü`, `€`, `¿`, comillas tipográficas y caracteres no representables. En el destino PostgreSQL todo es UTF-8.
- **Opciones de sesión fijas**: `SET ANSI_NULLS ON; SET QUOTED_IDENTIFIER ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON; SET CONCAT_NULL_YIELDS_NULL ON; SET XACT_ABORT ON; SET LOCK_TIMEOUT 2000; SET DEADLOCK_PRIORITY LOW; SET DATEFORMAT ymd`. `SET LANGUAGE us_english` para que los mensajes de error sean clasificables.
- **Conteos y tamaños**: `sys.dm_db_partition_stats` si hay `VIEW DATABASE STATE`; si no, `sys.partitions.rows` (sin permisos especiales) marcado como estimación.
- **Keyset**: `SELECT TOP (@n) ... WHERE <expansión de PK> ORDER BY <pk>` (válido desde 2005); `OPTION (RECOMPILE)` opcional si el preflight detecta *parameter sniffing* en el `EXPLAIN` (`SET SHOWPLAN_XML ON`).
- **Columnas especiales**: las columnas calculadas no se leen para insertar (se recrean o se materializan según 8.3); las *sparse* y los *column sets* se leen como columnas normales; FILESTREAM se lee como `varbinary(max)` en stream.

### 29.5 Consistencia de lectura en versiones antiguas
- Si `snapshot_isolation_state = ON`: modo `SNAPSHOT` (igual que versiones nuevas).
- Si está desactivado: **la herramienta nunca cambia la configuración de la base de producción**. Se usa `per_chunk` con `READ COMMITTED` y lecturas por chunk indexado cortas, y L7 (drift) informa los cambios. Se informa en Revisión que activar `ALLOW_SNAPSHOT_ISOLATION` es una decisión del DBA (impacto en `tempdb`).
- **Edición Enterprise/Developer (todas las versiones desde 2005)**: opción avanzada, desactivada por defecto, **"Leer desde un database snapshot"**: la herramienta crea `CREATE DATABASE <db>_dbm_snap_<runId> ON (...) AS SNAPSHOT OF <db>` (requiere permiso `CREATE DATABASE` y espacio en disco para las páginas modificadas), lee desde el snapshot (punto en el tiempo exacto sin transacciones largas) y lo elimina al terminar o en el rollback. Es una escritura en el servidor de origen: se muestra en Revisión, requiere confirmación, se registra en `ddl_statement` y en `security_event`, y aparece en el plan de contingencia (eliminación del snapshot si el Run se cancela o falla). Capability nueva: `consistency` incluye `'database_snapshot'` solo si la edición lo permite.
- **Réplicas**: en 2008/2008 R2 no hay secundarias legibles de Always On; se admite como origen una base en *log shipping* modo `STANDBY` (solo lectura) o un database snapshot sobre el *mirror*. El `LoadProbe` mide el retraso con `msdb.dbo.log_shipping_monitor_secondary` o `sys.database_mirroring` según corresponda.

### 29.7 SQL Server antiguo como **destino**
- DDL generado compatible con el mínimo de 29.2: sin `DROP IF EXISTS`, sin `CREATE OR ALTER`, sin `SEQUENCE` en < 2012, JSON como `nvarchar(max)` sin `CHECK ISJSON` en < 2016.
- Staging-swap con `sp_rename` dentro de una transacción (soportado desde 2005).
- Upsert con `MERGE ... WITH (HOLDLOCK)` (desde 2008).
- Carga con TDS bulk load (`request.bulk`) o `INSERT` multi-fila de hasta 1.000 filas por `VALUES` y 2.100 parámetros.

### 29.8 Preparación de AWS RDS PostgreSQL como destino (caso típico de modernización)
- Usuario de destino con los permisos mínimos sobre el esquema (no hace falta `rds_superuser` para `COPY FROM STDIN`).
- TLS `verify-full` con el bundle de CA de AWS (`global-bundle.pem`) cargado como `caPath`.
- Extensiones necesarias (`postgis`, `citext`, `ltree`) instaladas previamente por el DBA si el mapeo las usa; el preflight las verifica con `pg_extension` y bloquea la tabla afectada si faltan.
- Preflight específico del destino: clase de instancia, almacenamiento libre (`FreeStorageSpace` no es accesible por SQL: se pide al usuario confirmarlo o se estima con `pg_database_size`), `max_connections`, `max_wal_size` y retención de backups automáticos.
- Recomendación en Revisión: ejecutar la herramienta en una instancia EC2 de la misma región/VPC que RDS, con VPN o Direct Connect hacia el SQL Server de origen; abrir el *security group* de RDS solo para esa máquina.
- Para cargas muy grandes: sugerir (sin aplicar) desactivar temporalmente Multi-AZ y backups automáticos durante la carga inicial y aumentar IOPS provisionados; son decisiones del equipo de infraestructura y quedan como checklist en Revisión.

### 29.9 Testing de versiones antiguas
- Las imágenes Docker oficiales para Linux existen solo desde SQL Server 2017. Para **2008, 2008 R2, 2012, 2014 y 2016** se usa un *runner* Windows self-hosted o máquinas virtuales (Vagrant + Hyper-V/VirtualBox) con ediciones Express instaladas y el dataset de fixtures (16.4). Las imágenes de VM o instaladores los provee el equipo (no se descargan de fuentes no oficiales).
- Matriz de integración del plugin `mssql`: {2008, 2008 R2, 2012, 2014, 2016, 2017, 2019, 2022} × {origen, destino} × {TLS 1.2 verify-full, TLS 1.2 verify-ca, autofirmado con `trustServerCertificate`, TLS heredado (solo 2008 sin parche)} × {auth SQL, NTLM}. Las versiones 2017+ corren en cada PR con Docker; 2008–2016, en el pipeline nightly y antes de cada release.
- Casos obligatorios específicos: truncamiento por `TEXTSIZE`, code pages (Windows-1252 y otras), `datetime` 1/300 s, `datetime2(7)`, `datetimeoffset`, `sql_variant`, `hierarchyid`, `geography`, `rowversion`, colaciones CI/AS con PK que difieren solo en mayúsculas, base con nivel de compatibilidad 90 sobre 2008, instancia con nombre, ausencia de `VIEW DATABASE STATE`, database snapshot (Enterprise/Developer).
- **Regla**: una versión solo se declara soportada en la UI y en la documentación cuando pasa toda su fila de la matriz; mientras tanto se muestra como "Compatibilidad experimental" (28.3 #35).

### 29.10 Criterios de aceptación (agregar a la Fase 4, `AC-F4-SQL2008-*`)
- Migración completa SQL Server 2008 (sin parche de TLS, vía túnel SSH) → RDS PostgreSQL 16 de un dataset con todos los tipos de 29.6: L0–L7 en verde o con advertencias LOSSY explicadas.
- Lo mismo desde 2008 R2, 2012, 2014 y 2016 con TLS 1.2 `verify-full`.
- Ningún texto truncado, ningún carácter mal decodificado (comparación byte a byte del UTF-8 esperado).
- El SQL generado para cada versión se ejecuta sin errores de sintaxis en esa versión (test que ejecuta todo el DDL y las consultas de introspección contra cada versión).
- Ningún archivo fuera de `src/plugins/mssql` fue modificado para soportar estas versiones (salvo el campo genérico `tls.allowLegacyProtocols` y la capability `database_snapshot`, documentados en `DECISIONS.md`).
