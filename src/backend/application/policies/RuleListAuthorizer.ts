// Implementación de OperationAuthorizer (001 T059, NC-001.9, Art. V): una lista de reglas que tienen que dar permiso
// todas, con rechazo por defecto y cada decisión mandada al registro antes de devolverse (`security_event`, por el
// puerto AuthorizationAuditLog). Es el único que arma un `Permit` (ver ports/OperationAuthorizer.ts). Las reglas
// concretas las suma cada tarea dueña (ver AuthorizationRule.ts).
import type { AuthorizationAuditLog, AuthorizationDecision } from '@application/ports/AuthorizationAuditLog';
import type { Clock } from '@application/ports/Clock';
import type { IdGenerator } from '@application/ports/IdGenerator';
import type { Logger } from '@application/ports/Logger';
import type {
  AuthorizationRequest,
  OperationAction,
  OperationAuthorizer,
  Permit,
  Rejection,
  RejectionCode,
  RuleRejection,
} from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule } from '@application/policies/AuthorizationRule';
import { auditedRequestOf, copyRequest } from '@application/policies/AuthorizationRequestCopy';
import { absentFields, freezeOwn, readOwn } from '@application/policies/OwnFields';
import { evaluateRule } from '@application/policies/RuleEvaluation';
import type { AuthorizationId } from '@domain/value-objects/Identifier';
import { raceAbort } from '@lib/abort';
import { err, ok, type Result } from '@shared/result';

// Nombre de regla: minúsculas, dígitos y guiones, como `target-lock`. Queda en el registro.
const RULE_NAME = /^[a-z][a-z\d-]{0,63}$/u;

// Prototipo del permiso: un permiso sin Run se lee `runId === undefined` aunque `Object.prototype` esté contaminado.
const PERMIT_WITHOUT_RUN = absentFields('runId');

// Aviso fijo de un registro que lanzó: el mensaje del error no se registra (puede citar rutas o datos).
const AUDIT_THREW = 'authorization audit log threw; the decision gives no permit';

/** Dependencias del autorizador, inyectadas en el composition root. */
export interface RuleListAuthorizerDeps {
  readonly rules: readonly AuthorizationRule[];
  readonly audit: AuthorizationAuditLog;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  /**
   * Dónde avisar que una regla o el registro lanzaron, con un mensaje fijo. Es obligatorio: sin él esas fallas se
   * perderían en silencio.
   */
  readonly logger: Logger;
}

/** Resultado de las reglas: permiso, o el código de rechazo con los motivos. */
type RulesOutcome =
  | { readonly permitted: true }
  | {
      readonly permitted: false;
      readonly code: 'NO_RULES' | 'RULES_REJECTED' | 'ABORTED';
      readonly reasons: readonly RuleRejection[];
    };

/** Qué pasó con el registro: confirmado, fallido, o sin confirmar porque se canceló la señal. */
type RecordOutcome = 'recorded' | 'failed' | 'aborted';

/** Lo que acompaña a un rechazo: sus motivos y la señal con la que se espera al registro. */
interface RejectionContext {
  readonly reasons: readonly RuleRejection[];
  readonly signal: AbortSignal | undefined;
}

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
  readonly #logger: Logger;

  /**
   * Guarda las dependencias y una copia congelada de la lista de reglas, con su nombre. Copiar la lista evita que un
   * cambio posterior del arreglo original altere las reglas de un autorizador ya armado.
   *
   * @param deps - Reglas, registro, reloj, generador de ids y logger. Se leen una vez, acá.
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
    this.#logger = deps.logger;
  }

  /** {@inheritDoc OperationAuthorizer.authorize} */
  async authorize<A extends OperationAction>(
    request: AuthorizationRequest<A>,
    signal: AbortSignal,
  ): Promise<Result<Permit<A>, Rejection>> {
    const authorizationId = this.#ids.next('AuthorizationId');
    const own = followSignal(signal);
    const copy = own === undefined ? undefined : copyRequest(request);
    if (own === undefined || copy === undefined) {
      const occurredAt = this.#clock.now();
      const decision = { authorizationId, occurredAt, outcome: 'rejected', code: 'INVALID_REQUEST' } as const;
      return this.#reject(decision, { reasons: [], signal: own });
    }
    const outcome = await this.#evaluate(copy, own);
    const occurredAt = this.#clock.now();
    const audited = auditedRequestOf(copy);
    if (!outcome.permitted) {
      const { code, reasons } = outcome;
      const decision = { authorizationId, occurredAt, outcome: 'rejected', code, request: audited, reasons } as const;
      return this.#reject(decision, { reasons, signal: own });
    }
    const recorded = await this.#record({ authorizationId, occurredAt, outcome: 'permitted', request: audited }, own);
    if (recorded !== 'recorded') {
      return err(rejection(authorizationId, finalCode(recorded, 'AUDIT_FAILED'), []));
    }
    return ok(mintPermit<A>(copy, authorizationId, occurredAt));
  }

  /**
   * Corre todas las reglas sobre la copia del pedido, salvo que la señal se cancele antes. Ninguna regla ve el pedido
   * original: así un cambio del llamador durante la evaluación no altera la decisión ni lo que se registra.
   *
   * Efectos: ejecuta cada regla, que puede hacer E/S. Sin reglas no ejecuta nada.
   *
   * @param request - Copia validada del pedido (ver `copyRequest`).
   * @param signal - Señal propia del autorizador; al cancelarse, no se corren las reglas que faltan.
   * @returns `NO_RULES` si no hay reglas (rechazo por defecto); `ABORTED` si la señal se canceló durante la
   * evaluación; `RULES_REJECTED` con los motivos si alguna regla no dio permiso; `permitted` si todas lo dieron.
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
      const reason = await evaluateRule(rule, name, { request, signal, logger: this.#logger });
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
   * Registra un rechazo y lo devuelve con el código que corresponde a lo que pasó con el registro. El código del
   * rechazo se fija antes de escribir: el registro recibe la decisión, pero no puede cambiar lo que se devuelve. Solo
   * un registro que falla o una cancelación cambian el código, a `AUDIT_FAILED` o `ABORTED`.
   *
   * Efectos: escribe la decisión en el registro (E/S). Nunca devuelve un permiso.
   *
   * @param decision - Decisión de rechazo ya armada, con su `authorizationId` y su código.
   * @param context - Motivos del rechazo y la señal con la que se espera al registro.
   * @returns Siempre un `err` con el `Rejection` congelado; el código es el de la decisión solo si quedó registrada.
   *
   * Complejidad: O(1) más el registro.
   */
  async #reject(
    decision: AuthorizationDecision & { readonly outcome: 'rejected' },
    context: RejectionContext,
  ): Promise<Result<never, Rejection>> {
    // El código se toma antes de registrar: el registro recibe la decisión, pero no puede cambiar lo que se devuelve.
    const { authorizationId, code } = decision;
    const recorded = await this.#record(decision, context.signal);
    return err(rejection(authorizationId, finalCode(recorded, code), context.reasons));
  }

  /**
   * Manda la decisión al registro y espera su respuesta hasta que se cancele `signal`. Sin señal válida espera siempre:
   * no hay con qué cancelar. Con la señal cancelada devuelve `aborted` aunque el registro haya respondido, porque
   * la cancelación manda sobre la carrera: el resultado no depende de quién llegó primero.
   *
   * Efectos: escribe en el registro (E/S). Si la señal se cancela, la espera se corta, pero la escritura puede seguir.
   *
   * @param decision - Decisión a registrar, sin modificar.
   * @param signal - Señal con la que se corta la espera, o `undefined` si no hay una válida.
   * @returns `recorded` si el registro confirmó; `failed` si respondió que no; `aborted` si se canceló la señal.
   *
   * Complejidad: O(1) más el registro.
   */
  async #record(decision: AuthorizationDecision, signal: AbortSignal | undefined): Promise<RecordOutcome> {
    const writing = this.#write(decision);
    if (signal === undefined) {
      return (await writing) ? 'recorded' : 'failed';
    }
    const written = await raceAbort(writing, signal);
    // Con la señal cancelada no se promete nada del registro, aunque haya respondido: el resultado no depende de quién
    // ganó la carrera.
    if (signal.aborted) {
      return 'aborted';
    }
    return written === true ? 'recorded' : 'failed';
  }

  /**
   * Escribe la decisión, congelada, para que el registro no la pueda alterar mientras la guarda. Solo una respuesta
   * con una propiedad `ok` propia igual a `true` cuenta como registrada: el `value` del registro no se mira, y una
   * respuesta ambigua no puede dar permiso. Nunca
   * lanza: una excepción del registro se cambia por un aviso fijo, sin su mensaje, que puede citar rutas o datos.
   *
   * Efectos: escribe en el registro (E/S) y avisa por el logger si el registro lanza.
   *
   * @param decision - Decisión a escribir.
   * @returns `true` solo si el registro confirmó la escritura; `false` en cualquier otro caso.
   *
   * Complejidad: O(1) más el registro.
   */
  async #write(decision: AuthorizationDecision): Promise<boolean> {
    try {
      const result: unknown = await this.#audit.record(Object.freeze(decision));
      const answer = readOwn(result, 'ok');
      return answer.ok && answer.value === true;
    } catch {
      // Una excepción del registro no se propaga con su detalle (puede citar rutas o datos): no hay permiso, y queda
      // un aviso fijo para que la causa no se pierda.
      this.#logger.warn(AUDIT_THREW);
      return false;
    }
  }
}

/**
 * Señal propia que sigue a la del llamador, o `undefined` si la del llamador no es una `AbortSignal` real (un objeto
 * que la imita, `null` o nada). Las reglas y la espera del registro usan la propia, así que nunca tocan los métodos de
 * un objeto que llegó sin validar.
 *
 * @param signal - Señal del llamador, sin tipar confiable en tiempo de ejecución.
 * @returns Una señal nueva que se cancela con la del llamador, o `undefined` si no se pudo seguir.
 *
 * Complejidad: O(1).
 */
function followSignal(signal: AbortSignal): AbortSignal | undefined {
  try {
    return AbortSignal.any([signal]);
  } catch {
    return undefined;
  }
}

/**
 * Código que se devuelve según el registro: el de la decisión si quedó registrada. Una cancelación gana sobre un
 * registro fallido, porque `ABORTED` no promete nada del registro y `AUDIT_FAILED` sí afirma que no se escribió.
 *
 * @param recorded - Resultado de la espera del registro.
 * @param code - Código que tendría la decisión si quedara registrada.
 * @returns `ABORTED`, `AUDIT_FAILED` o el `code` recibido.
 *
 * Complejidad: O(1).
 */
function finalCode(recorded: RecordOutcome, code: RejectionCode): RejectionCode {
  if (recorded === 'aborted') {
    return 'ABORTED';
  }
  return recorded === 'recorded' ? code : 'AUDIT_FAILED';
}

/**
 * Arma el permiso congelado de la acción de `request`. La aserción es la única forma de armar un `Permit` (su marca
 * no tiene valor) y la acción es la de la copia validada del pedido.
 *
 * @param request - Copia validada del pedido; de ahí salen la acción, el destino y, si es propio, el Run.
 * @param authorizationId - Id de la decisión, el mismo que quedó en el registro.
 * @param decidedAt - Milisegundos UTC del `Clock` en el momento de decidir.
 * @returns Permiso congelado. Sin Run, el campo `runId` queda ausente y no se hereda del prototipo.
 *
 * Complejidad: O(1).
 */
function mintPermit<A extends OperationAction>(
  request: AuthorizationRequest,
  authorizationId: AuthorizationId,
  decidedAt: number,
): Permit<A> {
  const fields = { authorizationId, action: request.action, target: request.target, decidedAt };
  const permit = Object.hasOwn(request, 'runId') ? { ...fields, runId: request.runId } : fields;
  return freezeOwn(permit, PERMIT_WITHOUT_RUN) as Permit<A>;
}

/**
 * Arma un rechazo congelado, para que quien lo recibe no pueda alterar el código ni los motivos.
 *
 * @param authorizationId - Id de la decisión rechazada.
 * @param code - Código final, ya ajustado según el registro.
 * @param reasons - Motivos de las reglas; vacío si el rechazo no viene de ellas.
 * @returns El rechazo congelado.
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
