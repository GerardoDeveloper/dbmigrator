# Plan de implementación: Plugins de dialecto y mapeo de tipos

**Rama**: `004-plugins-y-mapeo-de-tipos` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001, 003

## Resumen

Definir el contrato `DialectPlugin` (+ manifest/capabilities), el registro de plugins, la suite de contract tests compartida, el modelo de tipos canónicos y la matriz de mapeo; implementar los plugins SQLite y PostgreSQL primero (Fase 3), luego MySQL/MariaDB (4), SQL Server y Oracle (5) y MongoDB (14, opcional).

## Contexto técnico

**Lenguaje**: TypeScript estricto
**Dependencias**: drivers por motor según la matriz de `specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`: TS (`pg`, `mysql2`, `oracledb` Thin, `better-sqlite3`), Go (`go-mssqldb`, `go-hdb`, Firebird) y Java (JDBC de Db2/Informix, SAP ASE, Teradata, `ojdbc8`, UCanAccess, Apache POI); MongoDB en v2. Versiones por fijar en la Etapa 0 de `ROADMAP.md`
**Pruebas**: contract tests (PG y SQLite en PR; resto en integración/nightly), property-based sobre mapeo y codificación
**Restricciones**: ningún driver ni nombre de motor fuera de `src/plugins`

## Verificación de la constitución

| Principio | Estado |
|---|---|
| II. Plugins/Open-Closed | ✅ (NC-004.1 amplía el contrato) |
| III. Integridad numérica/temporal | ⚠️ NC-004.4 |
| VIII. Pruebas primero | ✅ |

## Estructura de la documentación

```text
specs/004-plugins-y-mapeo-de-tipos/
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
src/plugins/{postgres,mysql,mssql,oracle,sqlite,mongodb}/   # estructura interna: manifest.ts, connection/, introspection/, reader/, writer/, ddl/, types/, errors/, probes/, hashing/, index.ts (§5)
src/plugins/_template/                                      # §7.6
src/plugins/registry.ts
src/application/ports/dialect/                              # puertos (§5)
src/domain/types/                                           # tipos canónicos (§5)
tests/contract/                                             # suite compartida (§5, §16.3)
```

## Seguimiento de complejidad

| Desviación | Por qué | Alternativa rechazada |
|---|---|---|
| Capas canónicas intermedias | N×N mapeos → N | Mapeo directo por par no escala |
