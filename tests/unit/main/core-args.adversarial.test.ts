// Pruebas adversariales de los argumentos de core, del logger a stderr y de la guarda de stdout (012 T002 y T003, FR-005
// (a), FR-006; test-breaker): opciones repetidas o con `=` adentro, valores vacíos o raros, un reloj que devuelve NaN y
// escrituras a stdout por todos los caminos que da Node.
import { PassThrough } from 'node:stream';
import type { Console } from 'node:console';

import { describe, expect, it } from 'vitest';

import { StderrLogger } from '@infrastructure/logging/StderrLogger';
import { claimStdout } from '@infrastructure/system/StdoutGuard';
import { parseCoreArgs } from '@main/core-args';

const base = {
  'engine-entry': '/app/engine.js',
  'app-version': '1.2.3',
  'user-data-dir': '/d',
  'logs-dir': '/l',
  'secrets-backend': 'os_keystore',
};
const argv = (overrides: Record<string, string> = {}): string[] =>
  Object.entries({ ...base, ...overrides }).map(([key, value]) => `--${key}=${value}`);
const INVALID = { ok: false, error: { code: 'CORE_INVALID_ARGS' } };

describe('parseCoreArgs adversarial', () => {
  it('rejects a repeated option instead of silently keeping the last one («uno de más corta el arranque»)', () => {
    expect(parseCoreArgs([...argv(), '--secrets-backend=master_password'])).toEqual(INVALID);
  });

  it('keeps an `=` inside the value', () => {
    const parsed = parseCoreArgs(argv({ 'engine-entry': '/app/a=b.js' }));
    expect(parsed.ok && parsed.value.engineEntry).toBe('/app/a=b.js');
  });

  it.each([
    ['empty engine entry', ['--engine-entry=', ...argv().slice(1)]],
    ['option without value at the end', [...argv().slice(0, 4), '--secrets-backend']],
    ['positional argument', [...argv(), 'extra']],
    ['short option', [...argv(), '-x']],
    ['unknown option', [...argv(), '--inspect=0']],
    ['prototype name as enum value', argv({ 'secrets-backend': '__proto__' })],
    ['double dash terminator with a positional', [...argv(), '--', 'x']],
  ])('rejects %s', (_name, args) => {
    expect(parseCoreArgs(args)).toEqual(INVALID);
  });

  it('never echoes an offending argument in the error', () => {
    const result = parseCoreArgs([...argv(), '--password=canary-arg-1']);
    expect(JSON.stringify(result)).not.toContain('canary-arg-1');
  });
});

describe('StderrLogger adversarial', () => {
  it('does not throw when the injected clock returns NaN (a log line must never take the sidecar down)', () => {
    const lines: string[] = [];
    const logger = new StderrLogger({
      process: 'core',
      clock: { now: () => Number.NaN },
      write: (line) => lines.push(line),
    });
    expect(() => {
      logger.warn('engine command ignored: no run in progress');
    }).not.toThrow();
  });

  it('writes one line per call even with RTL, NUL, BOM and combining marks in the fixed message', () => {
    const lines: string[] = [];
    const logger = new StderrLogger({ process: 'engine', clock: { now: () => 0 }, write: (line) => lines.push(line) });
    logger.info('\u202Eabc\u0000\uFEFFe\u0301\n');
    expect(lines).toHaveLength(1);
    expect(lines[0]?.split('\n')).toHaveLength(2);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({ ts: '1970-01-01T00:00:00.000Z', process: 'engine' });
  });
});

describe('claimStdout adversarial', () => {
  it('sends console.* of every level and process.stdout.write to stderr, and nothing to the protocol stream', () => {
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const owner = { stdout, stderr };
    const host = { console: undefined as unknown as Console };
    const protocol = claimStdout(owner, host);
    const seen: Buffer[] = [];
    protocol.on('data', (chunk: Buffer) => seen.push(chunk));
    host.console.log('a');
    host.console.info('b');
    host.console.debug('c');
    host.console.table([{ x: 1 }]);
    host.console.dir({ y: 2 });
    owner.stdout.write('d');

    expect(protocol).toBe(stdout);
    expect(seen).toHaveLength(0);
    expect(String(stderr.read() as Buffer | null)).toContain('d');
  });
});
