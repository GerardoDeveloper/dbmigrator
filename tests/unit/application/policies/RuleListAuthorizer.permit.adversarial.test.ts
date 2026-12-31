// Pruebas adversariales del permiso y de la cancelación de RuleListAuthorizer (001 T059, NC-001.9), segunda ronda de
// test-breaker. Atacan el `Permit` (que no comparta nada mutable con el pedido, que esté congelado, que lleve la
// acción y el destino que evaluaron las reglas), la carrera entre la señal y el registro, las promesas que fallan
// después de cancelar y las fugas de *listeners* de `raceAbort` con una señal de vida larga.
import { getEventListeners } from 'node:events';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AuthorizationAuditLog, AuthorizationDecision } from '@application/ports/AuthorizationAuditLog';
import type { AuthorizationRequest, OperationAction } from '@application/ports/OperationAuthorizer';
import { raceAbort } from '@lib/abort';
import type { AuthorizationRule, RuleVerdict } from '@application/policies/AuthorizationRule';
import { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { ProfileId, RunId } from '@domain/value-objects/Identifier';
import { ok } from '@shared/result';

import { InMemoryAuthorizationAuditLog } from '../../../support/authorization-audit.ts';
import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { RecordingLogger } from '../../../support/logger.ts';

const PROFILE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId;
const OTHER_PROFILE = '017f22e2-79b0-7cc3-98c4-dc0c0c073980' as ProfileId;
const RUN = '017f22e2-79b0-7cc3-98c4-dc0c0c07398a' as RunId;
// Cantidad de esperas sobre una misma señal para buscar una fuga de *listeners*: si cada una dejara uno, quedarían N.
const WAITS = 1000;

const allow: AuthorizationRule = { name: 'allow', evaluate: () => Promise.resolve({ allowed: true }) };

function setup(rules: readonly AuthorizationRule[], audit: AuthorizationAuditLog): RuleListAuthorizer {
  return new RuleListAuthorizer({
    rules,
    audit,
    clock: new FakeClock(5),
    ids: new SequentialIdGenerator(),
    logger: new RecordingLogger(),
  });
}

// Deja correr las microtareas y una vuelta del bucle de eventos, para que una promesa rechazada sin atender se informe.
const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

// Promesa que el test rechaza cuando quiere.
function deferredRejection<T>(): { readonly promise: Promise<T>; readonly reject: () => void } {
  let reject = (): void => undefined;
  const promise = new Promise<T>((_resolve, fail) => {
    reject = (): void => {
      fail(new Error('postgres://admin:hunter2@db/prod'));
    };
  });
  return { promise, reject };
}

describe('the permit does not share mutable state with the request', () => {
  // Un pedido mutable que el llamador cambia mientras corren las reglas no puede cambiar el destino del permiso: las
  // reglas evaluaron PROFILE.
  it('keeps the evaluated target when the caller mutates the request during the rules', async () => {
    const target = { profileId: PROFILE };
    const request = { action: 'truncate', target, environment: 'staging', confirmations: {} } as const;
    const seen: ProfileId[] = [];
    const mutating: AuthorizationRule = {
      name: 'mutating',
      evaluate: (copy) => {
        seen.push(copy.target.profileId);
        target.profileId = OTHER_PROFILE;
        return Promise.resolve({ allowed: true });
      },
    };

    const result = await setup([mutating], new InMemoryAuthorizationAuditLog()).authorize(
      request,
      new AbortController().signal,
    );

    expect(result.ok && result.value.target.profileId).toBe(PROFILE);
    expect(seen).toStrictEqual([PROFILE]);
  });

  it('is deeply frozen, so it cannot be retargeted after it is issued', async () => {
    const request = {
      action: 'write',
      target: { profileId: PROFILE },
      environment: 'staging',
      confirmations: {},
    } as const;
    const result = await setup([allow], new InMemoryAuthorizationAuditLog()).authorize(
      { ...request, runId: RUN },
      new AbortController().signal,
    );
    if (!result.ok) {
      throw new Error('se esperaba un permiso');
    }
    const permit = result.value;

    expect([Object.isFrozen(permit), Object.isFrozen(permit.target)]).toStrictEqual([true, true]);
    expect(() => {
      (permit.target as { profileId: ProfileId }).profileId = OTHER_PROFILE;
    }).toThrow(TypeError);
    expect(() => {
      (permit as { runId?: RunId }).runId = RUN;
    }).toThrow(TypeError);
  });

  // La acción del permiso es la que evaluaron las reglas, aunque el tipo del pedido diga otra: el adaptador que hace
  // el efecto puede compararla.
  it('carries the evaluated action even when the request type lies about it', async () => {
    // La acción llega de afuera (una función), así que el compilador no la estrecha a `'write'`.
    const dynamic = ((): OperationAction => 'write')();
    const lying = {
      action: dynamic,
      target: { profileId: PROFILE },
      environment: 'staging',
      confirmations: {},
    } as AuthorizationRequest<'truncate'>;
    const audit = new InMemoryAuthorizationAuditLog();

    const result = await setup([allow], audit).authorize(lying, new AbortController().signal);

    expect(result.ok && result.value.action).toBe('write');
    expect(audit.decisions.map((decision) => decision.outcome)).toStrictEqual(['permitted']);
  });

  it('issues a distinct permit per request, tied to the decision that was recorded', async () => {
    const audit = new InMemoryAuthorizationAuditLog();
    const authorizer = setup([allow], audit);
    const request = {
      action: 'alter',
      target: { profileId: PROFILE },
      environment: 'staging',
      confirmations: {},
    } as const;
    const signal = new AbortController().signal;

    const first = await authorizer.authorize({ ...request, action: 'alter' }, signal);
    const second = await authorizer.authorize({ ...request, action: 'alter' }, signal);

    const ids = [first, second].map((result) => (result.ok ? result.value.authorizationId : undefined));
    expect(new Set(ids).size).toBe(2);
    expect(audit.decisions.map((decision) => decision.authorizationId)).toStrictEqual(ids);
  });
});

describe('cancellation leaves no unhandled rejection behind', () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason);
  };

  beforeEach(() => {
    unhandled.length = 0;
    process.on('unhandledRejection', onUnhandled);
  });

  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
  });

  it('handles a rule that rejects after the signal aborted', async () => {
    const controller = new AbortController();
    const late = deferredRejection<RuleVerdict>();
    const rule: AuthorizationRule = { name: 'late', evaluate: () => late.promise };
    const audit = new InMemoryAuthorizationAuditLog();

    const pending = setup([rule], audit).authorize(
      { action: 'delete', target: { profileId: PROFILE }, environment: 'staging', confirmations: {} },
      controller.signal,
    );
    await flush();
    controller.abort();
    const result = await pending;
    late.reject();
    await flush();
    await flush();

    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
    expect(unhandled).toStrictEqual([]);
  });

  it('handles an audit log that rejects after the signal aborted', async () => {
    const controller = new AbortController();
    const late = deferredRejection<ReturnType<typeof ok<undefined>>>();
    const decisions: AuthorizationDecision[] = [];
    const audit: AuthorizationAuditLog = {
      record: (decision) => {
        decisions.push(decision);
        controller.abort();
        return late.promise;
      },
    };

    const result = await setup([allow], audit).authorize(
      { action: 'rename', target: { profileId: PROFILE }, environment: 'staging', confirmations: {} },
      controller.signal,
    );
    late.reject();
    await flush();
    await flush();

    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
    expect(decisions).toHaveLength(1);
    expect(unhandled).toStrictEqual([]);
  });

  // Una señal de vida larga (la de un Run) se usa en muchas esperas: ninguna puede dejarle un *listener*.
  it('does not leak abort listeners on a long-lived signal', async () => {
    const controller = new AbortController();

    for (let index = 0; index < WAITS; index += 1) {
      await raceAbort(Promise.resolve(index), controller.signal);
    }
    const rejected = Promise.reject(new Error('falla'));
    await raceAbort(rejected, controller.signal).catch(() => undefined);

    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
  });
});

describe('the request copy and the rule verdict reject what the contract rejects', () => {
  const base = { action: 'write', target: { profileId: PROFILE }, environment: 'staging', confirmations: {} } as const;
  const throwing = (): never => {
    throw new Error('postgres://admin:hunter2@db/prod');
  };

  // Mata el mutante `||=` → `&&=`: un campo opcional que lanza al leerse no puede leerse como «no vino» y autorizar.
  it.each<[string, () => unknown]>([
    [
      'a runId getter that throws',
      () => Object.defineProperty({ ...base }, 'runId', { get: throwing, enumerable: true }),
    ],
    [
      'a confirmationId getter that throws',
      () => ({
        ...base,
        confirmations: Object.defineProperty({}, 'confirmationId', { get: throwing, enumerable: true }),
      }),
    ],
    ['null confirmations', () => ({ ...base, confirmations: null })],
  ])('rejects %s as INVALID_REQUEST', async (_label, build) => {
    const audit = new InMemoryAuthorizationAuditLog();

    const result = await setup([allow], audit).authorize(build() as AuthorizationRequest, new AbortController().signal);

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(audit.decisions.map((decision) => decision.outcome)).toStrictEqual(['rejected']);
  });

  // Mata los mutantes del `typeof` y de `\d` en RULE_CODE: solo un texto de mayúsculas, dígitos y `_` llega al registro.
  it.each<[string, unknown, string]>([
    ['a code with digits', 'NO_DB2', 'NO_DB2'],
    ['a code with free text', 'A secret: hunter2', 'RULE_FAILED'],
    ['an array whose text is a valid code', ['NO_DB2'], 'RULE_FAILED'],
  ])('records %s as the right constant', async (_label, code, expected) => {
    const rule: AuthorizationRule = {
      name: 'coded',
      evaluate: () => Promise.resolve({ allowed: false, code } as RuleVerdict),
    };

    const result = await setup([rule], new InMemoryAuthorizationAuditLog()).authorize(
      base,
      new AbortController().signal,
    );

    expect(result.ok ? undefined : result.error.reasons).toStrictEqual([{ rule: 'coded', code: expected }]);
  });
});
