// Puerto del servicio central de autorización operativa (001 T059, NC-001.9, Art. V, §0 regla 18): todo caso de uso
// que escribe, borra, trunca, renombra o altera una base lo llama antes del efecto y solo sigue con un `Permit`. Lo
// exige el compilador: cada método de un puerto que extiende `DatabaseMutationPort` recibe como último parámetro el
// `Permit` de su acción, y el permiso solo lo arma una implementación de este puerto. Las reglas concretas (entorno
// §9.9, confirmación tipada, ventana de mantenimiento, bloqueo de destino, backup) las suma cada tarea dueña como
// `AuthorizationRule` (policies/AuthorizationRule.ts); este contrato no las conoce.
import type { Environment } from '@domain/types/Environment';
import type { AuthorizationId, ConfirmationId, ProfileId, RunId } from '@domain/value-objects/Identifier';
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
export interface AuthorizationRequest<A extends OperationAction = OperationAction> {
  readonly action: A;
  readonly target: OperationTarget;
  readonly environment: Environment;
  readonly confirmations: OperationConfirmations;
  /** El Run del efecto, si hay uno (`security_event.run_id` admite `NULL`). */
  readonly runId?: RunId;
}

// Clave de la marca del permiso. Solo existe en los tipos y no se exporta: fuera de este archivo nadie puede escribir un
// literal con ella, así que un `Permit` solo sale de una aserción de tipo (que `check:forbidden` limita a
// application/policies/ y a los dobles de tests/support/).
declare const permitAction: unique symbol;

/**
 * Permiso ya registrado para una acción. Lleva congelados la acción, el destino y el Run autorizados, para que el
 * adaptador que hace el efecto los compare con lo que va a tocar. `Permit<'write'>` no se asigna a
 * `Permit<'truncate'>`: un permiso vale solo para la acción pedida.
 */
export interface Permit<A extends OperationAction> {
  readonly [permitAction]: A;
  readonly authorizationId: AuthorizationId;
  readonly action: A;
  readonly target: OperationTarget;
  /** El Run del pedido, si trajo uno. */
  readonly runId?: RunId;
  /** Milisegundos UTC del `Clock` en que se decidió. */
  readonly decidedAt: number;
}

/**
 * Motivo general del rechazo. `INVALID_REQUEST`: un campo del pedido, o la señal, no tiene un valor válido en tiempo de
 * ejecución, o leerlo lanzó; `NO_RULES`: no hay ninguna regla configurada; `RULES_REJECTED`: al menos una regla rechazó
 * o falló; `ABORTED`: se canceló la señal antes de que la decisión quedara confirmada en el registro, así que no hay
 * permiso y **no se promete** que la decisión se haya registrado; `AUDIT_FAILED`: el registro respondió que no pudo
 * escribir la decisión, así que no hay permiso.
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
 * Contrato: rechaza por defecto; cada decisión, permiso o rechazo, se manda al registro antes de devolverse, y si el
 * registro falla no hay permiso. Una excepción de una regla, del registro o de la lectura del pedido nunca autoriza ni
 * sale de `authorize`. Con la señal cancelada `authorize` no espera al registro: devuelve `ABORTED` aunque el registro
 * no haya terminado (o no termine nunca), y ese código no promete que la decisión quedó escrita. El permiso es de la
 * acción pedida: `authorize({ action: 'truncate', … })` devuelve un `Permit<'truncate'>`.
 */
export interface OperationAuthorizer {
  authorize<A extends OperationAction>(
    request: AuthorizationRequest<A>,
    signal: AbortSignal,
  ): Promise<Result<Permit<A>, Rejection>>;
}
