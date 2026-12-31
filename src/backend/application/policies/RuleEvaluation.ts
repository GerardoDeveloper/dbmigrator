// Evaluación de una regla de autorización (001 T059, NC-001.9): solo un veredicto `{ allowed: true }` exacto da
// permiso. Una excepción, una promesa rechazada, un valor malformado o una señal cancelada mientras la regla corre
// cuentan como rechazo: una falla de una regla nunca autoriza.
import type { AuthorizationRequest, RuleRejection } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule } from '@application/policies/AuthorizationRule';

/** Código de una regla que falló, devolvió algo malformado o no terminó antes de la cancelación. */
const RULE_FAILED = 'RULE_FAILED';

// Códigos de rechazo que se registran: constantes en mayúsculas. Otro texto puede traer datos y se reemplaza.
const RULE_CODE = /^[A-Z][A-Z\d_]{0,63}$/u;

// Valor con el que termina la carrera cuando la señal se cancela antes que la regla.
const ABORTED = Symbol('aborted');

/**
 * Promesa que se cumple cuando `signal` se cancela, y la función que suelta su listener.
 *
 * Complejidad: O(1).
 */
function abortion(signal: AbortSignal): { readonly promise: Promise<typeof ABORTED>; readonly release: () => void } {
  let release = (): void => undefined;
  const promise = new Promise<typeof ABORTED>((resolve) => {
    const onAbort = (): void => {
      resolve(ABORTED);
    };
    // Una señal ya cancelada no vuelve a emitir `abort`.
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    release = (): void => {
      signal.removeEventListener('abort', onAbort);
    };
  });
  return { promise, release };
}

/**
 * Código registrable de un veredicto de rechazo, o `RULE_FAILED` si no trae uno válido.
 *
 * Complejidad: O(1); el código tiene a lo sumo 64 caracteres.
 */
function rejectionCode(verdict: unknown): string {
  const code = typeof verdict === 'object' && verdict !== null && 'code' in verdict ? verdict.code : undefined;
  return typeof code === 'string' && RULE_CODE.test(code) ? code : RULE_FAILED;
}

/**
 * Corre la regla hasta que termine o se cancele `signal`, sin dejar una promesa rechazada sin atender.
 *
 * Complejidad: O(1) más lo que tarde la regla.
 */
async function runRule(rule: AuthorizationRule, request: AuthorizationRequest, signal: AbortSignal): Promise<unknown> {
  const evaluation = Promise.resolve().then(async () => rule.evaluate(request, signal));
  const abort = abortion(signal);
  try {
    return await Promise.race([evaluation, abort.promise]);
  } finally {
    abort.release();
    // Si ganó la cancelación, una falla posterior de la regla ya no importa: se atiende para que no quede suelta.
    void evaluation.catch(() => undefined);
  }
}

/**
 * Evalúa una regla y devuelve `undefined` si dio permiso, o su rechazo con el nombre registrado.
 *
 * Complejidad: O(1) más lo que tarde la regla.
 */
export async function evaluateRule(
  rule: AuthorizationRule,
  name: string,
  context: { readonly request: AuthorizationRequest; readonly signal: AbortSignal },
): Promise<RuleRejection | undefined> {
  let verdict: unknown;
  try {
    verdict = await runRule(rule, context.request, context.signal);
  } catch {
    // La excepción no se propaga ni se registra: puede traer datos de la regla. Queda como rechazo.
    return Object.freeze({ rule: name, code: RULE_FAILED });
  }
  if (verdict === ABORTED) {
    return Object.freeze({ rule: name, code: RULE_FAILED });
  }
  const allowed = typeof verdict === 'object' && verdict !== null && 'allowed' in verdict && verdict.allowed === true;
  return allowed ? undefined : Object.freeze({ rule: name, code: rejectionCode(verdict) });
}
