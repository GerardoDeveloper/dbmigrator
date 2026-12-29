# Plan de implementación: Trazabilidad completa y reportes

**Rama**: `002-trazabilidad-y-reportes` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001 (puertos, IPC, protocolo, App DB)

## Resumen

Implementar el `TraceStore` (puerto + adaptador SQLite + adaptador SQL genérico), el `TraceWriter` con lotes/journal/`Ack`, el DDL normalizado de §23.3 con triggers *append-only* y cadena HMAC, los casos de uso de reporte (`BuildReport`, `ExportReport`, `VerifyReportSignature`) con sus renderizadores, y las pantallas de Resultados e Historial.

## Contexto técnico

**Lenguaje/versión**: TypeScript estricto
**Dependencias principales**: `better-sqlite3`, `pino`, Zod 4; PDF: maquetador Rust como proceso hijo del shell (feature 012, FR-015), que recibe el modelo del reporte ya redactado en el mismo esquema JSON que usa el HTML
**Almacenamiento**: `userData/trace/trace.db` (WAL), archivos rotados `trace-<fecha>.db`, *journal* `trace-journal-<runId>.ndjson`
**Pruebas**: Vitest `native` (SQLite real con el Node 24.21.0 empaquetado), contract tests del `TraceStore`, E2E de Resultados/Historial, tests de «canarios» para fuga de secretos
**Tipo de proyecto**: módulo de infraestructura + casos de uso + pantallas Angular
**Restricciones**: escritor único (main); sin datos de filas ni secretos; HTML del reporte sin scripts ni recursos externos

## Verificación de la constitución

| Principio | Estado | Nota |
|---|---|---|
| Constitución 1.12.2 (Arts. I a XX) | ✅ | Se verifica contra la versión 1.12.2 (Analyze, AN-41) |
| XIII. Eficiencia algorítmica | ✅ | Verificar la cadena HMAC, reimportar el *journal*, purgar y exportar trazas son O(n), n = eventos, en *streaming*. `BuildReport` es O(n), n = tablas, chunks y eventos, con lecturas paginadas y sin N+1 |
| XX. Equipo (015 FR-044) | ✅ | `expert-core-ts` (TraceStore, reportes, IPC), `expert-shell-rust` (PDF), `expert-frontend-angular` (Resultados e Historial) |
| II. Capas y módulos genéricos (`lib`) | ✅ | El HMAC y la cadena de eventos *append-only* genéricos pueden ir en `lib/` (sin conocer Runs ni motores); `infrastructure/trace-store/` y `infrastructure/crypto/` los adaptan. Los errores de `lib` se traducen a `Result` en la capa que los usa |
| V. Seguridad | ✅ | Redacción y cifrado de PK sensibles; las claves por instalación y por Run son distintas, y las PK se cifran con la clave de datos del Run (NC-008.6) |
| VI. Trazabilidad | ✅ | Intención previa, `Ack` crítico |
| VII. Producción | ✅ | NC-002.3 resuelta: `batch` es obligatorio en todos los niveles, con las columnas que necesita la recuperación de commits inciertos |
| VIII. Pruebas | ✅ | Tests de triggers, cadena HMAC, journal, canarios |
| XVIII. Patrones de diseño | ✅ | Strategy por **formato de reporte** (HTML, PDF, JSON: variantes intercambiables con los mismos *contract tests*); Repository para el TraceStore con escritor único en main. Sin Singleton global ni E/S en `domain` |
| XIX. SDD/ODD | ✅ | Se construye por SDD; un defecto del esquema de `trace.db` o del reporte cambia un contrato y corta a SDD |

## Estructura de la documentación

```text
documentation/specs/002-trazabilidad-y-reportes/
├── spec.md · plan.md · quickstart.md · tasks.md
├── data-model.md                       # §23 completo (DDL, niveles, retención, vistas)
└── implementation-details/
    ├── reporte-final.md                # §24
    └── pantallas-resultados-historial-y-diagnostico.md   # §11.9, §11.10, §15.7
```

## Estructura del código fuente

```text
src/backend/application/ports/TraceStore.ts
src/backend/application/use-cases/reporting/{BuildReport,ExportReport,VerifyReportSignature}.ts
src/backend/infrastructure/trace-store/sqlite/       # adaptador por defecto + migraciones SQL
src/backend/infrastructure/trace-store/sql-generic/  # BD externa vía plugin (DdlDialect)
src/backend/infrastructure/crypto/                   # HMAC, SHA-256
src/backend/main/ipc/controllers/{reports,history,trace}.ts
src/frontend/features/{results,history}/
```

## Decisiones de diseño relevantes

- Catálogos sembrados desde constantes (`RUN_STATUSES`, etc.) con test de coincidencia.
- Triggers `trg_security_no_update/no_delete` y `trg_transition_no_update/no_delete` (SQLite); en adaptadores externos, equivalentes por dialecto.
- Vistas de *read model* (CQRS liviano) para reportes e historial; los casos de uso de escritura no dependen de ellas.
- Rotación firmada del archivo: el primer `security_event` del nuevo archivo referencia el último HMAC del anterior.

## Seguimiento de complejidad

| Desviación | Por qué se necesita | Alternativa rechazada |
|---|---|---|
| Journal local además de SQLite | «No se migran datos sin trazabilidad» ante `trace.db` caído | Abortar el Run perdería el avance |
| Adaptador SQL genérico | Auditoría corporativa centralizada | Solo SQLite no cubre el requisito opcional de §23.1 |
