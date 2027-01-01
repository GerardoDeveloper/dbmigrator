// Pruebas adversariales de los archivos de un proceso (001 T046, §13; test-breaker): escritura después de `close`, más
// de `MAX_OPEN_RUN_FILES` Runs intercalados con un disco que no responde (memoria acotada, prueba de escala N y 10·N
// con dobles instrumentados, sin reloj) y orden de las líneas de un Run que se vuelve a abrir mientras su archivo
// anterior todavía escribe. Sistema de archivos en memoria con escrituras que la prueba suelta a mano.
import { describe, expect, it } from 'vitest';

import { LogFiles, MAX_OPEN_RUN_FILES } from '@infrastructure/logging/LogFiles';
import type { LogFileHandle, LogFileSystem } from '@infrastructure/logging/LogFileSystem';

import { FakeClock } from '../../../support/clock.ts';

import { MemoryLogFs } from './memory-log-fs.ts';

interface HeldWrite {
  readonly path: string;
  readonly bytes: number;
  readonly release: () => void;
}

/** Disco cuyas escrituras quedan esperando hasta que la prueba las suelta; nunca se sueltan solas. */
class GatedLogFs implements LogFileSystem {
  readonly held: HeldWrite[] = [];
  readonly text = new Map<string, string>();
  opens = 0;

  mkdir(): Promise<void> {
    return Promise.resolve();
  }

  open(path: string): Promise<LogFileHandle> {
    this.opens += 1;
    return Promise.resolve({
      write: (data) =>
        new Promise((resolve) => {
          this.held.push({
            path,
            bytes: data.length,
            release: () => {
              this.text.set(path, (this.text.get(path) ?? '') + Buffer.from(data).toString('utf8'));
              resolve({ bytesWritten: data.length });
            },
          });
        }),
      stat: () => Promise.resolve({ size: Buffer.byteLength(this.text.get(path) ?? ''), mode: 0o100600 }),
      chmod: () => Promise.resolve(),
      close: () => Promise.resolve(),
    });
  }
}

const DAY_MS = 86_400_000;
const runId = (index: number): string => `0190a000-0000-7000-8000-${String(index).padStart(12, '0')}`;

function files(fs: LogFileSystem): LogFiles {
  return new LogFiles({
    fs,
    clock: new FakeClock(DAY_MS),
    dir: '/logs',
    name: 'core',
    limits: { maxFileBytes: 10_000_000, maxPendingBytes: 1_000_000 },
    onTrouble: () => undefined,
  });
}

/** Deja correr las promesas ya resueltas (aperturas y `stat` del doble), sin reloj. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
}

describe('LogFiles adversarial: after close', () => {
  it('opens no Run file for a line that arrives after close', async () => {
    const fs = new MemoryLogFs();
    const logs = files(fs);
    await logs.close();
    logs.run(runId(1)).write('late\n');
    logs.main.write('late\n');
    await settle();

    expect(fs.opens).toBe(0);
    expect(fs.files.size).toBe(0);
  });
});

describe('LogFiles adversarial: more Runs than the cache while the disk hangs', () => {
  // Bytes retenidos en escrituras sin terminar tras `rounds` vueltas por `runs` Runs intercalados.
  async function heldAfter(rounds: number, runs: number): Promise<number> {
    const fs = new GatedLogFs();
    const logs = files(fs);
    for (let round = 0; round < rounds; round += 1) {
      for (let index = 0; index < runs; index += 1) logs.run(runId(index)).write(`${'x'.repeat(99)}\n`);
      await settle();
    }
    return fs.held.reduce((sum, write) => sum + write.bytes, 0);
  }

  it('keeps the memory held by stuck writes independent of how many times Runs churn (N and 10·N)', async () => {
    const runs = MAX_OPEN_RUN_FILES * 2;
    const small = await heldAfter(3, runs);
    const large = await heldAfter(30, runs);

    // Con el disco colgado, cada vuelta desaloja y reabre cada Run: lo retenido no puede crecer con las vueltas, porque
    // el contrato promete memoria O(MAX_OPEN_RUN_FILES · maxPendingBytes).
    expect(large).toBeLessThanOrEqual(small);
  });
});

describe('LogFiles adversarial: order of a reopened Run', () => {
  it('does not start writing the new file of an evicted Run while its old file still writes an earlier line', async () => {
    const fs = new GatedLogFs();
    const logs = files(fs);
    const target = runId(0);
    logs.run(target).write('first\n');
    await settle();
    // Desaloja el Run con otros MAX_OPEN_RUN_FILES; su escritura sigue colgada.
    for (let index = 1; index <= MAX_OPEN_RUN_FILES; index += 1) logs.run(runId(index)).write('other\n');
    logs.run(target).write('second\n');
    await settle();

    const writesOfTarget = fs.held.filter((write) => write.path.includes(target));
    // Dos escritas en vuelo sobre el mismo archivo desde dos descriptores: el SO puede completarlas en cualquier orden.
    expect(writesOfTarget).toHaveLength(1);

    for (const write of fs.held.splice(0)) write.release();
    await settle();
    for (const write of fs.held.splice(0)) write.release();
    await settle();
    expect(fs.text.get(`/logs/runs/${target}.log`)).toBe('first\nsecond\n');
  });
});

describe('LogFiles adversarial: a Run released twice while its first release hangs', () => {
  it('keeps one object for the Run when its first release ends after the second one started', async () => {
    const fs = new GatedLogFs();
    const logs = files(fs);
    const target = runId(0);
    const first = logs.run(target);
    first.write('first\n');
    await settle();
    // Corre antes de que termine la primera liberación: el Run vuelve, escribe y se suelta otra vez.
    const secondRelease = first.flush().then(() => {
      logs.run(target).write('second\n');
      void logs.closeRun(target);
    });
    // Primera liberación: otros MAX_OPEN_RUN_FILES Runs desalojan al Run; su escritura sigue colgada.
    for (let index = 1; index <= MAX_OPEN_RUN_FILES; index += 1) logs.run(runId(index));
    for (const write of fs.held.splice(0)) write.release();
    await secondRelease;
    await settle();

    // La primera liberación ya terminó; la segunda sigue colgada en `second` y el Run tiene que volver como el mismo
    // objeto, no como uno nuevo que abriría el archivo otra vez con una escritura todavía en vuelo.
    const again = logs.run(target);
    again.write('third\n');
    await settle();
    expect(again).toBe(first);
    expect(fs.held.filter((write) => write.path.includes(target))).toHaveLength(1);
    const opensBefore = fs.opens;
    for (let turn = 0; turn < 3; turn += 1) {
      for (const write of fs.held.splice(0)) write.release();
      await settle();
    }
    expect(fs.opens).toBe(opensBefore);
    expect(fs.text.get(`/logs/runs/${target}.log`)).toBe('first\nsecond\nthird\n');
  });
});

describe('LogFiles adversarial: overflow warning', () => {
  it('does not warn again when a Run that came back finishes its old release without freeing a slot', async () => {
    const fs = new GatedLogFs();
    const troubles: string[] = [];
    const logs = new LogFiles({
      fs,
      clock: new FakeClock(DAY_MS),
      dir: '/logs',
      name: 'core',
      limits: { maxFileBytes: 10_000_000, maxPendingBytes: 1_000_000 },
      onTrouble: (trouble) => troubles.push(trouble),
    });
    const tracked = 2 * MAX_OPEN_RUN_FILES;
    for (let index = 0; index < tracked; index += 1) logs.run(runId(index)).write('x\n');
    await settle();
    logs.run(runId(tracked)).write('dropped\n');
    // El Run 0 vuelve desde los que se sueltan y desaloja a otro: la memoria sigue llena.
    logs.run(runId(0));
    const target = fs.held.findIndex((write) => write.path.includes(runId(0)));
    fs.held.splice(target, 1)[0]?.release();
    await settle();
    logs.run(runId(tracked + 1)).write('dropped\n');

    expect(troubles).toEqual(['lines-dropped']);
    expect(fs.held.some((write) => write.path.includes(runId(tracked + 1)))).toBe(false);
  });
});

describe('LogFiles adversarial: Run identifiers', () => {
  it('opens no file for a runId that is not a UUID v7, such as a path', async () => {
    const fs = new MemoryLogFs();
    const logs = files(fs);
    for (const bad of ['../../etc/x', 'r0', '', '0190a000-0000-4000-8000-000000000000']) logs.run(bad).write('x\n');
    await logs.close();

    expect(fs.opens).toBe(0);
    expect(fs.files.size).toBe(0);
  });
});
