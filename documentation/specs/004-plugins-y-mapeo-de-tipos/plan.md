# Plan de implementación: Plugins de dialecto y mapeo de tipos

**Rama**: `004-plugins-y-mapeo-de-tipos` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001, 003

## Resumen

Definir el contrato `DialectPlugin` (+ manifest/capabilities), el registro de plugins, la suite de contract tests compartida, el modelo de tipos canónicos y la matriz de mapeo; implementar los plugins SQLite y PostgreSQL primero (Fase 3), luego MySQL/MariaDB (4), SQL Server (solo dialecto y mapeo; su plano de datos va en el sidecar Go, 011) y Oracle (5), y MongoDB en la Etapa 10 (NC-004.6, tareas MongoDB de 013).

## Contexto técnico

**Lenguaje**: TypeScript estricto
**Dependencias**: drivers por motor según la matriz de `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`: TS (`pg`, `mysql2`, `oracledb` Thin, `better-sqlite3`), Go (`go-mssqldb`, `go-hdb`, Firebird) y Java (JDBC de Db2/Informix, SAP ASE, Teradata, `ojdbc8`, UCanAccess, Apache POI); MongoDB en la Etapa 10 (Go, a confirmar con el ADR (013 T019); ADR-0012) (ajustado 2026-12-29, tercer Analyze, TA-36). Versiones por fijar en la Etapa 0 de `documentation/ROADMAP.md`
**Pruebas**: contract tests (PG y SQLite en PR; resto en integración/nightly), property-based sobre mapeo y codificación
**Restricciones**: ningún nombre de motor fuera de `src/backend/plugins` y `src/backend/drivers`; ningún driver TS fuera de `src/backend/plugins`

## Verificación de la constitución

| Principio | Estado |
|---|---|
| Constitución 1.12.2 (Arts. I a XX) | ✅ Se verifica contra la versión 1.12.2 (Analyze, AN-41) |
| XIII. Eficiencia algorítmica | ✅ Introspección O(n), n = tablas, columnas y claves, con consultas por conjunto y sin N+1; mapeo O(n), n = columnas; dependencias de objetos O(v + e) |
| XX. Equipo (015 FR-044) | ✅ `expert-plugins-ts` (plugins, dialectos, tipos), `expert-core-ts` (puertos en `application` y tipos en `domain`) |
| II. Plugins/Open-Closed y módulos genéricos (`lib`) | ✅ (NC-004.1 y NC-004.11 amplían el contrato). Un plugin puede importar `lib` (por ejemplo, para el quoting genérico o el *token bucket*), pero `lib` no conoce motores ni `DialectPlugin` |
| III. Integridad numérica/temporal | ✅ NC-004.4 resuelta: nanosegundos y sin `nchar`/`nvarchar` canónicos (ver `spec.md` y `supersede.md`) |
| VIII. Pruebas primero | ✅ |
| XVIII. Patrones de diseño (1.8.1) | ✅ Strategy en el corazón de la feature: un plugin de dialecto y un mapeo de tipos por motor, elegidos por registro o *capabilities*, con la misma suite de *contract tests*. Prohibida la Factory con `switch` por motor |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; cambiar un puerto de `DialectPlugin` es cambiar un contrato y va por SDD (nunca por ODD) |

## Estructura de la documentación

```text
documentation/specs/004-plugins-y-mapeo-de-tipos/
├── spec.md · plan.md · quickstart.md · tasks.md
├── research.md                         # §1.2 (motores soportados)
├── data-model.md                       # §8 tipos canónicos y mapeo
├── contracts/puertos-del-plugin-de-dialecto.md   # §7.0, §7.1
└── implementation-details/
    ├── reglas-obligatorias-de-conectores.md      # §7.2–7.4
    ├── buenas-practicas-por-motor.md             # §7.5
    └── guia-para-agregar-un-motor.md             # §7.6
```

## Estructura del código fuente

```text
src/backend/plugins/{postgres,mysql,mssql,oracle,sqlite,mongodb}/   # estructura interna: manifest.ts, connection/, introspection/, reader/, writer/, ddl/, types/, errors/, probes/, hashing/, index.ts (§5). En `mssql` solo viven dialecto y mapeo (manifest, ddl, types, errors); conexión, lector y escritor están en `src/backend/drivers/go/mssql` (011); `mongodb` es de la Etapa 10
src/backend/plugins/_template/                                      # §7.6
src/backend/plugins/registry.ts
src/backend/application/ports/dialect/                              # puertos (§5)
src/backend/domain/types/                                           # tipos canónicos (§5)
tests/contract/                                             # suite compartida (§5, §16.3)
```

## Matriz puerto × motor × etapa (T022 y T024)

El número es la etapa del ROADMAP en la que la celda queda resuelta. Cada celda tiene una sola etapa. T022 y T024 completan cada celda con «implementado» o «Null Object» y la *capability* que lo explica.

| Puerto | PostgreSQL | MySQL/MariaDB | SQLite | Oracle 12.1+ | SQL Server |
|---|---|---|---|---|---|
| `PermissionProbe` | 3 | 3 | 3 | 3 | 4 |
| `CollationInspector` | 3 | 3 | 3 | 3 | 4 |
| `RowCounter` | 3 | 3 | 3 | 3 | 4 (driver Go) |
| `QueryPlanInspector` | 3 | 3 | 3 | 3 | 4 |
| `LoadProbe` | 3 | 3 | 3 | 3 | 4 |
| `AtomicRenamer` (T024 a) | 3 | 3 | 3 | 3 | 4 (SQL de 005 T013) |
| `StagingMerger` (T024 a) | 3 | 3 | 3 | 3 | 4 (SQL de 005 T013, driver Go) |
| `ProgrammableObjects` (T024 a) | 3 | 3 | 3 | 3 | 4 |
| `SnapshotManager` (T024 a) | 3 | 3 | 3 | 3 | 4 (005 T009, driver Go) |
| `BackupProvider` (T024 b) | 5 | 5 | 5 | 5 | 5 |

El preflight de réplica de PostgreSQL (NC-004.7) es T023, Etapa 3. El puerto genérico de preflight lo define T001.

## Seguimiento de complejidad

| Desviación | Por qué | Alternativa rechazada |
|---|---|---|
| Capas canónicas intermedias | N×N mapeos → N | Mapeo directo por par no escala |
