// Pruebas adversariales de la apertura y migración de la App DB (001 T042, §26.1 paso 4, FR-017, FR-020, L-019):
// migraciones que rompen el contrato de `up` (asíncronas, COMMIT propio, errores con getters que lanzan), índices
// dañados que `quick_check` no ve, tiempos de espera raros y descriptores que quedan abiertos en cada camino de error.
import { chmodSync, readdirSync, readlinkSync, statSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import type { AppDbMigration } from '@infrastructure/app-db/AppDbMigration';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb, type AppDbOptions } from '@infrastructure/app-db/openAppDb';

import {
  digest,
  foundationPlus,
  listDir,
  raw,
  rawVersion,
  removeTempDirs,
  tableMigration,
  tableNames,
  tempDbPath,
} from './app-db-fixtures.ts';

// Permisos de un archivo que el grupo puede leer: la apertura los bajaría a 0o600 si llegara a escribir.
const GROUP_READABLE = 0o640;
const PERMISSION_BITS = 0o777;

const leaked: { close: () => void; open: boolean }[] = [];

afterEach(() => {
  for (const db of leaked.splice(0)) if (db.open) db.close();
  removeTempDirs();
});

/** Descriptores de este proceso que apuntan a la base o a sus `-wal`/`-shm` (solo Linux, donde corre Docker). */
function openFds(path: string): number {
  if (process.platform !== 'linux') return 0;
  let count = 0;
  for (const fd of readdirSync('/proc/self/fd')) {
    try {
      if (readlinkSync(`/proc/self/fd/${fd}`).startsWith(path)) count += 1;
    } catch {
      // El descriptor de `readdirSync` ya se cerró: no cuenta.
    }
  }
  return count;
}

/** Base en versión 1 con una fila de configuración, cerrada. */
function seededV1(): string {
  const path = tempDbPath();
  const setup = openAppDb({ path, migrations: FOUNDATION_MIGRATIONS });
  if (!setup.ok) throw new Error('setup failed');
  setup.value.connection.prepare("INSERT INTO settings VALUES ('k', 'v', '2027-01-01T00:00:00.000Z')").run();
  setup.value.connection.close();
  return path;
}

/** Llama a openAppDb sin dejar que un throw corte la prueba: la función promete `Result`. */
function attempt(options: AppDbOptions): { result?: ReturnType<typeof openAppDb>; thrown?: unknown } {
  try {
    const result = openAppDb(options);
    if (result.ok) leaked.push(result.value.connection);
    return { result };
  } catch (error) {
    return { thrown: error };
  }
}

describe('openAppDb against migrations that break the contract of up', () => {
  it('rejects a migration that returns a promise instead of reporting it as applied', async () => {
    const path = seededV1();
    const lateWork: AppDbMigration = {
      version: 2,
      name: 'async',
      // El resto de una función asíncrona correría después del COMMIT, fuera de la transacción: el tipo de `up` la
      // rechaza y la prueba comprueba que la ejecución también.
      // @ts-expect-error -- el caso es justamente una migración asíncrona, que el tipo de `up` no admite
      up: async (connection) => {
        await Promise.resolve();
        try {
          connection.exec('CREATE TABLE late (x)');
        } catch {
          // Si el mecanismo ya cerró la conexión, no hay nada que escribir.
        }
      },
    };
    const { result, thrown } = attempt({ path, migrations: [...FOUNDATION_MIGRATIONS, lateWork] });
    await new Promise((resolve) => setImmediate(resolve));

    expect(thrown).toBeUndefined();
    expect(result).toMatchObject({ ok: false, error: { code: 'migration_failed', version: 2 } });
    expect(tableNames(path)).not.toContain('late');
    expect(rawVersion(path)).toBe(1);
  });

  it('keeps the base at the previous version, without partial changes, when a migration commits and reopens', () => {
    const path = seededV1();
    const escaping: AppDbMigration = {
      version: 2,
      name: 'commit-and-reopen',
      up: (connection) => {
        // COMMIT + BEGIN deja `inTransaction` en true: el control de «cerró la transacción» no lo ve.
        connection.exec('CREATE TABLE escaped (x); COMMIT; BEGIN');
        throw new Error('boom after the escape');
      },
    };
    const { result, thrown } = attempt({ path, migrations: [...FOUNDATION_MIGRATIONS, escaping] });

    expect(thrown).toBeUndefined();
    expect(result).toMatchObject({ ok: false, error: { code: 'migration_failed', version: 2 } });
    expect(rawVersion(path)).toBe(1);
    expect(tableNames(path)).not.toContain('escaped');
  });

  it.each([
    [
      'a getter on code that throws',
      () => ({
        get code(): string {
          throw new Error('getter with /home/someone/secret');
        },
      }),
    ],
    [
      'a proxy whose has trap throws',
      () =>
        new Proxy(
          {},
          {
            has: () => {
              throw new Error('trap');
            },
          },
        ),
    ],
  ])('returns migration_failed, releases the lock and the file when up throws %s', (_case, makeError) => {
    const path = seededV1();
    const hostile: AppDbMigration = {
      version: 2,
      name: 'hostile-error',
      up: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- el caso es justamente un valor lanzado raro
        throw makeError();
      },
    };
    const { result, thrown } = attempt({ path, migrations: [...FOUNDATION_MIGRATIONS, hostile] });

    expect(thrown).toBeUndefined();
    expect(result).toEqual({ ok: false, error: { code: 'migration_failed', version: 2 } });
    expect(openFds(path)).toBe(0);
    // Otra conexión puede escribir: no quedó un BEGIN IMMEDIATE colgado.
    const other = raw(path);
    leaked.push(other);
    other.pragma('busy_timeout = 0');
    expect(() =>
      other.prepare("INSERT INTO settings VALUES ('k2', 'v', '2027-01-01T00:00:00.000Z')").run(),
    ).not.toThrow();
  });
});

describe('openAppDb against damage that quick_check does not see', () => {
  it('does not back up nor migrate a base whose index disagrees with its table', () => {
    const path = seededV1();
    const db = raw(path);
    db.exec('CREATE TABLE t (a, b); INSERT INTO t VALUES (1, 30), (2, 20), (3, 10); CREATE INDEX i ON t (b)');
    // El índice pasa a decir que indexa `a` con las entradas de `b`: misma cantidad, contenido equivocado.
    db.unsafeMode(true);
    db.pragma('writable_schema = ON');
    db.exec("UPDATE sqlite_schema SET sql = 'CREATE INDEX i ON t (a)' WHERE name = 'i'");
    db.close();
    const check = raw(path, true);
    expect(check.pragma('integrity_check(1)', { simple: true })).not.toBe('ok');
    check.close();

    const { result, thrown } = attempt({ path, migrations: foundationPlus(tableMigration) });

    expect(thrown).toBeUndefined();
    expect(result).toEqual({ ok: false, error: { code: 'corrupt' } });
    expect(rawVersion(path)).toBe(1);
    expect(listDir(path.slice(0, path.lastIndexOf('/'))).some((name) => name.includes('.bak-'))).toBe(false);
  });
});

describe('openAppDb against a damaged base with pending migrations', () => {
  it('rejects it before writing anything: no permission change, no journal mode change, same bytes', () => {
    const path = seededV1();
    const db = raw(path);
    db.pragma('journal_mode = DELETE');
    db.exec('CREATE TABLE t (a, b); INSERT INTO t VALUES (1, 30), (2, 20), (3, 10); CREATE INDEX i ON t (b)');
    db.unsafeMode(true);
    db.pragma('writable_schema = ON');
    db.exec("UPDATE sqlite_schema SET sql = 'CREATE INDEX i ON t (a)' WHERE name = 'i'");
    db.close();
    chmodSync(path, GROUP_READABLE);
    const before = digest(path);

    const { result, thrown } = attempt({ path, migrations: foundationPlus(tableMigration) });
    const check = raw(path, true);
    const journalMode: unknown = check.pragma('journal_mode', { simple: true });
    check.close();

    expect(thrown).toBeUndefined();
    expect(result).toEqual({ ok: false, error: { code: 'corrupt' } });
    // Esperado: la integridad se comprueba en la conexión de solo lectura, antes de los PRAGMA y los permisos.
    expect(statSync(path).mode & PERMISSION_BITS).toBe(GROUP_READABLE);
    expect(journalMode).toBe('delete');
    expect(digest(path)).toBe(before);
  });
});

describe('openAppDb with unusual options', () => {
  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 40, 0.5])(
    'never throws and leaves no descriptor open with busyTimeoutMs %s',
    (busyTimeoutMs) => {
      const path = seededV1();
      const { result, thrown } = attempt({ path, migrations: foundationPlus(tableMigration), busyTimeoutMs });

      expect(thrown).toBeUndefined();
      if (result?.ok === true) result.value.connection.close();
      expect(openFds(path)).toBe(0);
      expect([1, 2]).toContain(rawVersion(path));
    },
  );

  it('leaves no descriptor open on any error path it reports', () => {
    const newer = seededV1();
    const paths: [string, AppDbMigration[]][] = [
      [newer, []],
      [
        seededV1(),
        [
          ...FOUNDATION_MIGRATIONS,
          {
            version: 2,
            name: 'x',
            up: () => {
              throw new Error('x');
            },
          },
        ],
      ],
    ];
    for (const [path, migrations] of paths) {
      const { result, thrown } = attempt({ path, migrations });
      expect(thrown).toBeUndefined();
      expect(result?.ok).toBe(false);
      expect(openFds(path)).toBe(0);
    }
  });
});
