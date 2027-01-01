// Pruebas adversariales del archivo de log con rotación (001 T046, §13, FR-018; test-breaker): bordes del tope exacto,
// línea más grande que el tope, orden de los archivos rotados tras reiniciar el proceso o cruzar la medianoche cuando
// el nombre no lleva el día (el archivo de un Run), y reloj que retrocede. Reloj falso y sistema de archivos en memoria.
import { describe, expect, it } from 'vitest';

import { RotatingLogFile } from '@infrastructure/logging/RotatingLogFile';

import { FakeClock } from '../../../support/clock.ts';

import { MemoryLogFs } from './memory-log-fs.ts';

const DAY_MS = 86_400_000;
const suffix = (index: number): string => (index === 0 ? '' : `.${String(index)}`);
const dayPath = (day: string, index: number): string => `/logs/core-${day}${suffix(index)}.log`;
// Igual que `LogFiles.run`: el archivo de un Run no lleva el día en el nombre.
const runPath = (_day: string, index: number): string => `/logs/runs/r${suffix(index)}.log`;

function file(options: {
  fs?: MemoryLogFs;
  clock?: FakeClock;
  maxFileBytes: number;
  path?: (day: string, index: number) => string;
}) {
  const fs = options.fs ?? new MemoryLogFs();
  const clock = options.clock ?? new FakeClock(DAY_MS);
  const log = new RotatingLogFile({
    fs,
    clock,
    path: options.path ?? dayPath,
    limits: { maxFileBytes: options.maxFileBytes, maxPendingBytes: 1_000_000 },
    onTrouble: () => undefined,
  });
  return { fs, clock, log };
}

describe('RotatingLogFile adversarial: size limit borders', () => {
  it('keeps a batch that leaves the file at exactly the limit, and rotates at limit + 1', async () => {
    const { fs, log } = file({ maxFileBytes: 10 });
    log.write('12345\n');
    await log.flush();
    // 6 + 4 = 10: entra justo.
    log.write('abc\n');
    await log.flush();
    // 10 + 1 = 11: pasa al siguiente.
    log.write('\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('12345\nabc\n');
    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe('\n');
  });

  it('writes a single line larger than the limit whole into its own empty file, never split', async () => {
    const { fs, log } = file({ maxFileBytes: 8 });
    log.write('a\n');
    await log.flush();
    const big = `${'x'.repeat(30)}\n`;
    log.write(big);
    await log.flush();
    log.write('b\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('a\n');
    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe(big);
    expect(fs.text('/logs/core-1970-01-02.2.log')).toBe('b\n');
  });

  it('counts the limit in bytes, not in UTF-16 units, with emoji and combining marks', async () => {
    // '👍' son 4 bytes y 'é' (e + U+0301) son 3: 'a👍é\n' = 1 + 4 + 3 + 1 = 9 bytes en 5 unidades UTF-16.
    const { fs, log } = file({ maxFileBytes: 12 });
    log.write('a👍e\u0301\n');
    await log.flush();
    log.write('zzzz\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('a👍e\u0301\n');
    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe('zzzz\n');
  });
});

describe('RotatingLogFile adversarial: order of rotated files', () => {
  // Un lector concatena `x.log`, `x.1.log`, `x.2.log`…: una línea nueva en un índice menor que uno ya usado queda
  // antes que líneas más viejas. El índice de un archivo nunca vuelve atrás mientras el nombre sea el mismo.
  it('after a restart the same day, appends to the last rotated file, not to an earlier one with room', async () => {
    const fs = new MemoryLogFs();
    // Antes del reinicio: el 0 rotó con 990 de 1000 bytes porque un lote de 20 no entraba; el 1 tiene la línea nueva.
    fs.files.set('/logs/core-1970-01-02.log', { text: `${'o'.repeat(989)}\n`, mode: 0o100600 });
    fs.files.set('/logs/core-1970-01-02.1.log', { text: 'newer\n', mode: 0o100600 });
    const { log } = file({ fs, maxFileBytes: 1_000 });
    log.write('late\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe('newer\nlate\n');
    expect(fs.text('/logs/core-1970-01-02.log')).toBe(`${'o'.repeat(989)}\n`);
  });

  it('crossing UTC midnight on a file whose name has no day keeps the current index', async () => {
    const { fs, clock, log } = file({ maxFileBytes: 10, path: runPath });
    log.write('aaaaaaa\n');
    await log.flush();
    // 8 + 8 no entra: rota al 1.
    log.write('bbbbbbb\n');
    await log.flush();
    clock.advance(DAY_MS);
    // 1 + 8 = 9 entraría en el 0, pero el 0 ya es historia: la línea va al 1 (o a uno posterior).
    log.write('c\n');
    await log.close();

    expect(fs.text('/logs/runs/r.log')).toBe('aaaaaaa\n');
    expect(fs.text('/logs/runs/r.1.log')).toBe('bbbbbbb\nc\n');
  });

  it('keeps writing lines in order when the clock goes back a day: no line is lost or duplicated', async () => {
    const { fs, clock, log } = file({ maxFileBytes: 1_000 });
    log.write('one\n');
    await log.flush();
    clock.set(DAY_MS - 1);
    log.write('two\n');
    await log.flush();
    clock.set(DAY_MS);
    log.write('three\n');
    await log.close();

    const all = [...fs.files.values()].map((entry) => entry.text).join('');
    expect(all.split('\n').filter(Boolean).sort()).toEqual(['one', 'three', 'two']);
  });
});
