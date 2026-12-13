# Plan de implementación: Compatibilidad SQL Server 2008 en adelante

**Rama**: `005-compatibilidad-sqlserver-2008` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 003 (TLS), 004 (plugin SQL Server)

## Resumen

Extender el plugin de SQL Server para 2008+: detección de versión, TLS legacy acotado, SQL sin funciones modernas, mapeo de tipos específico, lectura consistente por snapshot y una matriz de pruebas dedicada.

## Contexto técnico

**Driver**: `go-mssqldb` en el sidecar Go `dbm-driver-go` (NC-011.1, todas las versiones de SQL Server); la versión TDS se negocia por versión del servidor (§29.1). La mención original a `tedious` queda reemplazada (ver `.specify/memory/supersede.md`)
**Pruebas**: integración contra imágenes/VM 2008 R2–2022; test estático de SQL permitido
**Restricciones**: TLS relajado solo por perfil; advertencia siempre visible

## Verificación de la constitución

| Principio | Estado |
|---|---|
| V. Seguridad | ⚠️ TLS legacy (acotado y auditado) |
| VII. Producción | ✅ snapshot para lectura consistente |

## Estructura de la documentación

```text
specs/005-compatibilidad-sqlserver-2008/
├── spec.md · plan.md · quickstart.md · tasks.md
├── data-model.md                        # §29.2, §29.6
└── implementation-details/sqlserver-2008-en-adelante.md   # resto de §29
```

## Estructura del código fuente

```text
src/plugins/mssql/                       # estructura interna según §5
src/plugins/mssql/version/features.ts    # MssqlFeatures + resolveFeatures (§29.2)
src/plugins/mssql/introspection/queries/ # QuerySet base 2008 + fragmentos opcionales (§29.2)
src/plugins/mssql/connection/            # TLS heredado, TDS, NTLM, instancias con nombre
src/plugins/mssql/reader/                # keyset TOP (@n), TEXTSIZE, snapshot (§29.4, §29.5)
src/plugins/mssql/types/                 # codec y matriz §29.6
tests/integration/                       # matriz mssql §29.9 (subcarpeta propuesta)
```
