// Carpeta de logs de engine (001 T046, §13): `core` le pasa `--logs-dir` con la misma forma que valida para sí; es
// opcional (sin ella, engine registra solo en stderr), una sola vez y no vacía.
import { describe, expect, it } from 'vitest';

import { parseEngineArgs } from '@engine-host/engine-args';

const INVALID = { ok: false, error: { code: 'ENGINE_INVALID_ARGS' } };

describe('parseEngineArgs --logs-dir', () => {
  it('accepts the folder in both forms and in any order', () => {
    expect(parseEngineArgs(['--parent-pid=7', '--logs-dir=/l'])).toStrictEqual({
      ok: true,
      value: { parentPid: 7, logsDir: '/l' },
    });
    expect(parseEngineArgs(['--logs-dir', '/l', '--parent-pid', '7'])).toStrictEqual({
      ok: true,
      value: { parentPid: 7, logsDir: '/l' },
    });
  });

  it('leaves the folder undefined when it does not come', () => {
    expect(parseEngineArgs(['--parent-pid=7'])).toStrictEqual({
      ok: true,
      value: { parentPid: 7, logsDir: undefined },
    });
  });

  it.each([
    ['empty', ['--parent-pid=7', '--logs-dir=']],
    ['repeated', ['--parent-pid=7', '--logs-dir=/a', '--logs-dir=/b']],
    ['too long', ['--parent-pid=7', `--logs-dir=/${'x'.repeat(4096)}`]],
    ['without the parent pid', ['--logs-dir=/l']],
    ['relative', ['--parent-pid=7', '--logs-dir=logs']],
    ['dot-relative', ['--parent-pid=7', '--logs-dir=../logs']],
    ['with a NUL byte', ['--parent-pid=7', '--logs-dir=/l/a\u0000b']],
  ])('rejects a folder %s', (_case, argv) => {
    expect(parseEngineArgs(argv)).toEqual(INVALID);
  });
});
