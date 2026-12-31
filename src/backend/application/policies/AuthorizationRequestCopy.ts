// Copia validada de un pedido de autorización (001 T059, NC-001.9). El pedido llega tipado, pero puede traer valores
// fuera de las listas cerradas, campos de más o *getters* que cambian entre lecturas. Cada campo se lee una sola vez y
// se copia uno por uno: las reglas y el registro ven exactamente los mismos valores, y una clave de más (una cadena de
// conexión, por ejemplo) nunca llega a `security_event`. Una tarea que suma un campo al pedido lo suma también acá.
import type { AuditedRequest } from '@application/ports/AuthorizationAuditLog';
import {
  OPERATION_ACTIONS,
  type AuthorizationRequest,
  type OperationAction,
  type OperationConfirmations,
} from '@application/ports/OperationAuthorizer';
import { isEnvironment } from '@domain/types/Environment';
import { parseIdentifier, type IdentifierType, type Identifiers } from '@domain/value-objects/Identifier';

const ACTION_SET: ReadonlySet<unknown> = new Set(OPERATION_ACTIONS);

// Marca de «el campo opcional no vino»: distinta de `undefined` inválido y de un valor rechazado.
const ABSENT = Symbol('absent');
// Marca de «el campo vino con un valor inválido».
const INVALID = Symbol('invalid');

/**
 * Lee la propiedad propia `key` de `value` si `value` es un objeto.
 *
 * Complejidad: O(1).
 */
function ownField(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) {
    return undefined;
  }
  return (value as Readonly<Record<string, unknown>>)[key];
}

/**
 * Valida un identificador opcional: `ABSENT` si no vino, `INVALID` si no es un UUID v7 canónico.
 *
 * Complejidad: O(1).
 */
function optionalId<K extends IdentifierType>(
  type: K,
  value: unknown,
): Identifiers[K] | typeof ABSENT | typeof INVALID {
  if (value === undefined) {
    return ABSENT;
  }
  const parsed = parseIdentifier(type, value);
  return parsed.ok ? parsed.value : INVALID;
}

/**
 * Indica si `value` es uno de los efectos de NC-001.9.
 *
 * Complejidad: O(1).
 */
function isOperationAction(value: unknown): value is OperationAction {
  return ACTION_SET.has(value);
}

/**
 * Devuelve una copia congelada y validada de `request`, o `undefined` si algún campo no es válido.
 *
 * Complejidad: O(1); el pedido tiene una cantidad fija de campos.
 */
export function copyRequest(request: unknown): AuthorizationRequest | undefined {
  const action = ownField(request, 'action');
  const environment = ownField(request, 'environment');
  const profileId = parseIdentifier('ProfileId', ownField(ownField(request, 'target'), 'profileId'));
  const confirmations = ownField(request, 'confirmations');
  const confirmationId = optionalId('ConfirmationId', ownField(confirmations, 'confirmationId'));
  const runId = optionalId('RunId', ownField(request, 'runId'));
  const confirmationsOk = typeof confirmations === 'object' && confirmations !== null;
  if (!isOperationAction(action) || !isEnvironment(environment) || !profileId.ok || !confirmationsOk) {
    return undefined;
  }
  if (confirmationId === INVALID || runId === INVALID) {
    return undefined;
  }
  const copiedConfirmations: OperationConfirmations = confirmationId === ABSENT ? {} : { confirmationId };
  const base = {
    action,
    target: Object.freeze({ profileId: profileId.value }),
    environment,
    confirmations: Object.freeze(copiedConfirmations),
  };
  return Object.freeze(runId === ABSENT ? base : { ...base, runId });
}

/**
 * Lo que se registra de un pedido ya copiado: los mismos valores, con la confirmación aplanada.
 *
 * Complejidad: O(1).
 */
export function auditedRequestOf(request: AuthorizationRequest): AuditedRequest {
  const { confirmationId } = request.confirmations;
  const base = { action: request.action, target: request.target, environment: request.environment };
  const withConfirmation = confirmationId === undefined ? base : { ...base, confirmationId };
  return Object.freeze(request.runId === undefined ? withConfirmation : { ...withConfirmation, runId: request.runId });
}
