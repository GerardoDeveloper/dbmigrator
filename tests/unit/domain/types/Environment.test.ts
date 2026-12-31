// Entornos de perfil (003 NC-003.4, §22.1): exactamente los cuatro valores, en orden, y nada más pasa por entorno.
import { describe, expect, expectTypeOf, it } from 'vitest';

import { ENVIRONMENTS, isEnvironment, type Environment } from '@domain/types/Environment';

describe('ENVIRONMENTS', () => {
  it('lists the four environments from the least to the most conservative', () => {
    expect(ENVIRONMENTS).toStrictEqual(['development', 'testing', 'staging', 'production']);
    expectTypeOf<Environment>().toEqualTypeOf<'development' | 'testing' | 'staging' | 'production'>();
  });
});

describe('isEnvironment', () => {
  it.each(ENVIRONMENTS)('accepts %s', (environment) => {
    expect(isEnvironment(environment)).toBe(true);
  });

  it.each([['Production'], ['prod'], [''], [null], [undefined], [0], [{ toString: () => 'production' }]])(
    'rejects %s',
    (value) => {
      expect(isEnvironment(value)).toBe(false);
    },
  );
});
