// OperationAuthorizer frente a pedidos y configuraciones inválidos (001 T059, NC-001.9): un pedido con un campo fuera
// de las listas cerradas se rechaza y se registra sin ningún dato del pedido; las reglas y el registro ven la misma
// copia, sin campos de más; una lista de reglas mal nombrada no se acepta.
import { describe, expect, it } from 'vitest';

import type { AuthorizationRequest } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule } from '@application/policies/AuthorizationRule';
import { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { ProfileId } from '@domain/value-objects/Identifier';

import { InMemoryAuthorizationAuditLog } from '../../../support/authorization-audit.ts';
import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { RecordingLogger } from '../../../support/logger.ts';

const PROFILE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId;
const VALID = {
  action: 'write',
  target: { profileId: PROFILE },
  environment: 'staging',
  confirmations: {},
};

function build(rules: readonly AuthorizationRule[]): {
  authorizer: RuleListAuthorizer;
  audit: InMemoryAuthorizationAuditLog;
} {
  const audit = new InMemoryAuthorizationAuditLog();
  return {
    audit,
    authorizer: new RuleListAuthorizer({
      rules,
      audit,
      clock: new FakeClock(5),
      ids: new SequentialIdGenerator(),
      logger: new RecordingLogger(),
    }),
  };
}

const allowAll: AuthorizationRule = { name: 'allow-all', evaluate: () => Promise.resolve({ allowed: true }) };

describe('RuleListAuthorizer rejects an invalid request', () => {
  it.each<[string, unknown]>([
    ['an unknown action', { ...VALID, action: 'drop_database' }],
    ['an unknown environment', { ...VALID, environment: 'db://u:p@prod/app' }],
    ['a profile that is not a UUID v7', { ...VALID, target: { profileId: 'prod-db' } }],
    ['a missing target', { ...VALID, target: undefined }],
    ['missing confirmations', { ...VALID, confirmations: undefined }],
    ['a malformed confirmation', { ...VALID, confirmations: { confirmationId: 'yes' } }],
    ['a malformed run', { ...VALID, runId: 42 }],
    [
      'an inherited action',
      Object.assign(Object.create({ action: 'write' }) as object, {
        target: VALID.target,
        environment: VALID.environment,
        confirmations: {},
      }),
    ],
    ['a null request', null],
  ])('with %s and records it without any field of the request', async (_case, request) => {
    const { authorizer, audit } = build([allowAll]);

    const result = await authorizer.authorize(request as AuthorizationRequest, new AbortController().signal);

    expect(result).toStrictEqual({
      ok: false,
      error: { authorizationId: '00000000-0000-7000-8000-000000000001', code: 'INVALID_REQUEST', reasons: [] },
    });
    expect(audit.decisions).toStrictEqual([
      {
        authorizationId: '00000000-0000-7000-8000-000000000001',
        occurredAt: 5,
        outcome: 'rejected',
        code: 'INVALID_REQUEST',
      },
    ]);
  });

  it('turns an invalid request whose record failed into AUDIT_FAILED', async () => {
    const { authorizer, audit } = build([allowAll]);
    audit.mode = 'fail';

    const result = await authorizer.authorize({ ...VALID, action: 'nope' } as never, new AbortController().signal);

    expect(result).toMatchObject({ ok: false, error: { code: 'AUDIT_FAILED' } });
  });
});

describe('RuleListAuthorizer works on a copy of the request', () => {
  it('drops extra fields before the rules and the record see the request', async () => {
    const seen: unknown[] = [];
    const spy: AuthorizationRule = {
      name: 'spy',
      evaluate: (request) => {
        seen.push(request);
        return Promise.resolve({ allowed: true });
      },
    };
    const { authorizer, audit } = build([spy]);
    const leaky = {
      ...VALID,
      connectionString: 'db://app:secret@host/app',
      target: { profileId: PROFILE, password: 'hunter2' },
      confirmations: { typedPhrase: 'app' },
    };

    await authorizer.authorize(leaky as AuthorizationRequest, new AbortController().signal);

    expect(seen).toStrictEqual([VALID]);
    expect(Object.isFrozen(seen[0])).toBe(true);
    expect(JSON.stringify(audit.decisions)).not.toMatch(/secret|hunter2|typedPhrase/u);
  });

  it('reads each field once, so a getter cannot show the rules one value and the record another', async () => {
    let reads = 0;
    const shifty = {
      ...VALID,
      get environment(): string {
        reads += 1;
        return reads === 1 ? 'development' : 'production';
      },
    };
    const environments: string[] = [];
    const spy: AuthorizationRule = {
      name: 'spy',
      evaluate: (request) => {
        environments.push(request.environment);
        return Promise.resolve({ allowed: true });
      },
    };
    const { authorizer, audit } = build([spy]);

    await authorizer.authorize(shifty as AuthorizationRequest, new AbortController().signal);

    expect(reads).toBe(1);
    expect(environments).toStrictEqual(['development']);
    expect(audit.decisions).toMatchObject([{ request: { environment: 'development' } }]);
  });
});

describe('RuleListAuthorizer validates its rules', () => {
  it.each(['', 'Target', 'target lock', '-lead', 'x'.repeat(65)])('refuses the rule name «%s»', (name) => {
    expect(() => build([{ ...allowAll, name }])).toThrow(RangeError);
  });

  it('refuses two rules with the same name', () => {
    expect(() => build([allowAll, allowAll])).toThrow(RangeError);
  });

  it('accepts the longest valid name', () => {
    expect(() => build([{ ...allowAll, name: `a${'-'.repeat(63)}` }])).not.toThrow();
  });
});
