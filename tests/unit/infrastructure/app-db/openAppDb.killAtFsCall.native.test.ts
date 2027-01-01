// Corte de luz en cada llamada de la apertura de la App DB al sistema de archivos (001 T042, §26.1 paso 4): un proceso
// real se mata con SIGKILL justo antes de la llamada k (crear el temporal de la copia, bajarlo a disco, renombrarlo,
// bajar la carpeta…), para k = 1, 2, 3… hasta que la apertura termina sin llegar a k. Después de cada corte: la base
// está en la versión vieja o en la nueva con sus datos, toda `.bak-*` es una base v1 completa y la siguiente apertura
// migra.
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { runBounded } from '../../../support/bounded-spawn.ts';
import {
  foundationPlus,
  listDir,
  raw,
  rawVersion,
  removeTempDirs,
  tableMigration,
  tempDbPath,
} from './app-db-fixtures.ts';

const HOOKS = fileURLToPath(new URL('../../../support/sidecar-hooks.ts', import.meta.url));
const KILLER = fileURLToPath(new URL('../../../support/app-db-kill-at-fs-call.ts', import.meta.url));
const MAX_STEPS = 30;
const ROWS = 200;

afterEach(removeTempDirs);

/** Base v1 con filas en el `-wal` sin volcar (la conexión de siembra no cierra antes del corte). */
function seeded(): string {
  const path = tempDbPath();
  const setup = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!setup.ok) throw new Error('setup failed');
  const insert = setup.value.connection.prepare("INSERT INTO settings VALUES (?, 'v', '2027-01-01T00:00:00.000Z')");
  setup.value.connection.transaction(() => {
    for (let row = 0; row < ROWS; row += 1) insert.run(`k${String(row)}`);
  })();
  setup.value.connection.close();
  return path;
}

/** Cantidad de filas de `settings`, con una conexión cruda. */
function settingsRows(path: string): unknown {
  const db = raw(path, true);
  try {
    return db.prepare('SELECT count(*) FROM settings').pluck().get();
  } finally {
    db.close();
  }
}

describe('openAppDb killed before each file system call', () => {
  it('always leaves the old or the new version with its data and only complete backups', () => {
    const outcomes: string[] = [];
    let step = 1;
    for (; step <= MAX_STEPS; step += 1) {
      const path = seeded();
      const dir = path.slice(0, path.lastIndexOf('/'));
      const run = runBounded(process.execPath, ['--import', HOOKS, KILLER, path, String(step)]);
      outcomes.push(run.signal ?? `exit ${String(run.status)} ${run.stderr}`);

      expect([1, 2], `step ${String(step)}`).toContain(rawVersion(path));
      expect(settingsRows(path)).toBe(ROWS);
      for (const name of listDir(dir).filter((entry) => /\.bak-\d+$/u.test(entry))) {
        expect(rawVersion(`${dir}/${name}`), `${name} at step ${String(step)}`).toBe(1);
        expect(settingsRows(`${dir}/${name}`)).toBe(ROWS);
      }
      const again = openAppDb({ path, migrations: foundationPlus(tableMigration) });
      expect(again, `reopen after step ${String(step)}`).toMatchObject({ ok: true, value: { version: 2 } });
      if (again.ok) again.value.connection.close();
      removeTempDirs();
      if (run.signal !== 'SIGKILL') break;
    }
    // Control positivo: la primera llamada siempre llega, así que hubo cortes; y la última corrida terminó bien.
    expect(outcomes.length).toBeGreaterThan(1);
    expect(outcomes.slice(0, -1).every((outcome) => outcome === 'SIGKILL')).toBe(true);
    expect(outcomes.at(-1)).toBe('exit 0 ');
    expect(step).toBeLessThan(MAX_STEPS);
  });
});
