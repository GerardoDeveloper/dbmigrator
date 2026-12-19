# Modelo de features por versión y tipos de SQL Server → canónico → PostgreSQL

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §29.2 (líneas 2751–2774); §29.6 (líneas 2797–2827).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 29.2 Modelo de *features* por versión (dato, no `if` dispersos)
Dentro del plugin se define `mssql/version/features.ts`: una tabla declarativa `feature → versión mínima` y una función pura `resolveFeatures(majorMinor, compatibilityLevel, edition)` que devuelve un objeto `MssqlFeatures` inmutable. Todo el plugin consulta ese objeto; prohibido comparar números de versión en otro lugar (regla de lint dentro del plugin).

| Feature | Disponible desde | Uso en el plugin | Alternativa en versiones anteriores |
|---|---|---|---|
| `datetime2`, `date`, `time`, `datetimeoffset`, `geography`, `geometry`, `hierarchyid`, `MERGE`, columnas *sparse*, FILESTREAM, TDS bulk load | 2008 | Base mínima | — |
| `SNAPSHOT` / `READ_COMMITTED_SNAPSHOT` | 2005 | Consistencia de lectura | — (si están desactivados, ver 29.5) |
| `OFFSET ... FETCH` | 2012 | No se usa (keyset con `TOP (@n)`) | — |
| `SEQUENCE` | 2012 | Introspección y resincronización de secuencias | Solo `IDENTITY` |
| `TRY_CONVERT`, `TRY_CAST`, `IIF`, `CONCAT`, `FORMAT`, `THROW` | 2012 | Prohibido usarlas en SQL generado si `< 2012` | `CASE`, `CONVERT` con validación previa, `RAISERROR` |
| `HASHBYTES('SHA2_256')` | 2012 | `ServerSideHasher` | Desactivar el hash del lado del servidor (se usa el canónico de la app) |
| `HASHBYTES` sin límite de 8.000 bytes de entrada | 2016 | `ServerSideHasher` | Desactivar en < 2016 |
| Always On (`sys.dm_hadr_*`, `IsHadrEnabled`) | 2012 | `LoadProbe` de lag y lectura desde secundarias legibles | Mirroring (`sys.database_mirroring`) y log shipping en modo standby |
| `sys.dm_os_sys_info.physical_memory_kb` | 2012 | Métricas | `physical_memory_in_bytes` en 2008/2008 R2 |
| `sys.dm_os_volume_stats` | 2008 R2 SP1 | Espacio libre en preflight | `xp_fixeddrives` solo si hay permiso; si no, advertencia "no verificable" |
| Tablas *memory-optimized* (`is_memory_optimized`) | 2014 | Introspección | Columna inexistente: no consultarla |
| `JSON` (`ISJSON`, `OPENJSON`), `STRING_SPLIT`, `DROP ... IF EXISTS`, tablas temporales del sistema (`temporal_type`), `sys.columns.is_hidden`, Always Encrypted, `COMPRESS` | 2016 | Introspección y DDL de destino | JSON como `nvarchar(max)` sin `CHECK ISJSON`; `IF OBJECT_ID(...) IS NOT NULL DROP ...` |
| `CREATE OR ALTER` | 2016 SP1 | No se usa en DDL generado | `IF OBJECT_ID ... DROP` + `CREATE` |
| `STRING_AGG`, `TRIM` | 2017 | No se usa | `FOR XML PATH` solo en introspección; `LTRIM(RTRIM())` |
| Colaciones UTF-8 (`_UTF8`) | 2019 | Decodificación de `varchar` | Code pages clásicas (29.4) |
| TDS 8.0 / TLS 1.3 (`encrypt: 'strict'`) | 2022 | Conexión | TDS 7.x con TLS 1.2 |

- **Consultas de introspección por rango de versión**: `mssql/introspection/queries/` contiene un *QuerySet* base válido en 2008 (solo `sys.*` disponibles desde 2005) y fragmentos opcionales que se agregan según `MssqlFeatures` (columnas temporales, memory-optimized, ocultas, Always Encrypted). Nunca se referencia una columna o vista que no exista en la versión conectada.
- **Nivel de compatibilidad** de la base (`compatibility_level` 80 a 170): el DDL y las consultas generadas usan la sintaxis común al **mínimo** entre la versión del servidor y el nivel de compatibilidad de la base (por ejemplo, una base en nivel 90 sobre 2008 se trata como 2005 para la sintaxis).

### 29.6 Tipos de SQL Server (todas las versiones) → canónico → PostgreSQL
| SQL Server | Canónico | PostgreSQL | Fidelidad / regla |
|---|---|---|---|
| `bit` | boolean | `boolean` | EXACT |
| `tinyint` (0–255, sin signo) | int16 | `smallint` | EXACT |
| `smallint` / `int` / `bigint` | int16 / int32 / int64 | `smallint` / `integer` / `bigint` | EXACT |
| `decimal(p,s)` / `numeric(p,s)` | decimal(p,s) | `numeric(p,s)` | EXACT |
| `money` / `smallmoney` | decimal(19,4) / decimal(10,4) | `numeric(19,4)` / `numeric(10,4)` | EXACT (no usar el tipo `money` de PG) |
| `float(n)` / `real` | float64 / float32 | `double precision` / `real` | EXACT |
| `datetime` | timestamp(3) con precisión 1/300 s | `timestamp(3)` | EXACT en valor (los milisegundos ya vienen redondeados a .000/.003/.007) |
| `smalldatetime` | timestamp(0) | `timestamp(0)` | EXACT (precisión de minuto) |
| `datetime2(n)` | timestamp(n) | `timestamp(min(n,6))` | LOSSY si n = 7 (PG tiene microsegundos; se pierde el dígito de 100 ns) |
| `datetimeoffset(n)` | timestamptz | `timestamptz` | LOSSY: PG no conserva el offset original (se normaliza a UTC); opción de guardar el offset en una columna adicional `<col>_offset smallint` |
| `date` / `time(n)` | date / time | `date` / `time(min(n,6))` | EXACT / LOSSY si n = 7 |
| `char` / `varchar` / `text` (no Unicode) | char / varchar / text | `char` / `varchar` / `text` | EXACT tras decodificar la code page (29.4) |
| `nchar` / `nvarchar` / `ntext` | char / varchar / text | `char` / `varchar` / `text` | EXACT; la longitud de SQL Server está en pares de bytes UTF-16, la de PG en caracteres (los caracteres suplementarios —emoji— ocupan 2 unidades en SQL Server) |
| `varchar(max)` / `nvarchar(max)` | text | `text` | EXACT |
| `binary` / `varbinary` / `varbinary(max)` / `image` | binary / blob | `bytea` | EXACT; `> lobInlineThresholdBytes` en stream |
| `uniqueidentifier` | uuid | `uuid` | EXACT; normalizar a minúsculas. El **orden** difiere entre SQL Server y PG: digest multiset para L2 (9.6) |
| `xml` | xml | `xml` | EXACT en contenido; SQL Server no conserva la declaración ni los espacios no significativos, así que la comparación L4 usa XML canónico |
| `timestamp` / `rowversion` | binary(8) | `bytea` | Por defecto **excluida** (no se puede insertar y pierde sentido en el destino); opción de migrarla como `bytea` informativa |
| `sql_variant` | — | `text` + columna `<col>_basetype text` | UNSUPPORTED por defecto; opción LOSSY: leer `SQL_VARIANT_PROPERTY(col,'BaseType')` y el valor convertido a texto con formato canónico |
| `hierarchyid` | text | `text` (o `ltree` si la extensión existe y el usuario lo elige) | LOSSY: se lee con `col.ToString()` en la consulta (el driver no decodifica el binario CLR) |
| `geography` / `geometry` | geometry | `geography` / `geometry` de **PostGIS** si la extensión está instalada (RDS la soporta); si no, `bytea` WKB | Se lee con `col.STAsBinary()` + `col.STSrid`; geography se valida con SRID 4326 u otro declarado. Extensión ausente → advertencia y propuesta de instalarla (lo hace el DBA) |
| Tipos alias (`CREATE TYPE ... FROM`) | tipo base | según tipo base | Se resuelven al tipo base en la introspección |
| Tipos CLR definidos por el usuario | — | — | UNSUPPORTED (se pide excluir la columna o convertirla en la consulta) |
| `IDENTITY` | atributo | `GENERATED BY DEFAULT AS IDENTITY` | Resincronizar con `setval` al final |

Colaciones: SQL Server suele usar colaciones **insensibles a mayúsculas y acentos** (`_CI_AS`, `_CI_AI`); PostgreSQL compara de forma sensible por defecto. Consecuencias que el plugin y el preflight deben resolver:
- Las PK/unique de texto que en SQL Server son únicas sin distinguir mayúsculas pueden no serlo en PG y viceversa (preflight de colisiones de 9.2).
- Las consultas de la aplicación que dependían de la comparación insensible pueden cambiar de comportamiento: el reporte recomienda colaciones ICU no deterministas (`CREATE COLLATION ... (provider = icu, deterministic = false)`) o `citext`, sin aplicarlas automáticamente.
