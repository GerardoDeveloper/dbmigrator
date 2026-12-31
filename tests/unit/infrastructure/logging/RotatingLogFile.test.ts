// Archivo de log con rotación (001 T046, §13): rota a los N bytes y al cambiar el día UTC, sigue el tamaño real si otro
// proceso escribe el mismo archivo, no lanza con disco lleno ni carpeta sin permiso, marca la línea cortada por una
// escritura parcial, acota la memoria, avisa una vez por episodio y deja de escribir al cerrarse. Reloj falso.
import { describe, expect, it } from 'vitest';

import { RotatingLogFile, type LogFileTrouble } from '@infrastructure/logging/RotatingLogFile';

import { FakeClock } from '../../../support/clock.ts';

import { MemoryLogFs } from './memory-log-fs.ts';

const DAY_MS = 86_400_000;
const path = (day: string, index: number): string => `/logs/core-${day}${index === 0 ? '' : `.${String(index)}`}.log`;

function file(options: { fs?: MemoryLogFs; clock?: FakeClock; maxFileBytes?: number; maxPendingBytes?: number } = {}) {
  const fs = options.fs ?? new MemoryLogFs();
  const clock = options.clock ?? new FakeClock(DAY_MS);
  const troubles: LogFileTrouble[] = [];
  const log = new RotatingLogFile({
    fs,
    clock,
    path,
    limits: { maxFileBytes: options.maxFileBytes ?? 1_000, maxPendingBytes: options.maxPendingBytes ?? 10_000 },
    onTrouble: (trouble) => troubles.push(trouble),
  });
  return { fs, clock, troubles, log };
}

describe('RotatingLogFile', () => {
  it('appends lines in order to the file of the UTC day, creating its folder', async () => {
    const { fs, log } = file();
    log.write('a\n');
    log.write('b\n');
    await log.flush();
    log.write('c\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('a\nb\nc\n');
    expect(fs.dirs).toContain('/logs');
  });

  it('opens nothing until the first line', async () => {
    const { fs, log } = file();
    await log.close();
    expect(fs.opens).toBe(0);
  });

  it('rotates to the next index when a batch does not fit, and always fits a batch in an empty file', async () => {
    const { fs, log } = file({ maxFileBytes: 10 });
    log.write('123456\n');
    await log.flush();
    log.write('abcdef\n');
    await log.flush();
    log.write('0123456789ABCDEF\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('123456\n');
    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe('abcdef\n');
    expect(fs.text('/logs/core-1970-01-02.2.log')).toBe('0123456789ABCDEF\n');
  });

  it('goes back to index 0 of the new day when the UTC day changes', async () => {
    const { fs, clock, log } = file({ maxFileBytes: 4 });
    log.write('aaa\n');
    await log.flush();
    log.write('bbb\n');
    await log.flush();
    clock.advance(DAY_MS);
    log.write('ccc\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe('bbb\n');
    expect(fs.text('/logs/core-1970-01-03.log')).toBe('ccc\n');
  });

  it('skips files that are already full when it opens, as after a restart the same day', async () => {
    const fs = new MemoryLogFs();
    fs.files.set('/logs/core-1970-01-02.log', { text: 'x'.repeat(10), mode: 0o100600 });
    fs.files.set('/logs/core-1970-01-02.1.log', { text: 'y'.repeat(10), mode: 0o100600 });
    const { log } = file({ fs, maxFileBytes: 10 });
    log.write('z\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.2.log')).toBe('z\n');
    expect(fs.closes).toBe(3);
  });

  it('follows the real size when another process writes the same file', async () => {
    const fs = new MemoryLogFs();
    const clock = new FakeClock(DAY_MS);
    const first = file({ fs, clock, maxFileBytes: 10 }).log;
    const second = file({ fs, clock, maxFileBytes: 10 }).log;
    for (const [log, line] of [
      [first, '1111\n'],
      [second, '2222\n'],
      [first, '3333\n'],
      [second, '4444\n'],
    ] as const) {
      log.write(line);
      await log.flush();
    }
    await Promise.all([first.close(), second.close()]);

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('1111\n2222\n');
    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe('3333\n4444\n');
  });

  it('removes group and other permissions from a file that already existed with them', async () => {
    const fs = new MemoryLogFs();
    fs.files.set('/logs/core-1970-01-02.log', { text: '', mode: 0o100644 });
    const { log } = file({ fs });
    log.write('a\n');
    await log.close();

    expect((fs.files.get('/logs/core-1970-01-02.log')?.mode ?? 0) & 0o777).toBe(0o600);
  });

  it('drops the batch on a full disk, warns once, and writes the next batch after reopening', async () => {
    const { fs, troubles, log } = file();
    fs.writeFaults.push('enospc', 'enospc');
    log.write('lost-1\n');
    await log.flush();
    log.write('lost-2\n');
    await log.flush();
    log.write('kept\n');
    await log.close();

    expect(troubles).toEqual(['write-failed']);
    expect(fs.text('/logs/core-1970-01-02.log')).toBe('\nkept\n');
    expect(fs.opens).toBe(3);
  });

  it('starts the next good write with a newline after a partial write, so the cut line stays apart', async () => {
    const { fs, log } = file();
    fs.writeFaults.push('partial');
    log.write('{"msg":"first"}\n');
    await log.flush();
    log.write('{"msg":"second"}\n');
    await log.close();

    const lines = fs.text('/logs/core-1970-01-02.log').split('\n');
    expect(lines.at(-2)).toBe('{"msg":"second"}');
    expect(lines[0]).toBe('{"msg":"');
  });

  it('never throws when the folder cannot be created, and warns once per episode', async () => {
    const { fs, troubles, log } = file();
    fs.mkdirFails = true;
    log.write('a\n');
    await log.flush();
    log.write('b\n');
    await log.flush();
    fs.mkdirFails = false;
    log.write('c\n');
    await log.flush();
    fs.mkdirFails = true;
    // El archivo sigue abierto: la carpeta ya no hace falta.
    log.write('d\n');
    await log.close();

    expect(troubles).toEqual(['write-failed']);
    expect(fs.text('/logs/core-1970-01-02.log')).toBe('c\nd\n');
  });

  it('drops new lines past the pending limit while a write is stuck: memory stays bounded', async () => {
    const { fs, troubles, log } = file({ maxPendingBytes: 10 });
    fs.writeFaults.push('hang');
    log.write('first\n');
    await new Promise((resolve) => setImmediate(resolve));
    for (let index = 0; index < 1_000; index += 1) log.write('12345\n');

    expect(troubles).toEqual(['lines-dropped']);
    expect(fs.writes).toBe(1);
  });

  it('keeps working when the trouble callback throws', async () => {
    const fs = new MemoryLogFs();
    fs.writeFaults.push('enospc');
    const log = new RotatingLogFile({
      fs,
      clock: new FakeClock(DAY_MS),
      path,
      limits: { maxFileBytes: 100, maxPendingBytes: 100 },
      onTrouble: () => {
        throw new Error('stderr gone');
      },
    });
    log.write('a\n');
    await log.flush();
    log.write('b\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('\nb\n');
  });

  it('ignores a failing close of a broken file', async () => {
    const { fs, log } = file();
    fs.closeFails = true;
    fs.writeFaults.push('enospc');
    log.write('a\n');
    await log.flush();
    await expect(log.close()).resolves.toBeUndefined();
  });

  it('ignores lines after close', async () => {
    const { fs, log } = file();
    log.write('a\n');
    await log.close();
    log.write('b\n');
    await log.flush();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('a\n');
  });

  it('keeps the last valid day when the clock goes invalid, and uses a fixed name before any valid day', async () => {
    const fs = new MemoryLogFs();
    const clock = { now: (): number => Number.NaN };
    const broken = new RotatingLogFile({
      fs,
      clock,
      path,
      limits: { maxFileBytes: 100, maxPendingBytes: 100 },
      onTrouble: () => undefined,
    });
    broken.write('a\n');
    await broken.close();
    expect(fs.text('/logs/core-invalid-date.log')).toBe('a\n');

    let now = DAY_MS;
    const flaky = new RotatingLogFile({
      fs,
      clock: { now: () => now },
      path,
      limits: { maxFileBytes: 100, maxPendingBytes: 100 },
      onTrouble: () => undefined,
    });
    flaky.write('b\n');
    await flaky.flush();
    now = Number.NaN;
    flaky.write('c\n');
    await flaky.close();
    expect(fs.text('/logs/core-1970-01-02.log')).toBe('b\nc\n');
  });

  it('gives up after the last rotation index instead of looping forever', async () => {
    const fs = new MemoryLogFs();
    const full = { text: 'x', mode: 0o100600 };
    // Todo archivo que se abra ya está lleno.
    fs.open = (opened) => {
      fs.files.set(opened, full);
      return MemoryLogFs.prototype.open.call(fs, opened);
    };
    const { troubles, log } = file({ fs, maxFileBytes: 1 });
    log.write('a\n');
    await log.close();

    expect(troubles).toEqual(['write-failed']);
    expect(fs.opens).toBe(10_001);
  });
});
