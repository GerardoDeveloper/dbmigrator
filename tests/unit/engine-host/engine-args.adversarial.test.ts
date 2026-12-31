// test-breaker de 012 T005: argumentos de engine. Solo se acepta exactamente `--parent-pid=<decimal positivo seguro>`
// (o su forma separada), una vez y sin nada más; cualquier otra cosa da ENGINE_INVALID_ARGS sin citar lo recibido.
// Propiedades con fast-check y semilla fija: ida y vuelta de todo entero seguro positivo, y rechazo de todo texto que
// no sea un decimal canónico. Fuzz de argv arbitrario: nunca lanza.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseEngineArgs } from '@engine-host/engine-args';

const SEED = 0x012_7005;
const INVALID = { ok: false, error: { code: 'ENGINE_INVALID_ARGS' } };

describe('parseEngineArgs edges', () => {
  it.each([[['--parent-pid=1']], [['--parent-pid', '42']], [[`--parent-pid=${String(Number.MAX_SAFE_INTEGER)}`]]])(
    'accepts %j',
    (argv) => {
      expect(parseEngineArgs(argv).ok).toBe(true);
    },
  );

  it.each([
    [[]],
    [['--parent-pid']],
    [['--parent-pid=']],
    [['--parent-pid=0']],
    [['--parent-pid=-0']],
    [['--parent-pid=-1']],
    [['--parent-pid', '-1']],
    [['--parent-pid=1e3']],
    [['--parent-pid=0x10']],
    [['--parent-pid=1.0']],
    [['--parent-pid= 5']],
    [['--parent-pid=5 ']],
    [['--parent-pid=5\n']],
    [['--parent-pid=5\u0000']],
    [['--parent-pid=\uFEFF5']],
    [['--parent-pid=\uFF15']],
    [['--parent-pid=\u0665']],
    [['--parent-pid=Infinity']],
    [['--parent-pid=NaN']],
    [[`--parent-pid=${String(Number.MAX_SAFE_INTEGER + 1)}`]],
    [['--parent-pid=99999999999999999999999999']],
    [['--parent-pid=5', '--parent-pid=5']],
    [['--parent-pid=5', 'extra']],
    [['--parent-pid=5', '--', 'extra']],
    [['--parent-pid=5', '--other=1']],
    [['--PARENT-PID=5']],
    [['--__proto__=5']],
    [['-p', '5']],
  ])('rejects %j without echoing it', (argv) => {
    const result = parseEngineArgs(argv);
    expect(result).toEqual(INVALID);
    expect(JSON.stringify(result)).not.toContain('5\u0000');
  });
});

describe('parseEngineArgs properties', () => {
  it('round-trips every positive safe integer', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }), (pid) => {
        const result = parseEngineArgs([`--parent-pid=${String(pid)}`]);
        return result.ok && result.value.parentPid === pid;
      }),
      { seed: SEED, numRuns: 500 },
    );
  });

  it('rejects any value that is not a canonical positive decimal', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 24 }), (raw) => {
        fc.pre(!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw)));
        return !parseEngineArgs([`--parent-pid=${raw}`]).ok;
      }),
      { seed: SEED, numRuns: 1000 },
    );
  });

  it('never throws on an arbitrary argv (fuzz)', async () => {
    await fc.assert(
      fc.property(fc.array(fc.string({ unit: 'binary', maxLength: 32 }), { maxLength: 6 }), (argv) => {
        const result = parseEngineArgs(argv);
        return result.ok || JSON.stringify(result) === JSON.stringify(INVALID);
      }),
      { seed: SEED, numRuns: 1000 },
    );
  });
});
