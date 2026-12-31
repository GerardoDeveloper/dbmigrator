// Implementación de OperationAuthorizer (001 T059, NC-001.9, Art. V): una lista de reglas que tienen que dar permiso
// todas, con rechazo por defecto y cada decisión registrada antes de devolverse (`security_event`, por el puerto
// AuthorizationAuditLog). Las reglas concretas las suma cada tarea dueña (ver AuthorizationRule.ts).
import type { AuthorizationAuditLog, AuthorizationDecision } from '@application/ports/AuthorizationAuditLog';
import type { Clock } from '@application/ports/Clock';
import type { IdGenerator } from '@application/ports/IdGenerator';
import type {
  AuthorizationRequest,
  OperationAuthorizer,
  Permit,
  Rejection,
  RuleRejection,
} from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule } from '@application/policies/AuthorizationRule';
import { auditedRequestOf, copyRequest } from '@application/policies/AuthorizationRequestCopy';
import { evaluateRule } from '@application/policies/RuleEvaluation';
import type { AuthorizationId } from '@domain/value-objects/Identifier';
import { err, ok, type Result } from '@shared/result';

// Nombre de regla: minúsculas, dígitos y guiones, como `target-lock`. Queda en el registro.
const RULE_NAME = /^[a-z][a-z\d-]{0,63}$/u;

/** Dependencias del autorizador, inyectadas en el composition root. */
export interface RuleListAuthorizerDeps {
  readonly rules: readonly AuthorizationRule[];
  readonly audit: AuthorizationAuditLog;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

/** Resultado de las reglas: permiso, o el código de rechazo con los motivos. */
type RulesOutcome =
  | { readonly permitted: true }
  | {
      readonly permitted: false;
      readonly code: 'NO_RULES' | 'RULES_REJECTED' | 'ABORTED';
      readonly reasons: readonly RuleRejection[];
    };

/**
 * Autorizador por lista de reglas. Patrón: lista de reglas (conjunción de políticas) y no Chain of Responsibility,
 * porque el orden no cambia la decisión: se evalúan todas y basta un rechazo (patrones-de-diseno.md, §2.3).
 *
 * Complejidad: O(r) en tiempo y memoria por pedido, r = reglas configuradas, más lo que tarde cada regla.
 */
export class RuleListAuthorizer implements OperationAuthorizer {
  readonly #rules: readonly { readonly rule: AuthorizationRule; readonly name: string }[];
  readonly #audit: AuthorizationAuditLog;
  readonly #clock: Clock;
  readonly #ids: IdGenerator;

  /**
   * Guarda las dependencias y una copia de la lista de reglas.
   *
   * @throws {RangeError} Si un nombre de regla no cumple el formato o se repite: es un error de configuración.
   */
  constructor(deps: RuleListAuthorizerDeps) {
    const seen = new Set<string>();
    this.#rules = deps.rules.map((rule) => {
      const name = rule.name;
      if (!RULE_NAME.test(name) || seen.has(name)) {
        throw new RangeError('RuleListAuthorizer: nombre de regla inválido o repetido');
      }
      seen.add(name);
      return Object.freeze({ rule, name });
    });
    this.#audit = deps.audit;
    this.#clock = deps.clock;
    this.#ids = deps.ids;
  }

  /** {@inheritDoc OperationAuthorizer.authorize} */
  async authorize(request: AuthorizationRequest, signal: AbortSignal): Promise<Result<Permit, Rejection>> {
    const authorizationId = this.#ids.next('AuthorizationId');
    const copy = copyRequest(request);
    if (copy === undefined) {
      const occurredAt = this.#clock.now();
      return this.#reject({ authorizationId, occurredAt, outcome: 'rejected', code: 'INVALID_REQUEST' }, []);
    }
    const outcome = await this.#evaluate(copy, signal);
    const occurredAt = this.#clock.now();
    const audited = auditedRequestOf(copy);
    if (!outcome.permitted) {
      const { code, reasons } = outcome;
      return this.#reject(
        { authorizationId, occurredAt, outcome: 'rejected', code, request: audited, reasons },
        reasons,
      );
    }
    if (!(await this.#record({ authorizationId, occurredAt, outcome: 'permitted', request: audited }))) {
      return err(rejection(authorizationId, 'AUDIT_FAILED', []));
    }
    const permit = { authorizationId, action: copy.action, target: copy.target, decidedAt: occurredAt };
    return ok(Object.freeze(permit) as Permit);
  }

  /**
   * Corre todas las reglas sobre la copia del pedido, salvo que la señal se cancele antes.
   *
   * Complejidad: O(r), r = reglas.
   */
  async #evaluate(request: AuthorizationRequest, signal: AbortSignal): Promise<RulesOutcome> {
    if (this.#rules.length === 0) {
      return { permitted: false, code: 'NO_RULES', reasons: [] };
    }
    const reasons: RuleRejection[] = [];
    for (const { rule, name } of this.#rules) {
      if (signal.aborted) {
        break;
      }
      const reason = await evaluateRule(rule, name, { request, signal });
      if (reason !== undefined) {
        reasons.push(reason);
      }
    }
    const frozen = Object.freeze(reasons);
    if (signal.aborted) {
      return { permitted: false, code: 'ABORTED', reasons: frozen };
    }
    return frozen.length === 0 ? { permitted: true } : { permitted: false, code: 'RULES_REJECTED', reasons: frozen };
  }

  /**
   * Registra un rechazo y lo devuelve; si el registro falla, el código pasa a `AUDIT_FAILED`.
   *
   * Complejidad: O(1) más el registro.
   */
  async #reject(
    decision: AuthorizationDecision & { readonly outcome: 'rejected' },
    reasons: readonly RuleRejection[],
  ): Promise<Result<never, Rejection>> {
    // El código se toma antes de registrar: el registro recibe la decisión, pero no puede cambiar lo que se devuelve.
    const { authorizationId, code } = decision;
    const recorded = await this.#record(decision);
    return err(rejection(authorizationId, recorded ? code : 'AUDIT_FAILED', reasons));
  }

  /**
   * Registra la decisión, congelada. Solo un `{ ok: true }` exacto cuenta como registrado.
   *
   * Complejidad: O(1) más el registro.
   */
  async #record(decision: AuthorizationDecision): Promise<boolean> {
    try {
      const result: unknown = await this.#audit.record(Object.freeze(decision));
      return typeof result === 'object' && result !== null && 'ok' in result && result.ok === true;
    } catch {
      // Una excepción del registro no se propaga con su detalle (puede citar rutas o datos): no hay permiso.
      return false;
    }
  }
}

/**
 * Arma un rechazo congelado.
 *
 * Complejidad: O(1).
 */
function rejection(
  authorizationId: AuthorizationId,
  code: Rejection['code'],
  reasons: readonly RuleRejection[],
): Rejection {
  return Object.freeze({ authorizationId, code, reasons });
}
