// Dos aperturas de la misma App DB a la vez (001 T042, §26.1 paso 4, historia 6 escenario 2): si la otra apertura
// migra la base entera mientras esta copia, no queda nada que proteger, así que esta no publica otra `.bak` ni falla
// con `concurrent_change` sobre una base sana. La otra apertura corre dentro de la copia, a través de un doble de
// `takeSnapshot` que llama a la real.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { foundationPlus, listDir, rawVersion, removeTempDirs, tableMigration, tempDbPath } from './app-db-fixtures.ts';

const during = vi.hoisted(() => ({ hook: undefined as (() => void) | undefined }));

vi.mock('@infrastructure/app-db/appDbBackup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@infrastructure/app-db/appDbBackup')>();
  return {
    ...actual,
    takeSnapshot: (...args: Parameters<typeof actual.takeSnapshot>) => {
      const hook = during.hook;
      during.hook = undefined;
      hook?.();
      return actual.takeSnapshot(...args);
    },
  };
});

afterEach(() => {
  during.hook = undefined;
  removeTempDirs();
});

/** Base en versión 1, cerrada. */
function seededV1(): string {
  const path = tempDbPath();
  const setup = openAppDb({ path, migrations: foundationPlus() });
  if (!setup.ok) throw new Error('setup failed');
  setup.value.connection.close();
  return path;
}

/** Copias `.bak-*` publicadas junto a la base (sin los temporales). */
function backups(path: string): string[] {
  const dir = path.slice(0, path.lastIndexOf('/'));
  return listDir(dir).filter((name) => /\.bak-\d+$/u.test(name));
}

describe('openAppDb while another open migrates the same base', () => {
  it('returns ok with backup null when the other open already applied every pending migration', () => {
    const path = seededV1();
    const migrations = foundationPlus(tableMigration);
    let other: ReturnType<typeof openAppDb> | undefined;
    during.hook = () => {
      other = openAppDb({ path, migrations });
      if (other.ok) other.value.connection.close();
    };

    const result = openAppDb({ path, migrations });
    if (result.ok) result.value.connection.close();

    expect(other).toMatchObject({ ok: true, value: { version: 2 } });
    expect(result).toMatchObject({ ok: true, value: { version: 2, backup: null } });
    expect(rawVersion(path)).toBe(2);
    // Solo la copia de la otra apertura, que sí tenía algo pendiente al copiar.
    expect(backups(path)).toEqual([`${path.slice(path.lastIndexOf('/') + 1)}.bak-1`]);
  });

  it('copies again at the new version when the other open applied only part of what is pending', () => {
    const path = seededV1();
    let other: ReturnType<typeof openAppDb> | undefined;
    during.hook = () => {
      other = openAppDb({ path, migrations: foundationPlus(tableMigration) });
      if (other.ok) other.value.connection.close();
    };

    const result = openAppDb({ path, migrations: foundationPlus(tableMigration, tableMigration) });
    if (result.ok) result.value.connection.close();

    expect(other).toMatchObject({ ok: true, value: { version: 2 } });
    expect(result).toMatchObject({ ok: true, value: { version: 3, backup: `${path}.bak-2` } });
    expect(rawVersion(path)).toBe(3);
  });
});
