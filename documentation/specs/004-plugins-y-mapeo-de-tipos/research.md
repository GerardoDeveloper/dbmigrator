# Motores soportados y drivers

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §1.2 (líneas 52–63).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 1.2 Motores soportados

| Motor | Origen | Destino | Driver Node | Notas |
|---|---|---|---|---|
| PostgreSQL 12+ | Sí | Sí | `pg` + `pg-query-stream` + `pg-copy-streams` | COPY para carga masiva |
| MySQL 5.7+ / MariaDB 10.4+ | Sí | Sí | `mysql2` | INSERT multi-fila; `LOAD DATA LOCAL` solo vía stream controlado por la app (7.5) |
| SQL Server 2008+ (2008, 2008 R2, 2012, 2014, 2016, 2017, 2019, 2022 y posteriores) | Sí | Sí | `mssql` (tedious) | Bulk insert con `Table` de mssql; versiones antiguas según Sección 29 |
| Oracle 12c+ | Sí | Sí | `oracledb` (modo **Thin**, sin Instant Client) | `executeMany` para lotes |
| SQLite 3 | Sí | Sí | `better-sqlite3` | Módulo nativo: requiere rebuild para Electron |
| MongoDB 5+ (MVP+1) | Sí | Sí | `mongodb` | Mapeo documento↔relacional opcional en fase posterior |

MVP = PostgreSQL, MySQL/MariaDB, SQL Server, SQLite. Oracle y MongoDB en fases posteriores (ver Sección 18).
