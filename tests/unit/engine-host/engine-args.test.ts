// Argumentos de engine (012 T005, FR-008): exactamente `--parent-pid=<entero positivo>`; cualquier otra cosa es
// ENGINE_INVALID_ARGS, sin citar lo recibido.
import { describe, expect, it } from 'vitest';

import { parseEngineArgs } from '@engine-host/engine-args';

const INVALID = { ok: false, error: { code: 'ENGINE_INVALID_ARGS' } };

describe('parseEngineArgs', () => {
  it('accepts the parent pid as a positive decimal', () => {
    expect(parseEngineArgs(['--parent-pid=4242'])).toEqual({ ok: true, value: { parentPid: 4242 } });
    expect(parseEngineArgs(['--parent-pid', '1'])).toEqual({ ok: true, value: { parentPid: 1 } });
  });

  it.each([
    ['missing', []],
    ['zero', ['--parent-pid=0']],
    ['negative', ['--parent-pid=-5']],
    ['leading zero', ['--parent-pid=0123']],
    ['not a number', ['--parent-pid=abc']],
    ['fraction', ['--parent-pid=1.5']],
    ['exponent', ['--parent-pid=1e3']],
    ['spaces', ['--parent-pid= 12']],
    ['beyond a safe integer', ['--parent-pid=9007199254740993']],
    ['empty', ['--parent-pid=']],
    ['repeated', ['--parent-pid=1', '--parent-pid=2']],
    ['unknown option', ['--parent-pid=1', '--other=2']],
    ['positional', ['--parent-pid=1', 'extra']],
    ['flag without value', ['--parent-pid']],
  ])('rejects %s', (_case, argv) => {
    expect(parseEngineArgs(argv)).toEqual(INVALID);
  });
});
