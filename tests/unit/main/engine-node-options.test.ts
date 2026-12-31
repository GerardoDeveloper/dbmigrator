// Opciones de Node que core pasa a engine (012 FR-006): solo `--import`, en sus dos formas; ni depurador, ni volcados
// de memoria, ni título, ni ninguna otra.
import { describe, expect, it } from 'vitest';

import { engineNodeOptions } from '@main/engine-node-options';

describe('engineNodeOptions', () => {
  it('keeps --import in both forms, in order', () => {
    expect(engineNodeOptions(['--import', '/a.ts', '--import=/b.ts'])).toEqual(['--import', '/a.ts', '--import=/b.ts']);
  });

  it.each([
    ['--inspect=0'],
    ['--inspect-brk'],
    ['--heapsnapshot-signal=SIGUSR2'],
    ['--cpu-prof'],
    ['--report-on-signal'],
    ['--title=canary'],
    ['--require'],
    ['--expose-gc'],
    ['--importx=/a.ts'],
    ['=--import'],
  ])('drops %s', (option) => {
    expect(engineNodeOptions([option, '--import', '/a.ts'])).toEqual(['--import', '/a.ts']);
  });

  it('drops an option that is not allowed together with its separate value', () => {
    expect(engineNodeOptions(['--require', '/evil.js'])).toEqual([]);
  });

  it('drops a trailing --import without a value', () => {
    expect(engineNodeOptions(['--import'])).toEqual([]);
  });

  it('returns an empty list for an empty execArgv', () => {
    expect(engineNodeOptions([])).toEqual([]);
  });
});
