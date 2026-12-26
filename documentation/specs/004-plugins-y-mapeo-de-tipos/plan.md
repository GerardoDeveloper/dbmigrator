# Plan de implementación: Plugins de dialecto y mapeo de tipos

**Rama**: `004-plugins-y-mapeo-de-tipos` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001, 003

## Resumen

Definir el contrato `DialectPlugin` (+ manifest/capabilities), el registro de plugins, la suite de contract tests compartida, el modelo de tipos canónicos y la matriz de mapeo; implementar los plugins SQLite y PostgreSQL primero (Fase 3), luego MySQL/MariaDB (4), SQL Server (solo dialecto y mapeo; su plano de datos va en el sidecar Go, 011) y Oracle (5), y MongoDB en la Etapa 10 (NC-004.6, tareas MongoDB de 013).

## Contexto técnico

**Lenguaje**: TypeScript estricto
**Dependencias**: drivers por motor según la matriz de `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`: TS (`pg`, `mysql2`, `oracledb` Thin, `better-sqlite3`), Go (`go-mssqldb`, `go-hdb`, Firebird) y Java (JDBC de Db2/Informix, SAP ASE, Teradata, `ojdbc8`, UCanAccess, Apache POI); MongoDB en la Etapa 10 (Go, ADR-0012). Versiones por fijar en la Etapa 0 de `documentation/ROADMAP.md`
**Pruebas**: contract tests (PG y SQLite en PR; resto en integración/nightly), property-based sobre mapeo y codificación
**Restricciones**: ningún driver ni nombre de motor fuera de `src/backend/plugins`

## Verificación de la constitución

| Principio | Estado |
|---|---|
| Constitución 1.10.1 | ✅ Se verifica contra la versión 1.10.1 (reauditoría 2026-12-19, hallazgo 36) |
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

## Seguimiento de complejidad

| Desviación | Por qué | Alternativa rechazada |
|---|---|---|
| Capas canónicas intermedias | N×N mapeos → N | Mapeo directo por par no escala |
