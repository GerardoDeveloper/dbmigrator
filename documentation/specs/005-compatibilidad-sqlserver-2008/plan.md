# Plan de implementación: Compatibilidad SQL Server 2008 en adelante

**Rama**: `005-compatibilidad-sqlserver-2008` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 003 (TLS), 004 (plugin SQL Server)

## Resumen

Etapa 4 de `documentation/ROADMAP.md`. Extender el plugin de SQL Server (dialecto y mapeo en TS) y su driver Go para 2008+: detección de versión, TLS legacy acotado, SQL sin funciones modernas, mapeo de tipos específico, lectura consistente por snapshot y una matriz de pruebas dedicada.

## Contexto técnico

**Driver**: `go-mssqldb` en el sidecar Go `dbm-driver-go` (NC-011.1, todas las versiones de SQL Server); la versión TDS se negocia por versión del servidor (§29.1). La mención original a `tedious` queda reemplazada (ver `.specify/memory/supersede.md`)
**Pruebas**: integración contra imágenes/VM 2008 R2–2022; test estático de SQL permitido
**Restricciones**: TLS relajado solo por perfil; advertencia siempre visible

## Verificación de la constitución

*Verificada contra la constitución 1.12.1 (Arts. I a XX).*

| Principio | Estado |
|---|---|
| II. Arquitectura limpia y módulos genéricos (`lib`, 1.10.1) | ✅ Lo específico de SQL Server 2008 vive en el driver Go y en el plugin del motor; no hay nada que pueda escribirse sin conocer el motor, así que no se agrega nada a `lib` |
| V. Seguridad | ✅ TLS legacy acotado por perfil y auditado (el sidecar no relaja TLS por su cuenta, 011 T016) |
| VII. Producción | ✅ snapshot para lectura consistente |
| XIII. Eficiencia algorítmica | ✅ Introspección O(n), n = objetos, sin N+1; lectura *keyset* con `TOP (@n)`, O(n) en filas con memoria O(1) y sin `OFFSET`; `resolveFeatures` es O(1) |
| XX. Equipo (015 FR-044) | ✅ `expert-drivers-go` (TLS, huella, TDS, lector y carga), `expert-plugins-ts` (versión, dialecto y tipos), `expert-core-ts` (perfil y `security_event`), `expert-frontend-angular` (insignias y confirmación) |
| XVIII. Patrones de diseño (1.8.1) | ✅ Strategy para la lectura consistente (snapshot, `READ_COMMITTED_SNAPSHOT`, sin aislamiento) y para el TLS legacy por perfil, elegidas por *capabilities* de la versión detectada, no por `if` sobre el motor |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; una falla contra una versión concreta de SQL Server es ODD si es local, y corta a SDD si cambia el contrato con el sidecar Go |

## Estructura de la documentación

```text
documentation/specs/005-compatibilidad-sqlserver-2008/
├── spec.md · plan.md · quickstart.md · tasks.md
├── data-model.md                        # §29.2, §29.6
└── implementation-details/sqlserver-2008-en-adelante.md   # resto de §29
```

## Estructura del código fuente

```text
src/backend/plugins/mssql/                       # TS: solo dialecto y mapeo (manifest, version, introspection, ddl, types, errors)
src/backend/plugins/mssql/version/features.ts    # MssqlFeatures + resolveFeatures (§29.2)
src/backend/plugins/mssql/introspection/queries/ # QuerySet base 2008 + fragmentos opcionales (§29.2)
src/backend/plugins/mssql/types/                 # codec y matriz §29.6
src/backend/drivers/go/mssql/                        # Go (011 T015–T017, T030): TLS heredado, TDS, NTLM/SSPI/Kerberos, instancias con nombre, lector keyset TOP (@n), TEXTSIZE, snapshot (§29.4, §29.5) y carga masiva
tests/integration/                       # matriz mssql §29.9 (subcarpeta propuesta)
```
