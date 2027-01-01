// Ciclo de vida y orden de los archivos rotados (001 T046, §13): `release` suelta el archivo y la línea siguiente lo
// vuelve a abrir al final, en el mismo índice; al abrir se sigue en el último archivo con líneas y no se cuenta uno
// vacío; buscarlo no crea archivos. Reloj falso y sistema de archivos en memoria.
import { describe, expect, it } from 'vitest';

import { RotatingLogFile } from '@infrastructure/logging/RotatingLogFile';

import { FakeClock } from '../../../support/clock.ts';

import { MemoryLogFs } from './memory-log-fs.ts';

const path = (day: string, index: number): string => `/logs/core-${day}${index === 0 ? '' : `.${String(index)}`}.log`;

function file(fs = new MemoryLogFs(), maxFileBytes = 1_000) {
  const log = new RotatingLogFile({
    fs,
    clock: new FakeClock(86_400_000),
    path,
    limits: { maxFileBytes, maxPendingBytes: 10_000 },
    onTrouble: () => undefined,
  });
  return { fs, log };
}

describe('RotatingLogFile lifecycle', () => {
  it('releases the file after writing what was queued, and the next line reopens it at the end', async () => {
    const { fs, log } = file();
    log.write('a\n');
    await log.release();
    const closesAfterRelease = fs.closes;
    log.write('b\n');
    await log.close();

    expect(closesAfterRelease).toBe(1);
    expect(fs.text('/logs/core-1970-01-02.log')).toBe('a\nb\n');
  });

  it('writes a line queued during a release before letting the file go', async () => {
    const { fs, log } = file();
    log.write('a\n');
    const releasing = log.release();
    log.write('b\n');
    await releasing;

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('a\nb\n');
  });

  it('keeps the rotation index across a release instead of going back to an earlier file', async () => {
    const { fs, log } = file(new MemoryLogFs(), 6);
    log.write('aaa\n');
    await log.flush();
    log.write('bb\n');
    await log.release();
    // `bb` rotó al 1; el 0 tiene lugar para `c`, pero ya es historia.
    log.write('c\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('aaa\n');
    expect(fs.text('/logs/core-1970-01-02.1.log')).toBe('bb\nc\n');
  });

  it('does not count an empty later file as used, and creates no file while looking', async () => {
    const fs = new MemoryLogFs();
    fs.files.set('/logs/core-1970-01-02.log', { text: 'old\n', mode: 0o100600 });
    fs.files.set('/logs/core-1970-01-02.1.log', { text: '', mode: 0o100600 });
    const { log } = file(fs);
    log.write('new\n');
    await log.close();

    expect(fs.text('/logs/core-1970-01-02.log')).toBe('old\nnew\n');
    expect([...fs.files.keys()].sort()).toEqual(['/logs/core-1970-01-02.1.log', '/logs/core-1970-01-02.log']);
  });
});
