# Interfaz del motor de migración

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §9.1 (líneas 894–906).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 9.1 Interfaz (caso de uso de alto nivel)

```ts
export interface MigrationEngine {
  preview(plan: MigrationPlan): Promise<Result<PlanPreview, PlanError>>;
  run(planVersionId: PlanVersionId, ctx: RunContext): Promise<Result<RunOutcome, RunError>>;
  resume(runId: RunId, ctx: RunContext): Promise<Result<RunOutcome, RunError>>;
  pause(runId: RunId): Promise<Result<void, RunError>>;      // efectivo en el próximo límite de lote
  cancel(runId: RunId): Promise<Result<void, RunError>>;
  emergencyStop(runId: RunId): Promise<Result<void, RunError>>;
  events(runId: RunId): AsyncIterable<DomainEvent>;
}
```
