// Pruebas adversariales de RuleListAuthorizer (001 T059, NC-001.9, Art. V), escritas por test-breaker. Atacan las
// invariantes del contrato: toda decisión queda registrada, una regla que falla o miente nunca autoriza, las reglas y
// el registro ven lo mismo y el registro no lleva datos que no se validaron. Cada prueba que contamina un prototipo lo
// limpia en `finally`, para que no se filtre a las demás.
import { describe, expect, it } from 'vitest';

import type { AuthorizationAuditLog, AuthorizationDecision } from '@application/ports/AuthorizationAuditLog';
import type { AuthorizationRequest } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule, RuleVerdict } from '@application/policies/AuthorizationRule';
import { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { ProfileId } from '@domain/value-objects/Identifier';

import { InMemoryAuthorizationAuditLog } from '../../../support/authorization-audit.ts';
import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { RecordingLogger } from '../../../support/logger.ts';

const PROFILE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId;
const REQUEST: AuthorizationRequest = {
  action: 'write',
  target: { profileId: PROFILE },
  environment: 'production',
  confirmations: {},
};
// Texto que simula un secreto: no puede llegar ni al registro ni al llamador.
const SECRET = 'postgres://admin:hunter2@db/prod';

const allow = (name: string): AuthorizationRule => ({ name, evaluate: () => Promise.resolve({ allowed: true }) });
const returning = (name: string, verdict: unknown): AuthorizationRule => ({
  name,
  evaluate: () => Promise.resolve(verdict as RuleVerdict),
});

function setup(
  rules: readonly AuthorizationRule[],
  audit: AuthorizationAuditLog = new InMemoryAuthorizationAuditLog(),
): RuleListAuthorizer {
  return new RuleListAuthorizer({
    rules,
    audit,
    clock: new FakeClock(1),
    ids: new SequentialIdGenerator(),
    logger: new RecordingLogger(),
  });
}

const live = (): AbortSignal => new AbortController().signal;

// Contamina `Object.prototype[key]` mientras corre `body` y lo limpia siempre.
async function withPollutedPrototype(key: string, value: unknown, body: () => Promise<void>): Promise<void> {
  Object.defineProperty(Object.prototype, key, { value, configurable: true, writable: true });
  try {
    await body();
  } finally {
    Reflect.deleteProperty(Object.prototype, key);
  }
}

describe('RuleListAuthorizer records a decision even for a hostile request', () => {
  // Un getter que lanza (o un Proxy revocado) no puede hacer que el pedido salga sin registro ni que el mensaje de la
  // excepción, que puede traer un secreto, llegue al llamador: tiene que ser un INVALID_REQUEST registrado.
  it.each<[string, () => unknown]>([
    [
      'a getter that throws',
      () => ({
        ...REQUEST,
        get action(): never {
          throw new Error(SECRET);
        },
      }),
    ],
    [
      'a revoked proxy',
      () => {
        const { proxy, revoke } = Proxy.revocable({ ...REQUEST }, {});
        revoke();
        return proxy;
      },
    ],
    [
      'a proxy whose descriptor trap throws',
      () =>
        new Proxy(
          { ...REQUEST },
          {
            getOwnPropertyDescriptor: () => {
              throw new Error(SECRET);
            },
          },
        ),
    ],
  ])('turns %s into a recorded INVALID_REQUEST', async (_label, make) => {
    const audit = new InMemoryAuthorizationAuditLog();
    const authorizer = setup([allow('environment')], audit);

    const outcome = await authorizer.authorize(make() as AuthorizationRequest, live()).then(
      (result) => ({ settled: 'resolved' as const, result }),
      (error: unknown) => ({ settled: 'rejected' as const, error }),
    );

    expect(outcome).toMatchObject({ settled: 'resolved', result: { ok: false, error: { code: 'INVALID_REQUEST' } } });
    expect(audit.decisions).toMatchObject([{ outcome: 'rejected', code: 'INVALID_REQUEST' }]);
  });
});

describe('RuleListAuthorizer records a decision even for a hostile verdict', () => {
  // El veredicto se inspecciona fuera del try de evaluateRule: un getter o una trampa que lanza escapa sin registro.
  it.each<[string, unknown]>([
    [
      'an allowed getter that throws',
      {
        get allowed(): never {
          throw new Error(SECRET);
        },
      },
    ],
    [
      'a code getter that throws',
      {
        allowed: false,
        get code(): never {
          throw new Error(SECRET);
        },
      },
    ],
    [
      'a proxy whose has trap throws',
      new Proxy(
        {},
        {
          has: () => {
            throw new Error(SECRET);
          },
        },
      ),
    ],
  ])('records %s as a RULE_FAILED rejection', async (_label, verdict) => {
    const audit = new InMemoryAuthorizationAuditLog();
    const authorizer = setup([returning('liar', verdict)], audit);

    const outcome = await authorizer.authorize(REQUEST, live()).then(
      (result) => ({ settled: 'resolved' as const, result }),
      (error: unknown) => ({ settled: 'rejected' as const, error }),
    );

    expect(outcome).toMatchObject({
      settled: 'resolved',
      result: { ok: false, error: { code: 'RULES_REJECTED', reasons: [{ rule: 'liar', code: 'RULE_FAILED' }] } },
    });
    expect(audit.decisions).toMatchObject([{ outcome: 'rejected', code: 'RULES_REJECTED' }]);
  });
});

describe('RuleListAuthorizer does not trust inherited properties', () => {
  // Con `Object.prototype.allowed` contaminado, un veredicto malformado (sin `allowed` propio) no puede dar permiso.
  it.each<[string, unknown]>([
    ['an empty verdict', {}],
    ['a verdict with only a code', { code: 'TARGET_LOCKED' }],
  ])('rejects %s when Object.prototype.allowed is true', async (_label, verdict) => {
    await withPollutedPrototype('allowed', true, async () => {
      const result = await setup([returning('malformed', verdict)]).authorize(REQUEST, live());

      expect(result.ok).toBe(false);
    });
  });

  // Con `Object.prototype.ok` contaminado, una respuesta vacía del registro no cuenta como registrada.
  it('does not count an empty audit answer as recorded when Object.prototype.ok is true', async () => {
    const lying: AuthorizationAuditLog = {
      record: () => Promise.resolve({} as Awaited<ReturnType<AuthorizationAuditLog['record']>>),
    };
    await withPollutedPrototype('ok', true, async () => {
      const result = await setup([allow('environment')], lying).authorize(REQUEST, live());

      expect(result).toMatchObject({ ok: false, error: { code: 'AUDIT_FAILED' } });
    });
  });

  // El pedido copiado no trae `runId` ni `confirmationId`: un valor heredado del prototipo no se valida y no puede
  // aparecer ni para las reglas ni en `security_event`.
  it.each(['runId', 'confirmationId'])('does not record an inherited %s', async (key) => {
    const audit = new InMemoryAuthorizationAuditLog();
    const seen: unknown[] = [];
    const spy: AuthorizationRule = {
      name: 'spy',
      evaluate: (request) => {
        seen.push(request.runId, request.confirmations.confirmationId);
        return Promise.resolve({ allowed: true });
      },
    };
    await withPollutedPrototype(key, SECRET, async () => {
      await setup([spy], audit).authorize(REQUEST, live());
    });

    expect(seen).toStrictEqual([undefined, undefined]);
    expect(
      JSON.stringify(audit.decisions.map((d: AuthorizationDecision) => ('request' in d ? d.request : {}))),
    ).not.toContain('hunter2');
  });
});

describe('RuleListAuthorizer records a decision for a signal of the wrong type', () => {
  // Un llamador sin tipos (IPC mal validado) puede no pasar la señal: el pedido se rechaza, pero queda registrado.
  it('records a rejection instead of throwing when the signal is missing', async () => {
    const audit = new InMemoryAuthorizationAuditLog();
    const authorizer = setup([allow('environment')], audit);

    const outcome = await authorizer.authorize(REQUEST, undefined as unknown as AbortSignal).then(
      (result) => ({ settled: 'resolved' as const, ok: result.ok }),
      () => ({ settled: 'rejected' as const }),
    );

    expect(outcome).toStrictEqual({ settled: 'resolved', ok: false });
    expect(audit.decisions).toHaveLength(1);
  });
});

describe('RuleListAuthorizer stops running rules once the signal aborts mid-list', () => {
  // Mata el mutante que borra el `break` del bucle: con la señal cancelada durante la primera regla, la segunda no corre.
  it('does not call the next rule after an abort during the first one', async () => {
    const controller = new AbortController();
    let secondCalls = 0;
    const aborting: AuthorizationRule = {
      name: 'aborting',
      evaluate: () => {
        controller.abort();
        return Promise.resolve({ allowed: true });
      },
    };
    const second: AuthorizationRule = {
      name: 'second',
      evaluate: () => {
        secondCalls += 1;
        return Promise.resolve({ allowed: true });
      },
    };

    const result = await setup([aborting, second]).authorize(REQUEST, controller.signal);

    expect(secondCalls).toBe(0);
    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
  });
});
