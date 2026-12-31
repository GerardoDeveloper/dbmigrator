// Puerto del servicio central de autorización operativa (001 T059, NC-001.9, Art. V, §0 regla 18): todo caso de uso
// que escribe, borra, trunca, renombra o altera una base lo llama antes del efecto y solo sigue con un `Permit`. Las
// reglas concretas (entorno §9.9, confirmación tipada, ventana de mantenimiento, bloqueo de destino, backup) las suma
// cada tarea dueña como `AuthorizationRule` (policies/AuthorizationRule.ts); este contrato no las conoce.
import type { Environment } from '@domain/types/Environment';
import type { AuthorizationId, Brand, ConfirmationId, ProfileId, RunId } from '@domain/value-objects/Identifier';
import type { Result } from '@shared/result';

/**
 * Los cinco efectos de NC-001.9 sobre una base. Una tarea que necesita otro (por ejemplo la parada de emergencia de
 * 009 T012) lo suma acá.
 */
export const OPERATION_ACTIONS = ['write', 'delete', 'truncate', 'rename', 'alter'] as const;

/** Efecto que se pide autorizar. */
export type OperationAction = (typeof OPERATION_ACTIONS)[number];

/** Base sobre la que cae el efecto: el perfil de conexión, sin motor, host ni credenciales. */
export interface OperationTarget {
  readonly profileId: ProfileId;
}

/** Confirmaciones que trae el pedido. La frase tipada (003 T016) no viaja acá: no se registra. */
export interface OperationConfirmations {
  /** La de `plan:confirm` (006 T013, NC-006.4), si el efecto es parte de un plan confirmado. */
  readonly confirmationId?: ConfirmationId;
}

/** Pedido de autorización: `authorize(acción, destino, entorno, confirmaciones)` de NC-001.9, como un objeto. */
export interface AuthorizationRequest {
  readonly action: OperationAction;
  readonly target: OperationTarget;
  readonly environment: Environment;
  readonly confirmations: OperationConfirmations;
  /** El Run del efecto, si hay uno (`security_event.run_id` admite `NULL`). */
  readonly runId?: RunId;
}

/** Contenido de un permiso. */
export interface PermitData {
  readonly authorizationId: AuthorizationId;
  readonly action: OperationAction;
  readonly target: OperationTarget;
  /** Milisegundos UTC del `Clock` en que se decidió. */
  readonly decidedAt: number;
}

/** Permiso ya registrado. Lo crea solo una implementación del puerto: la marca impide armarlo sin un `as`. */
export type Permit = Brand<PermitData, 'Permit'>;

/**
 * Motivo general del rechazo. `INVALID_REQUEST`: un campo no tiene un valor válido en tiempo de ejecución; `NO_RULES`:
 * no hay ninguna regla configurada; `RULES_REJECTED`: al menos una regla rechazó o falló; `ABORTED`: se canceló la
 * señal; `AUDIT_FAILED`: la decisión no se pudo registrar, así que no hay permiso.
 */
export type RejectionCode = 'INVALID_REQUEST' | 'NO_RULES' | 'RULES_REJECTED' | 'ABORTED' | 'AUDIT_FAILED';

/** Una regla que no dio permiso: su nombre y un código constante, nunca texto libre. */
export interface RuleRejection {
  readonly rule: string;
  readonly code: string;
}

/** Rechazo de un pedido. */
export interface Rejection {
  readonly authorizationId: AuthorizationId;
  readonly code: RejectionCode;
  /** Las reglas que no dieron permiso, en el orden de la lista; vacío si el rechazo no viene de las reglas. */
  readonly reasons: readonly RuleRejection[];
}

/**
 * Servicio central de autorización operativa. Patrón: puerto (Art. XVIII), para que los casos de uso dependan del
 * contrato y la composición de reglas se elija en el *composition root*.
 *
 * Contrato: rechaza por defecto; cada decisión, permiso o rechazo, se registra antes de devolverse, y si el registro
 * falla no hay permiso. Una excepción de una regla o del registro nunca autoriza.
 */
export interface OperationAuthorizer {
  authorize(request: AuthorizationRequest, signal: AbortSignal): Promise<Result<Permit, Rejection>>;
}
