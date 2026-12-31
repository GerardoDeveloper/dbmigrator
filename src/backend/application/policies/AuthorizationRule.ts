// Regla de autorización operativa (001 T059, NC-001.9): el punto de extensión de OperationAuthorizer. Cada tarea dueña
// suma la suya en el composition root: entorno y checklist de producción (009 T005), confirmación tipada (003 T016 y
// 006 T013), ventana de mantenimiento (009 T009), bloqueo de destino (007 T025), backup en estrategias destructivas
// (009 T004 y T005, 007 T022) y aprobaciones de la CLI (016 T028). T059 no trae ninguna regla concreta.
import type { AuthorizationRequest } from '@application/ports/OperationAuthorizer';

/** Veredicto de una regla: da permiso o rechaza con un código constante en mayúsculas (`TARGET_LOCKED`). */
export type RuleVerdict = { readonly allowed: true } | { readonly allowed: false; readonly code: string };

/**
 * Una condición que el pedido tiene que cumplir. Una regla que no aplica al pedido da permiso: la conjunción de todas
 * decide, así que el orden de la lista no cambia el resultado.
 */
export interface AuthorizationRule {
  /** Nombre estable en minúsculas con guiones (`target-lock`); queda en el registro. */
  readonly name: string;
  evaluate(request: AuthorizationRequest, signal: AbortSignal): Promise<RuleVerdict>;
}
