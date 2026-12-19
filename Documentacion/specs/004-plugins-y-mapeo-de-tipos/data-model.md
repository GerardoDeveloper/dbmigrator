# Mapeo de tipos (canónico ⇄ motores)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §8 (líneas 839–888).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 8. MAPEO DE TIPOS

### 8.1 Tipos canónicos
`boolean, int16, int32, int64, uint64, decimal(p,s), float32, float64, char(n), varchar(n), text, nchar, nvarchar, binary(n), varbinary(n), blob, date, time, timestamp, timestamptz, interval, uuid, json, xml, enum, array, geometry, unknown`.

Cada conector implementa `toCanonical(nativeType)` y `fromCanonical(canonical)`. La conversión siempre pasa por el canónico: `origen → canónico → destino`.

### 8.2 Matriz base (implementar en `typeMatrix.ts` y documentar en `docs/TYPE_MAPPING.md`)

| Canónico | PostgreSQL | MySQL | SQL Server | Oracle | SQLite |
|---|---|---|---|---|---|
| boolean | boolean | tinyint(1) | bit | number(1) | integer |
| int16 | smallint | smallint | smallint | number(5) | integer |
| int32 | integer | int | int | number(10) | integer |
| int64 | bigint | bigint | bigint | number(19) | integer |
| uint64 | numeric(20) | bigint unsigned | decimal(20) | number(20) | text |
| decimal(p,s) | numeric(p,s) | decimal(p,s) | decimal(p,s) | number(p,s) | text (preserva precisión) |
| float32 | real | float | real | binary_float | real |
| float64 | double precision | double | float(53) | binary_double | real |
| char(n) | char(n) | char(n) | nchar(n) | char(n char) | text |
| varchar(n) | varchar(n) | varchar(n) | nvarchar(n) | varchar2(n char) | text |
| text | text | longtext | nvarchar(max) | clob | text |
| blob | bytea | longblob | varbinary(max) | blob | blob |
| date | date | date | date | date | text (ISO-8601) |
| time | time | time(6) | time(7) | interval day to second o varchar2 (LOSSY) | text |
| timestamp | timestamp | datetime(6) | datetime2(7) | timestamp | text (ISO-8601) |
| timestamptz | timestamptz | datetime(6) + conversión a UTC | datetimeoffset | timestamp with time zone | text (ISO-8601 con offset) |
| uuid | uuid | char(36) | uniqueidentifier | raw(16) o varchar2(36) | text |
| json | jsonb | json | nvarchar(max) + CHECK ISJSON | clob + IS JSON (o JSON en 21c+) | text |
| enum | tipo enum o varchar + CHECK | enum | varchar + CHECK | varchar2 + CHECK | text |
| array | tipo[] | json | nvarchar(max) (JSON) | clob (JSON) | text (JSON) |

### 8.3 Reglas de mapeo
- **Conversión con pérdida** (p. ej. `timestamptz → datetime`, `decimal(38) → number` limitado, `varchar(n)` mayor al máximo del destino, Oracle `''` = NULL): marcar como `LOSSY` y mostrar advertencia amarilla en Mapeo y en Revisión. Requiere aceptación explícita.
- **Tipo no soportado**: marcar `UNSUPPORTED` (rojo); bloquea la ejecución hasta que el usuario elija un tipo destino o excluya la columna.
- Longitudes: para `varchar(n)` considerar **bytes vs caracteres** (MySQL utf8mb4 = 4 bytes/char; Oracle `CHAR` semantics).
- Defaults: traducir los conocidos (`now()`, `CURRENT_TIMESTAMP`, `getdate()`, `sysdate`, `gen_random_uuid()`, `newid()`); los desconocidos se omiten con advertencia.
- Identity/autoincrement: crear como identity en destino y, tras la carga, **resincronizar secuencias** al `MAX(pk)+1` (PG `setval`, MSSQL `DBCC CHECKIDENT`, Oracle `ALTER TABLE ... MODIFY ... RESTART START WITH` en 12c+, MySQL `AUTO_INCREMENT`). Durante la carga, permitir insertar valores explícitos (`SET IDENTITY_INSERT ON` en MSSQL, `OVERRIDING SYSTEM VALUE` en PG).
- Nombres: respetar límites de longitud (Oracle 30 bytes antes de 12.2, 128 después; PG 63; MySQL 64; MSSQL 128). Si excede, truncar + hash corto y advertir.
- Palabras reservadas: siempre citar identificadores.
- Case sensitivity: opción `identifierCase` = `target_convention` por defecto (minúsculas en PG, mayúsculas en Oracle, conservar en SQL Server/MySQL), para que los nombres no requieran comillas al consultarlos después; `preserve`, `lower` y `upper` disponibles.
- **Casos especiales obligatorios** (cada uno con test de integración):
  - Enteros sin signo de MySQL: `int unsigned` → `int64`; `bigint unsigned` → `uint64` (en destinos sin unsigned, `decimal(20)` o `numeric(20)`).
  - Fechas cero de MySQL (`0000-00-00`, `2024-00-10`): no son fechas válidas; política configurable por columna: convertir a NULL (LOSSY, por defecto si la columna es nullable) o rechazar la fila.
  - `DATE` de Oracle **incluye hora**: se introspecta como `timestamp(0)`, no como `date`.
  - `datetime` de SQL Server tiene precisión de 1/300 s: se lee como `timestamp` con esa precisión; destino `datetime2` es exacto.
  - PostgreSQL `infinity`/`-infinity` en fechas y `NaN` en `numeric`: no tienen equivalente en la mayoría de los motores → LOSSY con política (NULL o rechazo).
  - `tinyint(1)` de MySQL: se propone como `boolean`; el preflight verifica con `SELECT 1 ... WHERE col NOT IN (0,1) LIMIT 1` (usa índice si existe, si no se limita a una muestra) y, si encuentra otros valores, cambia la propuesta a `int16` y avisa. El usuario puede elegir en Mapeo.
  - Columnas calculadas/generadas: no se insertan; se recrean como generadas en destino si la expresión es traducible, si no, como columnas normales con advertencia.
  - Oracle: cadena vacía = NULL (LOSSY declarada en ambos sentidos).
