// Copia validada de un pedido de autorización (001 T059, NC-001.9). El pedido llega tipado, pero puede traer valores
// fuera de las listas cerradas, campos de más, propiedades heredadas o *getters* que cambian entre lecturas o lanzan.
// Cada campo propio se lee una sola vez con `readOwn` y se copia uno por uno: las reglas y el registro ven exactamente
// los mismos valores, una clave de más (una cadena de conexión, por ejemplo) nunca llega a `security_event`, y un campo
// que no se puede leer invalida el pedido. Una tarea que suma un campo al pedido lo suma también acá.
import type { AuditedRequest } from '@application/ports/AuthorizationAuditLog';
import {
  OPERATION_ACTIONS,
  type AuthorizationRequest,
  type OperationAction,
  type OperationConfirmations,
} from '@application/ports/OperationAuthorizer';
import { absentFields, freezeOwn, readOwn } from '@application/policies/OwnFields';
import { isEnvironment } from '@domain/types/Environment';
import { parseIdentifier, type IdentifierType, type Identifiers } from '@domain/value-objects/Identifier';

const ACTION_SET: ReadonlySet<unknown> = new Set(OPERATION_ACTIONS);

// Prototipos de la copia: un campo opcional que no vino se lee `undefined`, no de un `Object.prototype` contaminado.
const NO_RUN = absentFields('runId');
const NO_CONFIRMATION = absentFields('confirmationId');

// Marca de «el campo opcional no vino»: distinta de `undefined` inválido y de un valor rechazado.
const ABSENT = Symbol('absent');
// Marca de «el campo vino con un valor inválido».
const INVALID = Symbol('invalid');

/** Los campos del pedido tal como se leyeron, sin validar. */
interface RawRequest {
  readonly action: unknown;
  readonly environment: unknown;
  readonly profileId: unknown;
  readonly confirmations: unknown;
  readonly confirmationId: unknown;
  readonly runId: unknown;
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
 * Lee una vez cada campo propio del pedido, o devuelve `undefined` si leer alguno lanzó.
 *
 * Complejidad: O(1); el pedido tiene una cantidad fija de campos.
 */
function readRequest(request: unknown): RawRequest | undefined {
  // Objeto y no variable: el compilador no sigue una asignación hecha dentro de la flecha.
  const state = { unreadable: false };
  const read = (value: unknown, key: string): unknown => {
    const field = readOwn(value, key);
    state.unreadable ||= !field.ok;
    return field.ok ? field.value : undefined;
  };
  const action = read(request, 'action');
  const environment = read(request, 'environment');
  const profileId = read(read(request, 'target'), 'profileId');
  const confirmations = read(request, 'confirmations');
  const confirmationId = read(confirmations, 'confirmationId');
  const runId = read(request, 'runId');
  return state.unreadable ? undefined : { action, environment, profileId, confirmations, confirmationId, runId };
}

/**
 * Valida los campos leídos y arma la copia congelada, o devuelve `undefined` si alguno no es válido.
 *
 * Complejidad: O(1).
 */
function validated(raw: RawRequest): AuthorizationRequest | undefined {
  const { action, environment, confirmations } = raw;
  const profileId = parseIdentifier('ProfileId', raw.profileId);
  const confirmationId = optionalId('ConfirmationId', raw.confirmationId);
  const runId = optionalId('RunId', raw.runId);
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
    confirmations: freezeOwn(copiedConfirmations, NO_CONFIRMATION),
  };
  return freezeOwn(runId === ABSENT ? base : { ...base, runId }, NO_RUN);
}

/**
 * Devuelve una copia congelada y validada de `request`, o `undefined` si algún campo no es válido o no se puede leer.
 * Nunca lanza.
 *
 * Complejidad: O(1); el pedido tiene una cantidad fija de campos.
 */
export function copyRequest(request: unknown): AuthorizationRequest | undefined {
  const raw = readRequest(request);
  return raw === undefined ? undefined : validated(raw);
}

/**
 * Lo que se registra de un pedido ya copiado: los mismos valores, con la confirmación aplanada. Los campos opcionales
 * se toman solo si son propios.
 *
 * Complejidad: O(1).
 */
export function auditedRequestOf(request: AuthorizationRequest): AuditedRequest {
  const { confirmations } = request;
  const confirmationId = Object.hasOwn(confirmations, 'confirmationId') ? confirmations.confirmationId : undefined;
  const base = { action: request.action, target: request.target, environment: request.environment };
  const withConfirmation = confirmationId === undefined ? base : { ...base, confirmationId };
  const ownRun = Object.hasOwn(request, 'runId') ? request.runId : undefined;
  return Object.freeze(ownRun === undefined ? withConfirmation : { ...withConfirmation, runId: ownRun });
}
