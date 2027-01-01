// Códigos de falla de arranque para el shell (001 T043, §26.1, §26.3): cada error de la App DB y del bloqueo de la
// carpeta cae en la lista cerrada; disco lleno y sin permiso mandan sobre el paso; nunca sale un texto recibido.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { AppDbOpenError } from '@infrastructure/app-db/AppDbOpenError';
import { appDbFailure, lockFailure } from '@main/lifecycle/startup-failure';
import { STARTUP_FAILURE_CODES } from '@main/shell-protocol';

const CLOSED: ReadonlySet<string> = new Set(STARTUP_FAILURE_CODES);

describe('appDbFailure', () => {
  it.each([
    [{ code: 'newer_schema', found: 9, supported: 1 }, 'app_db_newer'],
    [{ code: 'migration_failed', version: 2 }, 'app_db_migration_failed'],
    [{ code: 'corrupt' }, 'app_db_damaged'],
    [{ code: 'not_a_database' }, 'app_db_damaged'],
    [{ code: 'unrecognized_database' }, 'app_db_damaged'],
    [{ code: 'read_only' }, 'no_permission'],
    [{ code: 'unsafe_path' }, 'app_db_unavailable'],
    [{ code: 'concurrent_change' }, 'app_db_unavailable'],
    [{ code: 'open_failed' }, 'app_db_unavailable'],
    [{ code: 'backup_failed' }, 'app_db_unavailable'],
    [{ code: 'invalid_migrations', index: 0 }, 'internal'],
  ] as const)('maps %j to %s', (error, expected) => {
    expect(appDbFailure(error)).toBe(expected);
  });

  it.each([
    [{ code: 'migration_failed', version: 1, storageCode: 'SQLITE_FULL' }, 'no_space'],
    [{ code: 'backup_failed', storageCode: 'ENOSPC' }, 'no_space'],
    [{ code: 'open_failed', storageCode: 'EDQUOT' }, 'no_space'],
    [{ code: 'open_failed', storageCode: 'EACCES' }, 'no_permission'],
    [{ code: 'backup_failed', storageCode: 'EROFS' }, 'no_permission'],
    [{ code: 'migration_failed', version: 1, storageCode: 'SQLITE_READONLY' }, 'no_permission'],
    [{ code: 'open_failed', storageCode: 'SQLITE_CANTOPEN' }, 'app_db_unavailable'],
    [{ code: 'migration_failed', version: 1, storageCode: 'SQLITE_CONSTRAINT' }, 'app_db_migration_failed'],
    // Otra conexión tiene la App DB: otro core vivo aunque el archivo de bloqueo se haya borrado.
    [{ code: 'open_failed', storageCode: 'SQLITE_BUSY' }, 'already_running'],
    [{ code: 'migration_failed', version: 1, storageCode: 'SQLITE_BUSY_SNAPSHOT' }, 'already_running'],
    [{ code: 'open_failed', storageCode: 'SQLITE_LOCKED' }, 'already_running'],
  ] as const)('lets the storage code of %j say %s', (error, expected) => {
    expect(appDbFailure(error)).toBe(expected);
  });
});

describe('lockFailure', () => {
  it.each([
    [{ code: 'held' }, 'already_running'],
    [{ code: 'read_only' }, 'no_permission'],
    [{ code: 'open_failed', storageCode: 'EACCES' }, 'no_permission'],
    [{ code: 'open_failed', storageCode: 'ENOSPC' }, 'no_space'],
    [{ code: 'open_failed', storageCode: 'ENOTDIR' }, 'data_dir_unavailable'],
    [{ code: 'unsafe_path' }, 'data_dir_unavailable'],
    [{ code: 'corrupt' }, 'data_dir_unavailable'],
  ] as const)('maps %j to %s', (error, expected) => {
    expect(lockFailure(error)).toBe(expected);
  });
});

describe('startup failure codes', () => {
  const simpleCode = fc.constantFrom(
    'unsafe_path',
    'read_only',
    'not_a_database',
    'corrupt',
    'unrecognized_database',
    'concurrent_change',
  );
  const storageCode = fc.option(fc.string(), { nil: undefined });
  const anyError: fc.Arbitrary<AppDbOpenError> = fc.oneof(
    simpleCode.map((code) => ({ code })),
    fc
      .tuple(fc.constantFrom('open_failed', 'backup_failed'), storageCode)
      .map(([code, storage]) => (storage === undefined ? { code } : { code, storageCode: storage })),
    fc
      .tuple(fc.nat(), storageCode)
      .map(([version, storage]) =>
        storage === undefined
          ? { code: 'migration_failed' as const, version }
          : { code: 'migration_failed' as const, version, storageCode: storage },
      ),
  );

  it('never leaves the closed list, whatever the storage code says', async () => {
    await fc.assert(
      fc.property(anyError, (error) => {
        expect(CLOSED.has(appDbFailure(error))).toBe(true);
        expect(CLOSED.has(lockFailure(error))).toBe(true);
      }),
    );
  });
});
