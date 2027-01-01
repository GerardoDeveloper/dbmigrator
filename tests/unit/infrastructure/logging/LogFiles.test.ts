// Ciclo de vida de los archivos de Run (001 T046, §13): un Run desalojado mientras su archivo se suelta vuelve como el
// mismo objeto y escribe después de lo anterior; con el disco colgado y la memoria de archivos llena se descarta y se avisa una vez, y se vuelve a avisar tras recuperarse.
import { describe, expect, it } from 'vitest';

import { LogFiles, MAX_OPEN_RUN_FILES } from '@infrastructure/logging/LogFiles';
import type { LogFileTrouble } from '@infrastructure/logging/RotatingLogFile';

import { FakeClock } from '../../../support/clock.ts';

import { MemoryLogFs } from './memory-log-fs.ts';

// Identificadores UUID v7 válidos: `LogFiles` no abre archivo para otro formato.
const id = (index: number): string => `0190a000-0000-7000-8000-${String(index).padStart(12, '0')}`;

function files(fs = new MemoryLogFs()) {
  const troubles: LogFileTrouble[] = [];
  const logs = new LogFiles({
    fs,
    clock: new FakeClock(0),
    dir: '/l',
    name: 'core',
    limits: { maxFileBytes: 10_000, maxPendingBytes: 10_000 },
    onTrouble: (trouble) => troubles.push(trouble),
  });
  return { fs, troubles, logs };
}

/** Deja correr las promesas ya resueltas del doble, sin reloj. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
}

describe('LogFiles lifecycle', () => {
  it('gives back the same file for a Run that comes back while its file is still being released', () => {
    const { logs } = files();
    const first = logs.run(id(0));
    for (let index = 1; index <= MAX_OPEN_RUN_FILES; index += 1) logs.run(id(index));

    expect(logs.run(id(0))).toBe(first);
  });

  it('writes the lines of a Run closed with closeRun and then used again in order, in one file', async () => {
    const { fs, logs } = files();
    logs.run(id(0)).write('one\n');
    const closing = logs.closeRun(id(0));
    logs.run(id(0)).write('two\n');
    await closing;
    await logs.close();

    expect(fs.text(`/l/runs/${id(0)}.log`)).toBe('one\ntwo\n');
    expect(fs.files.size).toBe(1);
  });

  it('drops lines of new Runs and warns once while the disk hangs with every slot taken', async () => {
    const fs = new MemoryLogFs();
    const { troubles, logs } = files(fs);
    const total = 2 * MAX_OPEN_RUN_FILES;
    fs.writeFaults.push(...Array.from({ length: total }, () => 'hang' as const));
    for (let index = 0; index < total; index += 1) logs.run(id(index)).write('x\n');
    await settle();
    logs.run(id(total)).write('dropped\n');
    logs.run(id(total + 1)).write('dropped\n');

    expect(troubles).toEqual(['lines-dropped']);
    expect(fs.files.has(`/l/runs/${id(total)}.log`)).toBe(false);
  });

  it('opens nothing and writes nothing for lines that arrive after close', async () => {
    const { fs, logs } = files();
    await logs.close();
    const late = logs.run(id(0));
    late.write('late\n');
    await late.flush();
    await logs.closeRun(id(0));

    expect(fs.opens).toBe(0);
  });
});
