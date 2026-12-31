// Avisos de RuleListAuthorizer (001 T059, NC-001.9): cuando una regla o el registro lanzan, la decisión no da permiso y
// queda un aviso fijo en el Logger para que la causa no se pierda. El aviso nunca trae el mensaje del error, que puede
// citar rutas, datos o credenciales.
import { describe, expect, it } from 'vitest';

import type { AuthorizationRequest } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule } from '@application/policies/AuthorizationRule';
import { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { ProfileId } from '@domain/value-objects/Identifier';

import { InMemoryAuthorizationAuditLog } from '../../../support/authorization-audit.ts';
import { FakeClock } from '../../../support/clock.ts';
import { SequentialIdGenerator } from '../../../support/ids.ts';
import { RecordingLogger } from '../../../support/logger.ts';

const REQUEST: AuthorizationRequest<'write'> = {
  action: 'write',
  target: { profileId: '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId },
  environment: 'staging',
  confirmations: {},
};
const ALLOW: AuthorizationRule = { name: 'environment', evaluate: () => Promise.resolve({ allowed: true }) };
const THROWS: AuthorizationRule = {
  name: 'broken',
  evaluate: () => {
    throw new Error('password=hunter2');
  },
};

function setup(rules: readonly AuthorizationRule[]): {
  authorizer: RuleListAuthorizer;
  audit: InMemoryAuthorizationAuditLog;
  logger: RecordingLogger;
} {
  const audit = new InMemoryAuthorizationAuditLog();
  const logger = new RecordingLogger();
  const deps = { rules, audit, clock: new FakeClock(1), ids: new SequentialIdGenerator(), logger };
  return { authorizer: new RuleListAuthorizer(deps), audit, logger };
}

const live = (): AbortSignal => new AbortController().signal;

describe('RuleListAuthorizer warns when a dependency throws', () => {
  it('warns once for a rule that throws and still records the rejection', async () => {
    const { authorizer, audit, logger } = setup([ALLOW, THROWS]);

    const result = await authorizer.authorize(REQUEST, live());

    expect(result).toMatchObject({ ok: false, error: { code: 'RULES_REJECTED' } });
    expect(audit.decisions).toMatchObject([
      { outcome: 'rejected', reasons: [{ rule: 'broken', code: 'RULE_FAILED' }] },
    ]);
    expect(logger.entries).toStrictEqual([
      { level: 'warn', msg: 'authorization rule threw; counted as a rejection', fields: undefined },
    ]);
  });

  it('warns once for an audit log that throws, and gives no permit', async () => {
    const { authorizer, audit, logger } = setup([ALLOW]);
    audit.mode = 'throw';

    const result = await authorizer.authorize(REQUEST, live());

    expect(result).toMatchObject({ ok: false, error: { code: 'AUDIT_FAILED' } });
    expect(logger.entries).toStrictEqual([
      { level: 'warn', msg: 'authorization audit log threw; the decision gives no permit', fields: undefined },
    ]);
  });

  it('does not warn when the audit log answers that it failed, nor on a plain permit', async () => {
    const failing = setup([ALLOW]);
    failing.audit.mode = 'fail';
    const permitted = setup([ALLOW]);

    expect(await failing.authorizer.authorize(REQUEST, live())).toMatchObject({ ok: false });
    expect(await permitted.authorizer.authorize(REQUEST, live())).toMatchObject({ ok: true });
    expect([...failing.logger.entries, ...permitted.logger.entries]).toStrictEqual([]);
  });

  it('never puts the error message in a warning', async () => {
    const { authorizer, audit, logger } = setup([THROWS]);
    audit.mode = 'throw';

    await authorizer.authorize(REQUEST, live());

    expect(logger.entries).toHaveLength(2);
    expect(JSON.stringify(logger.entries)).not.toMatch(/hunter2|secret/u);
  });
});
