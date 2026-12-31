// OperationAuthorizer por lista de reglas (001 T059, NC-001.9, Art. V): rechaza por defecto, toda decisión (permiso y
// rechazo) queda registrada para `security_event` antes de devolverse, un registro fallido no autoriza y una excepción
// de una regla tampoco. El registro es el doble que reemplaza 002 T037.
import { describe, expect, it } from 'vitest';

import type { AuthorizationRequest } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule, RuleVerdict } from '@application/policies/AuthorizationRule';
import { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { ConfirmationId, ProfileId, RunId } from '@domain/value-objects/Identifier';

import { InMemoryAuthorizationAuditLog } from '../../../support/authorization-audit.ts';
import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { RecordingLogger } from '../../../support/logger.ts';

const PROFILE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId;
const RUN = '017f22e2-79b0-7cc3-98c4-dc0c0c07398a' as RunId;
const CONFIRMATION = '017f22e2-79b0-7cc3-98c4-dc0c0c07398b' as ConfirmationId;
const START_MS = 1_000;
const REQUEST: AuthorizationRequest = {
  action: 'truncate',
  target: { profileId: PROFILE },
  environment: 'production',
  confirmations: {},
};

const allow = (name: string): AuthorizationRule => ({
  name,
  evaluate: () => Promise.resolve({ allowed: true }),
});
const deny = (name: string, code: string): AuthorizationRule => ({
  name,
  evaluate: () => Promise.resolve({ allowed: false, code }),
});
const returning = (name: string, verdict: unknown): AuthorizationRule => ({
  name,
  evaluate: () => Promise.resolve(verdict as RuleVerdict),
});

function setup(rules: readonly AuthorizationRule[]): {
  authorizer: RuleListAuthorizer;
  audit: InMemoryAuthorizationAuditLog;
  clock: FakeClock;
} {
  const audit = new InMemoryAuthorizationAuditLog();
  const clock = new FakeClock(START_MS);
  const authorizer = new RuleListAuthorizer({
    rules,
    audit,
    clock,
    ids: new SequentialIdGenerator(),
    logger: new RecordingLogger(),
  });
  return { authorizer, audit, clock };
}

const live = (): AbortSignal => new AbortController().signal;

describe('RuleListAuthorizer records every decision', () => {
  it('permits when every rule allows and records the permit before returning it', async () => {
    const { authorizer, audit } = setup([allow('environment'), allow('target-lock')]);

    const result = await authorizer.authorize(REQUEST, live());

    expect(result).toStrictEqual({
      ok: true,
      value: {
        authorizationId: '00000000-0000-7000-8000-000000000001',
        action: 'truncate',
        target: { profileId: PROFILE },
        decidedAt: START_MS,
      },
    });
    expect(audit.decisions).toStrictEqual([
      {
        authorizationId: '00000000-0000-7000-8000-000000000001',
        occurredAt: START_MS,
        outcome: 'permitted',
        request: { action: 'truncate', target: { profileId: PROFILE }, environment: 'production' },
      },
    ]);
  });

  it('rejects and records the rejection when one rule rejects', async () => {
    const { authorizer, audit } = setup([allow('environment'), deny('target-lock', 'TARGET_LOCKED')]);

    const result = await authorizer.authorize(REQUEST, live());

    const rejection = {
      authorizationId: '00000000-0000-7000-8000-000000000001',
      code: 'RULES_REJECTED',
      reasons: [{ rule: 'target-lock', code: 'TARGET_LOCKED' }],
    };
    expect(result).toStrictEqual({ ok: false, error: rejection });
    expect(audit.decisions).toStrictEqual([
      {
        authorizationId: rejection.authorizationId,
        occurredAt: START_MS,
        outcome: 'rejected',
        code: 'RULES_REJECTED',
        request: { action: 'truncate', target: { profileId: PROFILE }, environment: 'production' },
        reasons: rejection.reasons,
      },
    ]);
  });

  it('records the optional run and confirmation of the request', async () => {
    const { authorizer, audit } = setup([allow('environment')]);

    await authorizer.authorize({ ...REQUEST, runId: RUN, confirmations: { confirmationId: CONFIRMATION } }, live());

    expect(audit.decisions[0]).toMatchObject({ request: { runId: RUN, confirmationId: CONFIRMATION } });
  });

  it('stamps the decision with the clock after the rules ran', async () => {
    const audit = new InMemoryAuthorizationAuditLog();
    const clock = new FakeClock(START_MS);
    const slow: AuthorizationRule = {
      name: 'slow',
      evaluate: () => {
        clock.advance(250);
        return Promise.resolve({ allowed: true });
      },
    };
    const authorizer = new RuleListAuthorizer({
      rules: [slow],
      audit,
      clock,
      ids: new SequentialIdGenerator(),
      logger: new RecordingLogger(),
    });

    const result = await authorizer.authorize(REQUEST, live());

    expect(result.ok && result.value.decidedAt).toBe(START_MS + 250);
    expect(audit.decisions[0]?.occurredAt).toBe(START_MS + 250);
  });
});

describe('RuleListAuthorizer rejects by default', () => {
  it('rejects every request when no rule is configured', async () => {
    const { authorizer, audit } = setup([]);

    const result = await authorizer.authorize(REQUEST, live());

    expect(result).toMatchObject({ ok: false, error: { code: 'NO_RULES', reasons: [] } });
    expect(audit.decisions).toMatchObject([{ outcome: 'rejected', code: 'NO_RULES' }]);
  });

  it('evaluates every rule, so the order of the list does not change the decision', async () => {
    const rules = [deny('maintenance-window', 'OUTSIDE_WINDOW'), allow('environment'), deny('backup', 'NO_BACKUP')];
    const forward = await setup(rules).authorizer.authorize(REQUEST, live());
    const backward = await setup(rules.toReversed()).authorizer.authorize(REQUEST, live());

    expect(forward.ok || forward.error.reasons).toStrictEqual([
      { rule: 'maintenance-window', code: 'OUTSIDE_WINDOW' },
      { rule: 'backup', code: 'NO_BACKUP' },
    ]);
    expect(backward.ok || backward.error.code).toBe('RULES_REJECTED');
    expect(backward.ok || [...backward.error.reasons].reverse()).toStrictEqual(forward.ok || forward.error.reasons);
  });

  it.each<[string, AuthorizationRule]>([
    [
      'a rule that throws',
      {
        name: 'broken',
        evaluate: () => {
          throw new Error('password=hunter2');
        },
      },
    ],
    ['a rule whose promise rejects', { name: 'broken', evaluate: () => Promise.reject(new Error('boom')) }],
    ['a truthy but not true verdict', returning('broken', { allowed: 'true' })],
    ['a verdict without allowed', returning('broken', {})],
    ['a null verdict', returning('broken', null)],
    ['a free-text code that could carry data', returning('broken', { allowed: false, code: 'db://u:p@h/x' })],
    ['a rejection without code', returning('broken', { allowed: false })],
  ])('never authorizes on %s and records it as RULE_FAILED', async (_case, rule) => {
    const { authorizer, audit } = setup([allow('environment'), rule]);

    const result = await authorizer.authorize(REQUEST, live());

    expect(result).toMatchObject({ ok: false, error: { code: 'RULES_REJECTED' } });
    expect(result.ok || result.error.reasons).toStrictEqual([{ rule: 'broken', code: 'RULE_FAILED' }]);
    expect(audit.decisions).toMatchObject([
      { outcome: 'rejected', reasons: [{ rule: 'broken', code: 'RULE_FAILED' }] },
    ]);
    expect(JSON.stringify(audit.decisions)).not.toMatch(/hunter2|db:\/\//u);
  });

  it.each(['TARGET_LOCKED', 'A', `A${'B'.repeat(63)}`])('keeps the constant code %s of a rejection', async (code) => {
    const result = await setup([deny('r', code)]).authorizer.authorize(REQUEST, live());

    expect(result.ok || result.error.reasons).toStrictEqual([{ rule: 'r', code }]);
  });

  it.each(['lower', `A${'B'.repeat(64)}`, '9LIVES', ''])('replaces the malformed code «%s»', async (code) => {
    const result = await setup([deny('r', code)]).authorizer.authorize(REQUEST, live());

    expect(result.ok || result.error.reasons).toStrictEqual([{ rule: 'r', code: 'RULE_FAILED' }]);
  });
});

describe('RuleListAuthorizer does not authorize without its record', () => {
  it.each(['fail', 'throw'] as const)('turns a permit into AUDIT_FAILED when the audit log does %s', async (mode) => {
    const { authorizer, audit } = setup([allow('environment')]);
    audit.mode = mode;

    const result = await authorizer.authorize(REQUEST, live());

    expect(result).toStrictEqual({
      ok: false,
      error: { authorizationId: '00000000-0000-7000-8000-000000000001', code: 'AUDIT_FAILED', reasons: [] },
    });
    expect(JSON.stringify(result)).not.toContain('/secret/');
  });

  it('keeps the reasons of a rejection whose record failed', async () => {
    const { authorizer, audit } = setup([deny('backup', 'NO_BACKUP')]);
    audit.mode = 'fail';

    const result = await authorizer.authorize(REQUEST, live());

    expect(result.ok || result.error).toMatchObject({ code: 'AUDIT_FAILED', reasons: [{ code: 'NO_BACKUP' }] });
  });

  it('does not count a malformed answer of the audit log as recorded', async () => {
    const audit = { record: () => Promise.resolve({ ok: 'yes' } as never) };
    const authorizer = new RuleListAuthorizer({
      rules: [allow('environment')],
      audit,
      clock: new FakeClock(),
      ids: new SequentialIdGenerator(),
      logger: new RecordingLogger(),
    });

    expect(await authorizer.authorize(REQUEST, live())).toMatchObject({ ok: false, error: { code: 'AUDIT_FAILED' } });
  });

  it('hands the audit log a frozen decision, so it cannot turn a rejection into a permit', async () => {
    const audit = {
      record: (decision: object) => {
        Object.assign(decision, { outcome: 'permitted' });
        return Promise.resolve({ ok: true as const, value: undefined });
      },
    };
    const authorizer = new RuleListAuthorizer({
      rules: [deny('backup', 'NO_BACKUP')],
      audit,
      clock: new FakeClock(),
      ids: new SequentialIdGenerator(),
      logger: new RecordingLogger(),
    });

    expect(await authorizer.authorize(REQUEST, live())).toMatchObject({ ok: false, error: { code: 'AUDIT_FAILED' } });
  });
});

describe('RuleListAuthorizer honours the abort signal', () => {
  it('rejects an already aborted request without running any rule, and records it', async () => {
    let calls = 0;
    const counted: AuthorizationRule = {
      name: 'counted',
      evaluate: () => {
        calls += 1;
        return Promise.resolve({ allowed: true });
      },
    };
    const { authorizer, audit } = setup([counted]);

    const result = await authorizer.authorize(REQUEST, AbortSignal.abort());

    expect(calls).toBe(0);
    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED', reasons: [] } });
    expect(audit.decisions).toMatchObject([{ outcome: 'rejected', code: 'ABORTED' }]);
  });

  it('stops waiting for a rule that never answers once the signal aborts', async () => {
    const controller = new AbortController();
    const hung: AuthorizationRule = {
      name: 'hung',
      evaluate: () => {
        queueMicrotask(() => {
          controller.abort();
        });
        return new Promise<RuleVerdict>(() => undefined);
      },
    };
    const { authorizer } = setup([hung, allow('environment')]);

    const result = await authorizer.authorize(REQUEST, controller.signal);

    expect(result.ok || result.error).toMatchObject({
      code: 'ABORTED',
      reasons: [{ rule: 'hung', code: 'RULE_FAILED' }],
    });
  });

  it('does not leave a late failure of an abandoned rule unhandled', async () => {
    const controller = new AbortController();
    const late: AuthorizationRule = {
      name: 'late',
      evaluate: () => {
        controller.abort();
        return Promise.reject(new Error('late'));
      },
    };

    const result = await setup([late]).authorizer.authorize(REQUEST, controller.signal);

    expect(result).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
  });
});
