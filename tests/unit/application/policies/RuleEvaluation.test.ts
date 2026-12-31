// Evaluación de una regla (001 T059, NC-001.9): solo `{ allowed: true }` exacto da permiso; todo lo demás es un rechazo
// con un código constante, y la cancelación corta la espera de una regla colgada.
import { describe, expect, it } from 'vitest';

import type { AuthorizationRequest } from '@application/ports/OperationAuthorizer';
import type { AuthorizationRule, RuleVerdict } from '@application/policies/AuthorizationRule';
import { evaluateRule } from '@application/policies/RuleEvaluation';
import type { ProfileId } from '@domain/value-objects/Identifier';

import { RecordingLogger } from '../../../support/logger.ts';

const REQUEST: AuthorizationRequest = {
  action: 'delete',
  target: { profileId: '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId },
  environment: 'development',
  confirmations: {},
};

const rule = (evaluate: AuthorizationRule['evaluate']): AuthorizationRule => ({ name: 'given', evaluate });
const run = (target: AuthorizationRule, signal = new AbortController().signal): ReturnType<typeof evaluateRule> =>
  evaluateRule(target, 'recorded-name', { request: REQUEST, signal, logger: new RecordingLogger() });

describe('evaluateRule', () => {
  it('returns nothing for an exact permit, even if it also carries a code', async () => {
    expect(await run(rule(() => Promise.resolve({ allowed: true })))).toBeUndefined();
    expect(await run(rule(() => Promise.resolve({ allowed: true, code: 'X' } as RuleVerdict)))).toBeUndefined();
  });

  it('reports a rejection under the recorded name, not the name the rule shows now', async () => {
    const result = await run(rule(() => Promise.resolve({ allowed: false, code: 'NO_BACKUP' })));

    expect(result).toStrictEqual({ rule: 'recorded-name', code: 'NO_BACKUP' });
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('hands the rule the request and the signal it got', async () => {
    const controller = new AbortController();
    const seen: unknown[] = [];

    await run(
      rule((request, signal) => {
        seen.push(request, signal);
        return Promise.resolve({ allowed: true });
      }),
      controller.signal,
    );

    expect(seen).toStrictEqual([REQUEST, controller.signal]);
  });

  it('gives up on a hung rule when the signal is already aborted', async () => {
    const result = await run(
      rule(() => new Promise<RuleVerdict>(() => undefined)),
      AbortSignal.abort(),
    );

    expect(result).toStrictEqual({ rule: 'recorded-name', code: 'RULE_FAILED' });
  });

  it('removes its abort listener once the rule answers', async () => {
    const controller = new AbortController();
    let listeners = 0;
    const signal = controller.signal;
    const add = signal.addEventListener.bind(signal);
    const remove = signal.removeEventListener.bind(signal);
    signal.addEventListener = (...args: Parameters<typeof add>): void => {
      listeners += 1;
      add(...args);
    };
    signal.removeEventListener = (...args: Parameters<typeof remove>): void => {
      listeners -= 1;
      remove(...args);
    };

    await run(
      rule(() => Promise.resolve({ allowed: true })),
      signal,
    );

    expect(listeners).toBe(0);
  });

  it.each<[string, AuthorizationRule['evaluate']]>([
    [
      'throws',
      () => {
        throw new Error('password=hunter2');
      },
    ],
    ['rejects', () => Promise.reject(new Error('password=hunter2'))],
  ])('warns with a fixed message, without the error, when the rule %s', async (_case, evaluate) => {
    const logger = new RecordingLogger();

    const result = await evaluateRule(rule(evaluate), 'recorded-name', {
      request: REQUEST,
      signal: new AbortController().signal,
      logger,
    });

    expect(result).toStrictEqual({ rule: 'recorded-name', code: 'RULE_FAILED' });
    expect(logger.entries).toStrictEqual([
      { level: 'warn', msg: 'authorization rule threw; counted as a rejection', fields: undefined },
    ]);
  });

  it('does not warn when a rule rejects or answers something malformed', async () => {
    const logger = new RecordingLogger();
    const signal = new AbortController().signal;

    await evaluateRule(
      rule(() => Promise.resolve({ allowed: false, code: 'NO_BACKUP' })),
      'a',
      {
        request: REQUEST,
        signal,
        logger,
      },
    );
    await evaluateRule(
      rule(() => Promise.resolve(null as unknown as RuleVerdict)),
      'b',
      { request: REQUEST, signal, logger },
    );

    expect(logger.entries).toStrictEqual([]);
  });
});
