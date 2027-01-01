// Fallas de arranque para el shell (001 T043, §26.1, §26.3): cada error de la App DB, de la carpeta de datos y de tomar
// la App DB cae en un paso de la lista cerrada; disco lleno y sin permiso van como condición y nunca reemplazan al paso
// (con una migración fallida el shell tiene que poder decir que la base quedó sana y que hay copia); nunca sale un texto
// recibido.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { AppDbOpenError } from '@infrastructure/app-db/AppDbOpenError';
import { appDbFailure, holdFailure, lockFailure } from '@main/lifecycle/startup-failure';
import { STARTUP_FAILURE_CODES, STARTUP_FAILURE_CONDITIONS } from '@main/shell-protocol';

const CLOSED: ReadonlySet<string> = new Set(STARTUP_FAILURE_CODES);
const CONDITIONS: ReadonlySet<string> = new Set(STARTUP_FAILURE_CONDITIONS);

describe('appDbFailure', () => {
  it.each([
    [{ code: 'newer_schema', found: 9, supported: 1 }, { code: 'app_db_newer' }],
    [{ code: 'migration_failed', version: 2 }, { code: 'app_db_migration_failed' }],
    [{ code: 'corrupt' }, { code: 'app_db_damaged' }],
    [{ code: 'not_a_database' }, { code: 'app_db_damaged' }],
    [{ code: 'unrecognized_database' }, { code: 'app_db_damaged' }],
    [{ code: 'read_only' }, { code: 'app_db_unavailable', condition: 'no_permission' }],
    [{ code: 'unsafe_path' }, { code: 'app_db_unavailable' }],
    [{ code: 'concurrent_change' }, { code: 'app_db_unavailable' }],
    [{ code: 'open_failed' }, { code: 'app_db_unavailable' }],
    [{ code: 'backup_failed' }, { code: 'app_db_unavailable' }],
    [{ code: 'invalid_migrations', index: 0 }, { code: 'internal' }],
  ] as const)('maps %j to %j', (error, expected) => {
    expect(appDbFailure(error)).toEqual(expected);
  });

  it.each([
    [
      { code: 'migration_failed', version: 1, storageCode: 'SQLITE_FULL' },
      { code: 'app_db_migration_failed', condition: 'no_space' },
    ],
    [
      { code: 'backup_failed', storageCode: 'ENOSPC' },
      { code: 'app_db_unavailable', condition: 'no_space' },
    ],
    [
      { code: 'open_failed', storageCode: 'EDQUOT' },
      { code: 'app_db_unavailable', condition: 'no_space' },
    ],
    [
      { code: 'open_failed', storageCode: 'EACCES' },
      { code: 'app_db_unavailable', condition: 'no_permission' },
    ],
    [
      { code: 'backup_failed', storageCode: 'EROFS' },
      { code: 'app_db_unavailable', condition: 'no_permission' },
    ],
    [
      { code: 'migration_failed', version: 1, storageCode: 'SQLITE_READONLY' },
      { code: 'app_db_migration_failed', condition: 'no_permission' },
    ],
    [{ code: 'open_failed', storageCode: 'SQLITE_CANTOPEN' }, { code: 'app_db_unavailable' }],
    [{ code: 'migration_failed', version: 1, storageCode: 'SQLITE_CONSTRAINT' }, { code: 'app_db_migration_failed' }],
    // Otra conexión tiene la App DB: otro core vivo. Es el paso, no una condición.
    [{ code: 'open_failed', storageCode: 'SQLITE_BUSY' }, { code: 'already_running' }],
    [{ code: 'migration_failed', version: 1, storageCode: 'SQLITE_BUSY_SNAPSHOT' }, { code: 'already_running' }],
    [{ code: 'open_failed', storageCode: 'SQLITE_LOCKED' }, { code: 'already_running' }],
  ] as const)('adds what the storage code of %j says: %j', (error, expected) => {
    expect(appDbFailure(error)).toEqual(expected);
  });
});

describe('lockFailure', () => {
  it.each([
    [{ code: 'held' }, { code: 'already_running' }],
    [{ code: 'unsafe_path' }, { code: 'data_dir_unavailable' }],
    [{ code: 'corrupt' }, { code: 'data_dir_unavailable' }],
    [{ code: 'read_only' }, { code: 'data_dir_unavailable', condition: 'no_permission' }],
    [
      { code: 'open_failed', storageCode: 'EACCES' },
      { code: 'data_dir_unavailable', condition: 'no_permission' },
    ],
    [
      { code: 'open_failed', storageCode: 'ENOSPC' },
      { code: 'data_dir_unavailable', condition: 'no_space' },
    ],
    [{ code: 'open_failed', storageCode: 'ENOTDIR' }, { code: 'data_dir_unavailable' }],
    [{ code: 'open_failed', storageCode: 'SQLITE_BUSY' }, { code: 'data_dir_unavailable' }],
  ] as const)('maps %j to %j', (error, expected) => {
    expect(lockFailure(error)).toEqual(expected);
  });
});

describe('holdFailure', () => {
  it.each([
    [{ code: 'held' }, { code: 'already_running' }],
    [{ code: 'open_failed', storageCode: 'SQLITE_IOERR_LOCK' }, { code: 'app_db_unavailable' }],
    [
      { code: 'open_failed', storageCode: 'SQLITE_FULL' },
      { code: 'app_db_unavailable', condition: 'no_space' },
    ],
    [{ code: 'corrupt' }, { code: 'app_db_damaged' }],
  ] as const)('maps %j to %j', (error, expected) => {
    expect(holdFailure(error)).toEqual(expected);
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
        for (const failure of [appDbFailure(error), lockFailure(error), holdFailure(error)]) {
          expect(CLOSED.has(failure.code)).toBe(true);
          expect(failure.condition === undefined || CONDITIONS.has(failure.condition)).toBe(true);
          expect(Object.keys(failure).every((key) => key === 'code' || key === 'condition')).toBe(true);
        }
      }),
    );
  });
});
