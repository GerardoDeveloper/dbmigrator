// Falla del sistema de archivos en cada llamada de la apertura de la App DB (001 T042, §26.1 paso 4, L-019): un doble
// de `node:fs` hace fallar la k-ésima llamada (disco lleno o E/S) y se recorre k = 1, 2, 3… hasta que la apertura ya
// no llega a esa llamada. En cada paso: openAppDb no lanza, el error es un código cerrado sin el mensaje, no queda
// ningún descriptor abierto, la base está en la versión vieja o en la nueva con sus datos, toda `.bak-*` abre y la
// siguiente apertura sin fallas migra.
import { readdirSync, readlinkSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import {
  failingMigration,
  foundationPlus,
  listDir,
  raw,
  rawVersion,
  removeTempDirs,
  tableMigration,
  tempDbPath,
} from './app-db-fixtures.ts';

const fault = vi.hoisted(() => ({ at: 0, calls: 0, code: 'ENOSPC' }));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const names = ['openSync', 'closeSync', 'fsyncSync', 'renameSync', 'rmSync', 'chmodSync', 'lstatSync', 'accessSync'];
  const patched: Record<string, unknown> = { ...actual };
  for (const name of names) {
    const original = actual[name as keyof typeof actual] as (...args: unknown[]) => unknown;
    patched[name] = (...args: unknown[]): unknown => {
      if (fault.at > 0) {
        fault.calls += 1;
        if (fault.calls === fault.at) {
          // En Linux `close` libera el descriptor aunque informe un error: el doble lo cierra y después falla.
          if (name === 'closeSync') original(...args);
          // El mensaje trae una ruta: no debe salir en el error que devuelve openAppDb.
          throw Object.assign(new Error(`${fault.code}: injected at /home/someone/secret`), { code: fault.code });
        }
      }
      return original(...args);
    };
  }
  return { ...patched, default: patched };
});

const ALLOWED = new Set(['open_failed', 'read_only', 'unsafe_path', 'backup_failed', 'migration_failed']);
const MAX_STEPS = 60;

afterEach(removeTempDirs);

/** Descriptores de este proceso que apuntan a la base o a sus compañeros (solo Linux, donde corre Docker). */
function openFds(path: string): number {
  if (process.platform !== 'linux') return 0;
  let count = 0;
  for (const fd of readdirSync('/proc/self/fd')) {
    try {
      if (readlinkSync(`/proc/self/fd/${fd}`).startsWith(path)) count += 1;
    } catch {
      // Descriptor ya cerrado.
    }
  }
  return count;
}

/** Base v1 con una fila y una `.bak-1` válida de un intento anterior que falló en la migración 2. */
function seeded(): string {
  const path = tempDbPath();
  const first = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!first.ok) throw new Error('setup failed');
  first.value.connection.prepare("INSERT INTO settings VALUES ('k', 'v', '2027-01-01T00:00:00.000Z')").run();
  first.value.connection.close();
  const failed = openAppDb({ path, migrations: [...FOUNDATION_MIGRATIONS, failingMigration(2)] });
  if (failed.ok) throw new Error('setup: the failing migration passed');
  return path;
}

/** Valor de la fila sembrada, leído con una conexión cruda. */
function seededValue(path: string): unknown {
  const db = raw(path, true);
  try {
    return db.prepare("SELECT value FROM settings WHERE key = 'k'").pluck().get();
  } finally {
    db.close();
  }
}

/**
 * Una apertura con la falla en la llamada `step`: devuelve si la apertura llegó a esa llamada, después de comprobar los
 * invariantes sobre la base, las copias y los descriptores.
 */
function openWithFaultAt(step: number, code: string): boolean {
  const path = seeded();
  const dir = path.slice(0, path.lastIndexOf('/'));
  const label = `step ${String(step)}`;
  Object.assign(fault, { at: step, calls: 0, code });
  let thrown: unknown;
  let result: ReturnType<typeof openAppDb> | undefined;
  try {
    result = openAppDb({ path, migrations: foundationPlus(tableMigration) });
  } catch (error) {
    thrown = error;
  }
  const reached = fault.calls >= step;
  fault.at = 0;
  if (result?.ok === true) result.value.connection.close();
  const errorCode = result?.ok === false ? result.error.code : 'ok';
  const errorText = result?.ok === false ? JSON.stringify(result.error) : '';

  const backups = listDir(dir)
    .filter((entry) => /\.bak-\d+$/u.test(entry))
    .map((name) => ({ name, version: rawVersion(`${dir}/${name}`), value: seededValue(`${dir}/${name}`) }));
  const again = openAppDb({ path, migrations: foundationPlus(tableMigration) });
  if (again.ok) again.value.connection.close();

  // Una sola comparación con el paso adentro: si falla, el diff dice en qué llamada y qué invariante.
  expect({
    label,
    thrown,
    allowedCode: [...ALLOWED, 'ok'].includes(errorCode),
    leaksMessage: /secret|injected/u.test(errorText),
    openFds: openFds(path),
    versionIsOldOrNew: [1, 2].includes(rawVersion(path) as number),
    value: seededValue(path),
    badBackups: backups.filter((backup) => backup.version !== 1 || backup.value !== 'v'),
    reopened: again.ok ? again.value.version : again.error.code,
  }).toEqual({
    label,
    thrown: undefined,
    allowedCode: true,
    leaksMessage: false,
    openFds: 0,
    versionIsOldOrNew: true,
    value: 'v',
    badBackups: [],
    reopened: 2,
  });
  removeTempDirs();
  return reached;
}

describe.each(['ENOSPC', 'EIO'])('openAppDb when the file system fails with %s at each call', (code) => {
  it('never throws, leaks nothing and leaves the old or the new version intact with a usable backup', () => {
    let step = 1;
    while (step <= MAX_STEPS && openWithFaultAt(step, code)) step += 1;
    // La apertura hace una cantidad finita de llamadas: el recorrido terminó antes del tope, y hubo fallas.
    expect(step).toBeGreaterThan(1);
    expect(step).toBeLessThan(MAX_STEPS);
  });
});
