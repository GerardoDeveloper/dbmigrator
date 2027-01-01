// Corte de luz a mitad de una migración de la App DB (001 T042, §26.1 paso 4): un proceso real se mata con SIGKILL
// adentro de la transacción. Al volver a abrir, la base está en la versión anterior y sin rastros de la migración, la
// copia `.bak-1` está completa y la migración se puede aplicar de nuevo.
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

import { runBounded } from '../../../support/bounded-spawn.ts';
import {
  foundationPlus,
  rawVersion,
  removeTempDirs,
  tableMigration,
  tableNames,
  tempDbPath,
} from './app-db-fixtures.ts';

const HOOKS = fileURLToPath(new URL('../../../support/sidecar-hooks.ts', import.meta.url));
const CRASHER = fileURLToPath(new URL('../../../support/app-db-crash.ts', import.meta.url));

afterEach(removeTempDirs);

describe('openAppDb after a power cut in the middle of a migration', () => {
  it('finds the previous version intact, a complete backup and can migrate again', () => {
    const path = tempDbPath();
    const setup = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
    if (setup.ok) setup.value.connection.close();

    const crash = runBounded(process.execPath, ['--import', HOOKS, CRASHER, path]);

    expect(crash.signal).toBe('SIGKILL');
    expect(rawVersion(path)).toBe(1);
    expect(tableNames(path)).not.toContain('doomed');
    expect(rawVersion(`${path}.bak-1`)).toBe(1);
    const reopened = openAppDb({ path, migrations: foundationPlus(tableMigration) });
    expect(reopened).toMatchObject({ ok: true, value: { version: 2, backup: `${path}.bak-1` } });
    if (reopened.ok) reopened.value.connection.close();
  });
});
