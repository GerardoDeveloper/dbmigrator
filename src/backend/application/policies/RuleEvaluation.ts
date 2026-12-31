// Evaluación de una regla de autorización (001 T059, NC-001.9): solo un veredicto con `allowed: true` propio da
// permiso. Una excepción, una promesa rechazada, un valor malformado, un veredicto que lanza al leerse o una señal
// cancelada mientras la regla corre cuentan como rechazo: una falla de una regla nunca autoriza.
import type { Logger } from '@application/ports/Logger';
import type { AuthorizationRequest, RuleRejection } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule } from '@application/policies/AuthorizationRule';
import { readOwn } from '@application/policies/OwnFields';
import { ABORTED, raceAbort } from '@lib/abort';

/** Código de una regla que falló, devolvió algo malformado o no terminó antes de la cancelación. */
const RULE_FAILED = 'RULE_FAILED';

// Códigos de rechazo que se registran: constantes en mayúsculas. Otro texto puede traer datos y se reemplaza.
const RULE_CODE = /^[A-Z][A-Z\d_]{0,63}$/u;

// Aviso fijo de una regla que lanzó: el puerto Logger no admite datos en el mensaje ni tiene campo para la regla. La
// regla queda nombrada en el rechazo que va al registro de seguridad.
const RULE_THREW = 'authorization rule threw; counted as a rejection';

/** Lo que necesita la evaluación de una regla: el pedido, la señal y dónde avisar que la regla lanzó. */
export interface RuleEvaluationContext {
  readonly request: AuthorizationRequest;
  readonly signal: AbortSignal;
  readonly logger?: Logger | undefined;
}

/**
 * Rechazo de un veredicto que no da permiso, o `undefined` si lo da. Lee solo propiedades propias y nunca lanza.
 *
 * Complejidad: O(1); el código tiene a lo sumo 64 caracteres.
 */
function verdictRejection(verdict: unknown, name: string): RuleRejection | undefined {
  const allowed = readOwn(verdict, 'allowed');
  if (allowed.ok && allowed.value === true) {
    return undefined;
  }
  const code = allowed.ok ? readOwn(verdict, 'code') : allowed;
  const value = code.ok ? code.value : undefined;
  return Object.freeze({ rule: name, code: typeof value === 'string' && RULE_CODE.test(value) ? value : RULE_FAILED });
}

/**
 * Evalúa una regla y devuelve `undefined` si dio permiso, o su rechazo con el nombre registrado.
 *
 * Complejidad: O(1) más lo que tarde la regla.
 */
export async function evaluateRule(
  rule: AuthorizationRule,
  name: string,
  context: RuleEvaluationContext,
): Promise<RuleRejection | undefined> {
  let verdict: unknown;
  try {
    const evaluation = Promise.resolve().then(async () => rule.evaluate(context.request, context.signal));
    verdict = await raceAbort(evaluation, context.signal);
  } catch {
    // La excepción no se propaga ni su mensaje se registra: puede traer datos de la regla. Queda como rechazo, con un
    // aviso fijo para que la causa no se pierda.
    context.logger?.warn(RULE_THREW);
    return Object.freeze({ rule: name, code: RULE_FAILED });
  }
  return verdict === ABORTED ? Object.freeze({ rule: name, code: RULE_FAILED }) : verdictRejection(verdict, name);
}
