// Permiso y cancelación de RuleListAuthorizer (001 T059, NC-001.9): el permiso lleva congelados la acción, el destino
// y el Run del pedido; con la señal cancelada `authorize` devuelve ABORTED sin esperar a un registro colgado; una señal
// que no es una AbortSignal invalida el pedido, pero el rechazo queda registrado.
import { describe, expect, it } from 'vitest';

import type { AuthorizationAuditLog, AuthorizationDecision } from '@application/ports/AuthorizationAuditLog';
import type { AuthorizationRequest } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule } from '@application/policies/AuthorizationRule';
import { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { ProfileId, RunId } from '@domain/value-objects/Identifier';
import { ok } from '@shared/result';

import { InMemoryAuthorizationAuditLog } from '../../../support/authorization-audit.ts';
import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { RecordingLogger } from '../../../support/logger.ts';

const PROFILE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId;
const RUN = '017f22e2-79b0-7cc3-98c4-dc0c0c07398a' as RunId;
const REQUEST = {
  action: 'truncate',
  target: { profileId: PROFILE },
  environment: 'staging',
  confirmations: {},
} as const satisfies AuthorizationRequest;

const allow: AuthorizationRule = { name: 'allow', evaluate: () => Promise.resolve({ allowed: true }) };
const deny: AuthorizationRule = { name: 'deny', evaluate: () => Promise.resolve({ allowed: false, code: 'NO' }) };

function setup(rules: readonly AuthorizationRule[], audit: AuthorizationAuditLog): RuleListAuthorizer {
  return new RuleListAuthorizer({
    rules,
    audit,
    clock: new FakeClock(7),
    ids: new SequentialIdGenerator(),
    logger: new RecordingLogger(),
  });
}

/** Registro que nunca responde y avisa cuando recibe una decisión. */
function hungAudit(onRecord: () => void): { audit: AuthorizationAuditLog; decisions: AuthorizationDecision[] } {
  const decisions: AuthorizationDecision[] = [];
  const audit: AuthorizationAuditLog = {
    record: (decision) => {
      decisions.push(decision);
      onRecord();
      return new Promise(() => undefined);
    },
  };
  return { audit, decisions };
}

describe('RuleListAuthorizer hands out the permit of the requested action', () => {
  it('freezes the action, the target and the run of the request into the permit', async () => {
    const result = await setup([allow], new InMemoryAuthorizationAuditLog()).authorize(
      { ...REQUEST, runId: RUN },
      new AbortController().signal,
    );

    expect(result.ok && result.value).toMatchObject({ action: 'truncate', target: { profileId: PROFILE }, runId: RUN });
    expect(result.ok && Object.isFrozen(result.value)).toBe(true);
  });

  it('does not show an inherited run on a permit without run', async () => {
    const result = await setup([allow], new InMemoryAuthorizationAuditLog()).authorize(
      REQUEST,
      new AbortController().signal,
    );
    Object.defineProperty(Object.prototype, 'runId', { value: 'leak', configurable: true, writable: true });
    try {
      expect(result.ok && result.value.runId).toBeUndefined();
    } finally {
      Reflect.deleteProperty(Object.prototype, 'runId');
    }
  });
});

describe('RuleListAuthorizer does not hang on a record that never answers', () => {
  it.each([
    ['a permit', allow],
    ['a rejection', deny],
  ])('returns ABORTED for %s once the signal aborts during the record', async (_case, rule) => {
    const controller = new AbortController();
    const { audit, decisions } = hungAudit(() => {
      queueMicrotask(() => {
        controller.abort();
      });
    });

    const result = await setup([rule], audit).authorize(REQUEST, controller.signal);

    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
    expect(decisions).toHaveLength(1);
  });

  it('returns ABORTED for an already aborted signal even if the record never answers', async () => {
    const { audit, decisions } = hungAudit(() => undefined);

    const result = await setup([allow], audit).authorize(REQUEST, AbortSignal.abort());

    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED', reasons: [] } });
    expect(decisions).toMatchObject([{ outcome: 'rejected', code: 'ABORTED' }]);
  });

  it('does not hand out a permit when the signal aborts while the permit is recorded', async () => {
    const controller = new AbortController();
    const audit: AuthorizationAuditLog = {
      record: () => {
        controller.abort();
        return Promise.resolve(ok(undefined));
      },
    };

    const result = await setup([allow], audit).authorize(REQUEST, controller.signal);

    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
  });
});

describe('RuleListAuthorizer validates the signal', () => {
  it.each<[string, unknown]>([
    ['a plain object', { aborted: false, addEventListener: () => undefined }],
    ['null', null],
    ['an object with the AbortSignal prototype', Object.create(AbortSignal.prototype) as unknown],
  ])('records an INVALID_REQUEST for %s', async (_case, signal) => {
    const audit = new InMemoryAuthorizationAuditLog();

    const result = await setup([allow], audit).authorize(REQUEST, signal as AbortSignal);

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(audit.decisions).toMatchObject([{ outcome: 'rejected', code: 'INVALID_REQUEST' }]);
  });

  it('turns an invalid signal whose record failed into AUDIT_FAILED', async () => {
    const audit = new InMemoryAuthorizationAuditLog();
    audit.mode = 'fail';

    const result = await setup([allow], audit).authorize(REQUEST, undefined as unknown as AbortSignal);

    expect(result).toMatchObject({ ok: false, error: { code: 'AUDIT_FAILED' } });
  });

  it('hands the rules a signal that follows the one of the caller', async () => {
    const controller = new AbortController();
    const seen: boolean[] = [];
    const spy: AuthorizationRule = {
      name: 'spy',
      evaluate: (_request, signal) => {
        seen.push(signal.aborted);
        controller.abort();
        seen.push(signal.aborted);
        return Promise.resolve({ allowed: true });
      },
    };

    const result = await setup([spy], new InMemoryAuthorizationAuditLog()).authorize(REQUEST, controller.signal);

    expect(seen).toStrictEqual([false, true]);
    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
  });
});
