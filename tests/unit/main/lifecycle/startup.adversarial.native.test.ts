// test-breaker de 001 T043 (arranque y cierre ordenados de core, §26.1, §26.3, §26.6): ataca el arranque con un paso
// que falla en cada posición, rutas con Unicode difícil, argumentos de carpeta peligrosos, stdout cerrado antes del
// StartupFailed, muchos pedidos antes de estar listo y cierres repetidos. En todos: a lo sumo una trama StartupFailed,
// código de salida de la lista, nada de rutas en stderr ni en la trama, y la App DB libre al salir. Las que fallan por
// un defecto real quedan en rojo.
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { afterEach, describe, expect, it } from 'vitest';

import Sqlite, { type Database } from 'better-sqlite3';

import { holdAppDb } from '@infrastructure/app-db/heldAppDb';
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { startCore } from '@main/composition-root';
import { APP_DB_FILE_NAME } from '@main/lifecycle/startup';
import { STARTUP_FAILURE_CODES, type CoreReply, type StartupFailure } from '@main/shell-protocol';

import { coreArgs, ENGINE_ENTRY, freshDataDir, SIDECAR_HOOKS } from '../../../support/sidecar-process.ts';
import { startInProcess, type ShellMessage } from './in-process-core.ts';

const GET_INFO: ShellMessage = { type: 'Request', payload: { channel: 'app:getInfo', request: {} } };
const SHUTDOWN: ShellMessage = { type: 'Shutdown', payload: {} };
const NO_NODE = '/nonexistent/node';
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

// Dice si nadie tiene tomada la App DB: solo un `SQLITE_BUSY` al leerla dice que otra conexión la tiene. Una App DB que
// no existe, no es un archivo o no es SQLite tampoco la tiene nadie.
function isFree(dir: string): boolean {
  let db: Database | undefined;
  try {
    db = new Sqlite(join(dir, APP_DB_FILE_NAME), { readonly: true, fileMustExist: true, timeout: 0 });
    db.pragma('schema_version');
    return true;
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY');
  } finally {
    db?.close();
  }
}

// Otro dueño con la App DB de `dir` tomada, como la deja el arranque de core; devuelve cómo soltarla.
function holdAsOtherOwner(dir: string): () => void {
  const opened = openAppDb({ path: join(dir, APP_DB_FILE_NAME), migrations: FOUNDATION_MIGRATIONS, busyTimeoutMs: 0 });
  if (!opened.ok) throw new Error(opened.error.code);
  const held = holdAppDb(opened.value.connection);
  if (!held.ok) throw new Error(held.error.code);
  return () => {
    opened.value.connection.close();
  };
}

function startupFailures(replies: readonly CoreReply[]): StartupFailure[] {
  return replies.flatMap((reply) => (reply.type === 'StartupFailed' ? [reply.payload] : []));
}

// Arranque que debería fallar: el engine es un Node que no existe, así un arranque que siguiera lo diría en stderr.
async function failing(dir: string, early: readonly ShellMessage[] = [GET_INFO, SHUTDOWN]) {
  return startInProcess(coreArgs(ENGINE_ENTRY, dir), { execPath: NO_NODE, early }).finish();
}

// Carpeta con nombre difícil: RTL, combinante, emoji, BOM y espacios.
function hardDir(): string {
  const dir = join(freshDataDir(), '\u202Edatos \u05D0\u0301 😀\uFEFF');
  mkdirSync(dir);
  return dir;
}

describe('core startup when a step fails at each position', () => {
  // Cada fila: cómo se rompe la carpeta y qué falla espera el shell. Categoría: errores de dependencias / rutas.
  const cases: readonly {
    name: string;
    breakIt: (dir: string) => void;
    failure: StartupFailure;
  }[] = [
    {
      name: 'App DB is a folder',
      breakIt: (dir) => {
        mkdirSync(join(dir, APP_DB_FILE_NAME));
      },
      failure: { code: 'app_db_unavailable' },
    },
    {
      name: 'App DB is a symbolic link',
      breakIt: (dir) => {
        const target = join(freshDataDir(), 'other.db');
        writeFileSync(target, '');
        symlinkSync(target, join(dir, APP_DB_FILE_NAME));
      },
      failure: { code: 'app_db_unavailable' },
    },
    {
      name: 'App DB is read-only',
      breakIt: (dir) => {
        writeFileSync(join(dir, APP_DB_FILE_NAME), '', { mode: 0o400 });
      },
      failure: { code: 'app_db_unavailable', condition: 'no_permission' },
    },
    {
      name: 'App DB is a truncated SQLite header',
      breakIt: (dir) => {
        writeFileSync(join(dir, APP_DB_FILE_NAME), 'SQLite format 3\u0000');
      },
      failure: { code: 'app_db_damaged' },
    },
  ];

  for (const { name, breakIt, failure } of cases) {
    it(`${name}: one StartupFailed ${failure.code}, exit 2, no path in stderr and the App DB free`, async () => {
      const dir = hardDir();
      breakIt(dir);

      const result = await failing(dir);

      expect(result.code).toBe(2);
      expect(startupFailures(result.replies)).toEqual([failure]);
      expect(result.replies).toHaveLength(1);
      expect(result.stderr).not.toContain(dir);
      expect(result.stderr).not.toContain('datos');
      expect(result.stderr).not.toContain('engine did not start');
      expect(isFree(dir)).toBe(true);
    });
  }
});

describe('core startup with dangerous data folder arguments', () => {
  // Categoría: seguridad / entradas inválidas. engine-entry exige ruta absoluta por la carpeta de trabajo; la carpeta de
  // datos tiene el mismo problema: una relativa crea la App DB donde esté parado el proceso.
  it('rejects a relative data folder as invalid_arguments and creates nothing', async () => {
    const args = coreArgs(ENGINE_ENTRY, freshDataDir()).map((arg) =>
      arg.startsWith('--user-data-dir=') ? '--user-data-dir=../dbm-relative-data' : arg,
    );
    cleanups.push(() => {
      rmSync(join(process.cwd(), '..', 'dbm-relative-data'), { recursive: true, force: true });
    });

    const result = await startInProcess(args, { execPath: NO_NODE, early: [SHUTDOWN] }).finish();

    expect(startupFailures(result.replies)).toEqual([{ code: 'invalid_arguments' }]);
    expect(result.code).toBe(2);
  });

  // Categoría: Unicode difícil (NUL). Una ruta con NUL no es una carpeta de datos: es un argumento mal formado.
  it('rejects a data folder with a NUL byte as invalid_arguments, without throwing', async () => {
    const args = coreArgs(ENGINE_ENTRY, freshDataDir()).map((arg) =>
      arg.startsWith('--user-data-dir=') ? `${arg}/a\u0000b` : arg,
    );

    const result = await startInProcess(args, { execPath: NO_NODE, early: [SHUTDOWN] }).finish();

    expect(result.code).toBe(2);
    expect(startupFailures(result.replies)).toEqual([{ code: 'invalid_arguments' }]);
  });
});

describe('core startup with a broken shell channel', () => {
  // Categoría: errores de dependencias. Si el shell ya cerró stdout, el StartupFailed no llega, pero core sale con 2
  // sin lanzar ni colgarse, y no toca la App DB del otro.
  it('exits with 2 when stdout is already destroyed before the StartupFailed', async () => {
    const dir = freshDataDir();
    const release = holdAsOtherOwner(dir);
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    stdout.destroy();
    const stderr = new PassThrough();
    stderr.resume();

    const code = await startCore(
      {
        argv: coreArgs(ENGINE_ENTRY, dir),
        env: {},
        execPath: NO_NODE,
        execArgv: ['--import', SIDECAR_HOOKS],
        pid: process.pid,
        stdin,
        stdout,
        stderr,
        host: { platform: 'linux', release: '6', arch: 'x64', tempDir: '/tmp' },
      },
      AbortSignal.timeout(20_000),
    );
    expect(isFree(dir)).toBe(false);
    release();

    expect(code).toBe(2);
    expect(isFree(dir)).toBe(true);
  });
});

describe('core with many shell messages before it is ready', () => {
  // Categoría: concurrencia / tamaños. 500 pedidos antes de estar listo: cada respuesta contesta un pedido propio una
  // sola vez, nunca llega un StartupFailed y el cierre termina con 0.
  it('answers each early request at most once and closes with 0', async () => {
    const REQUESTS = 500;
    const early = Array.from({ length: REQUESTS }, () => GET_INFO);
    const dir = freshDataDir();

    const result = await startInProcess(coreArgs(ENGINE_ENTRY, dir), { early: [...early, SHUTDOWN] }).finish();

    expect(result.code).toBe(0);
    expect(startupFailures(result.replies)).toEqual([]);
    const ids = result.replies.flatMap((reply) => (reply.type === 'Response' ? [reply.payload.requestId] : []));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThanOrEqual(REQUESTS);
    expect(isFree(dir)).toBe(true);
  });

  // Categoría: idempotencia. Shutdown dos veces y después el fin de stdin: un solo cierre, sin avisos de pasos.
  it('closes once with Shutdown twice followed by the end of stdin', async () => {
    const dir = freshDataDir();

    const result = await startInProcess(coreArgs(ENGINE_ENTRY, dir), {
      early: [SHUTDOWN, SHUTDOWN],
      endInputEarly: true,
    }).finish();

    expect(result.code).toBe(0);
    expect(result.replies).toEqual([]);
    expect(result.stderr).not.toContain('core shutdown step');
    expect(isFree(dir)).toBe(true);
  });

  // Categoría: recuperación. Un core que cerró en orden deja la carpeta lista para el siguiente, diez veces seguidas,
  // sin migrar de nuevo ni dejar copias nuevas.
  it('starts and closes ten times in a row on the same folder', async () => {
    const dir = freshDataDir();
    for (let round = 0; round < 10; round += 1) {
      const result = await startInProcess(coreArgs(ENGINE_ENTRY, dir), { early: [SHUTDOWN] }).finish();
      expect(result.code).toBe(0);
    }

    expect(isFree(dir)).toBe(true);
  });
});

describe('startup failure codes', () => {
  // Categoría: contrato. La lista cerrada no tiene duplicados y solo usa minúsculas y guion bajo.
  it('is a closed list of unique snake_case codes', () => {
    expect(new Set(STARTUP_FAILURE_CODES).size).toBe(STARTUP_FAILURE_CODES.length);
    for (const code of STARTUP_FAILURE_CODES) expect(code).toMatch(/^[a-z]+(?:_[a-z]+)*$/u);
  });
});
