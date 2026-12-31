// Puerto del registro de las decisiones de OperationAuthorizer (001 T059, NC-001.9) en `security_event`. Hasta 002 T037
// lo implementa un doble de prueba (tests/support/authorization-audit.ts); T037 lo implementa sobre el escritor
// encadenado con HMAC, con `core` como único escritor, y completa `operator_id` y el código de `security_action`.
import type { Environment } from '@domain/types/Environment';
import type { AuthorizationId, ConfirmationId, RunId } from '@domain/value-objects/Identifier';
import type { Result } from '@shared/result';

import type {
  OperationAction,
  OperationTarget,
  RejectionCode,
  RuleRejection,
} from '@application/ports/OperationAuthorizer';

/**
 * Lo que se registra del pedido: solo identificadores y valores de listas cerradas. Sin motor, host, credenciales ni la
 * frase tipada: nada de esto puede llevar un secreto.
 */
export interface AuditedRequest {
  readonly action: OperationAction;
  readonly target: OperationTarget;
  readonly environment: Environment;
  readonly confirmationId?: ConfirmationId;
  readonly runId?: RunId;
}

/** Datos comunes de toda decisión. */
interface DecisionBase {
  readonly authorizationId: AuthorizationId;
  /** Milisegundos UTC del `Clock` en que se decidió. */
  readonly occurredAt: number;
}

/** Decisión de permiso. */
export interface PermittedDecision extends DecisionBase {
  readonly outcome: 'permitted';
  readonly request: AuditedRequest;
}

/** Rechazo de un pedido válido. */
export interface RejectedDecision extends DecisionBase {
  readonly outcome: 'rejected';
  readonly code: Exclude<RejectionCode, 'INVALID_REQUEST' | 'AUDIT_FAILED'>;
  readonly request: AuditedRequest;
  readonly reasons: readonly RuleRejection[];
}

/** Rechazo de un pedido inválido: no se registra ningún campo del pedido, porque no se sabe qué trae. */
export interface InvalidRequestDecision extends DecisionBase {
  readonly outcome: 'rejected';
  readonly code: 'INVALID_REQUEST';
}

/** Una decisión de autorización, tal como se registra. */
export type AuthorizationDecision = PermittedDecision | RejectedDecision | InvalidRequestDecision;

/** El registro no se pudo escribir. No trae el error del almacén: puede citar rutas o datos. */
export interface AuditFailure {
  readonly code: 'AUDIT_WRITE_FAILED';
}

/**
 * Registro de decisiones de autorización. Patrón: puerto de un Adapter (Art. XVIII), porque el TraceStore es
 * infraestructura. No recibe `AbortSignal`: una decisión tomada se registra entera o no se autoriza.
 */
export interface AuthorizationAuditLog {
  record(decision: AuthorizationDecision): Promise<Result<void, AuditFailure>>;
}
