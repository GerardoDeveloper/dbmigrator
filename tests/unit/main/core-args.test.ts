// Argumentos de arranque de core (012 T002): los cinco obligatorios, validados con el contrato de AppInfo; uno de más,
// uno que falta o uno mal formado corta con CORE_INVALID_ARGS sin citar lo recibido.
import { describe, expect, it } from 'vitest';

import { parseCoreArgs } from '@main/core-args';

const VALID = [
  '--engine-entry=/app/engine.js',
  '--app-version=1.2.3',
  '--user-data-dir=/home/u/.local/share/dbm',
  '--logs-dir=/home/u/.local/share/dbm/logs',
  '--secrets-backend=os_keystore',
];
const INVALID = { ok: false, error: { code: 'CORE_INVALID_ARGS' } };

describe('parseCoreArgs', () => {
  it('reads the five startup arguments', () => {
    expect(parseCoreArgs(VALID)).toEqual({
      ok: true,
      value: {
        engineEntry: '/app/engine.js',
        appVersion: '1.2.3',
        userDataDir: '/home/u/.local/share/dbm',
        logsDir: '/home/u/.local/share/dbm/logs',
        secretsBackend: 'os_keystore',
      },
    });
  });

  it('accepts the separate-value form', () => {
    expect(parseCoreArgs(['--engine-entry', '/e', ...VALID.slice(1)]).ok).toBe(true);
  });

  it.each([
    ['a missing argument', VALID.slice(1)],
    ['an unknown argument', [...VALID, '--password=hunter2']],
    ['a positional argument', [...VALID, 'hunter2']],
    ['an unknown secrets backend', [...VALID.slice(0, 4), '--secrets-backend=plain']],
    ['an empty version', ['--app-version=', ...VALID.filter((arg) => !arg.startsWith('--app-version'))]],
  ])('rejects %s with only a code', (_case, argv) => {
    const result = parseCoreArgs(argv);

    expect(result).toEqual(INVALID);
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });
});

describe('parseCoreArgs strictness', () => {
  it.each([
    ['a relative engine entry', ['--engine-entry=engine.js', ...VALID.slice(1)]],
    ['a dot-relative engine entry', ['--engine-entry=./engine.js', ...VALID.slice(1)]],
    ['a repeated option in the spaced form', [...VALID, '--logs-dir', '/other']],
    ['the same option twice with the same value', [...VALID, VALID[0] ?? '']],
  ])('rejects %s', (_name, argv) => {
    expect(parseCoreArgs(argv)).toEqual({ ok: false, error: { code: 'CORE_INVALID_ARGS' } });
  });
});
