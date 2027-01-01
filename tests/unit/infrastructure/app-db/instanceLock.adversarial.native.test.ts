// test-breaker de 001 T043 (bloqueo de la carpeta de datos y barrido de temporales): ataca la defensa de instancia
// única de core con el archivo de bloqueo borrado, reemplazado, de solo lectura, con contenido ajeno o carpeta, con la
// carpeta alcanzada por otra ruta, y la carrera entre dos core que crean el archivo a la vez. El barrido se ataca con
// nombres parecidos, Unicode difícil, enlaces duros y simbólicos, y miles de entradas. Las que fallan por un defecto
// real quedan en rojo.
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { sweepOrphanSnapshots } from '@infrastructure/app-db/appDbBackup';
import { INSTANCE_LOCK_FILE, InstanceLock } from '@infrastructure/app-db/instanceLock';

import { removeTempDirs, tempDir } from './temp-dirs.ts';

// Interceptor de `lstatSync` para meter, de forma determinista, un paso de otro proceso entre la consulta y la creación
// del archivo de bloqueo. Sin interceptor, pasa al original.
const lstatHook: { before?: (path: fs.PathLike) => void } = {};

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  const lstatSync = ((path: fs.PathLike, options?: fs.StatSyncOptions) => {
    const result = original.lstatSync(path, options);
    lstatHook.before?.(path);
    return result;
  }) as typeof original.lstatSync;
  return { ...original, default: { ...original, lstatSync }, lstatSync };
});

const held: InstanceLock[] = [];

function acquire(dir: string): ReturnType<typeof InstanceLock.acquire> {
  const result = InstanceLock.acquire(dir);
  if (result.ok) held.push(result.value);
  return result;
}

afterEach(() => {
  delete lstatHook.before;
  for (const lock of held.splice(0)) lock.release();
  removeTempDirs();
});

describe('InstanceLock against a tampered lock file', () => {
  // Categoría: concurrencia / seguridad. El bloqueo es el inodo, no el nombre: borrar el archivo con el dueño vivo no
  // puede dejar entrar a un segundo core sobre la misma App DB.
  it('keeps a second owner out after the lock file is deleted while the first owner is alive', () => {
    const dir = tempDir();
    expect(acquire(dir).ok).toBe(true);

    fs.rmSync(join(dir, INSTANCE_LOCK_FILE));
    const second = acquire(dir);

    expect(second.ok ? 'acquired' : second.error.code).toBe('held');
  });

  // Categoría: concurrencia / seguridad. Lo mismo si otro archivo reemplaza al de bloqueo con un `rename` atómico.
  it('keeps a second owner out after the lock file is replaced by rename while the first owner is alive', () => {
    const dir = tempDir();
    expect(acquire(dir).ok).toBe(true);

    const impostor = join(dir, 'impostor');
    fs.writeFileSync(impostor, '');
    fs.renameSync(impostor, join(dir, INSTANCE_LOCK_FILE));
    const second = acquire(dir);

    expect(second.ok ? 'acquired' : second.error.code).toBe('held');
  });

  // Categoría: concurrencia. Dos core que arrancan a la vez sobre una carpeta nueva: entre el `lstat` que no encuentra
  // el archivo y su creación con O_EXCL, el otro core lo crea. El perdedor tiene que tomar el bloqueo o decir `held`,
  // nunca `open_failed` (que el shell muestra como «carpeta de datos no disponible»).
  it('takes the lock or reports held when another core creates the lock file between the check and the create', () => {
    const dir = tempDir();
    const lockPath = join(dir, INSTANCE_LOCK_FILE);
    lstatHook.before = (path) => {
      if (String(path) !== lockPath || fs.existsSync(lockPath)) return;
      // El otro core crea el archivo justo ahora (todavía sin bloquearlo).
      fs.writeFileSync(lockPath, '', { mode: 0o600 });
    };

    const result = acquire(dir);

    expect(result.ok ? 'acquired' : result.error.code).toBe('acquired');
  });

  // Categoría: concurrencia, misma carrera pero el otro core ya tomó el bloqueo: el perdedor dice `held`.
  it('reports held when another owner creates and takes the lock between the check and the create', () => {
    const dir = tempDir();
    const lockPath = join(dir, INSTANCE_LOCK_FILE);
    let rival: ReturnType<typeof InstanceLock.acquire> | undefined;
    lstatHook.before = (path) => {
      if (String(path) !== lockPath || rival !== undefined) return;
      delete lstatHook.before;
      rival = acquire(dir);
    };

    const result = acquire(dir);

    expect(rival?.ok).toBe(true);
    expect(result.ok ? 'acquired' : result.error.code).toBe('held');
  });

  // Categoría: rutas. La misma carpeta alcanzada por un enlace simbólico a la carpeta no es otra carpeta.
  it('is held through a symbolic link to the same data folder', () => {
    const dir = tempDir();
    const alias = join(tempDir(), 'alias');
    fs.symlinkSync(dir, alias);
    expect(acquire(dir).ok).toBe(true);

    const second = acquire(alias);

    expect(second.ok ? 'acquired' : second.error.code).toBe('held');
  });

  // Categoría: rutas. Lo mismo con `..` y barras repetidas.
  it('is held through a non-canonical spelling of the same data folder', () => {
    const dir = tempDir();
    expect(acquire(dir).ok).toBe(true);

    const second = acquire(`${dir}//sub/..//`);

    expect(second.ok ? 'acquired' : second.error.code).toBe('held');
  });

  // Categoría: recuperación. Un bloqueo de solo lectura falla sin dejar conexión abierta: al devolverle el permiso,
  // se toma enseguida.
  it('reports a read-only lock file as read_only and leaves nothing open', () => {
    const dir = tempDir();
    fs.writeFileSync(join(dir, INSTANCE_LOCK_FILE), '', { mode: 0o400 });

    const denied = acquire(dir);
    fs.chmodSync(join(dir, INSTANCE_LOCK_FILE), 0o600);

    expect(denied.ok ? 'acquired' : denied.error.code).toBe('read_only');
    expect(acquire(dir).ok).toBe(true);
  });

  // Categoría: rutas. Una carpeta con el nombre del bloqueo no se usa ni se borra.
  it('refuses a lock path that is a folder as unsafe_path and leaves it in place', () => {
    const dir = tempDir();
    fs.mkdirSync(join(dir, INSTANCE_LOCK_FILE));

    const result = acquire(dir);

    expect(result.ok ? 'acquired' : result.error.code).toBe('unsafe_path');
    expect(fs.statSync(join(dir, INSTANCE_LOCK_FILE)).isDirectory()).toBe(true);
  });

  // Categoría: seguridad. Un enlace simbólico en lugar del bloqueo no se sigue: su destino queda sin tocar.
  it('refuses a lock path that is a symbolic link and leaves its target untouched', () => {
    const dir = tempDir();
    const target = join(tempDir(), 'target');
    fs.writeFileSync(target, 'ajeno');
    fs.symlinkSync(target, join(dir, INSTANCE_LOCK_FILE));

    const result = acquire(dir);

    expect(result.ok ? 'acquired' : result.error.code).toBe('unsafe_path');
    expect(fs.readFileSync(target, 'utf8')).toBe('ajeno');
  });

  // Categoría: entrada inválida. Un bloqueo con contenido que no es SQLite no se reescribe (es un archivo que no
  // reconocemos) y el error sale con un código de la lista, sin lanzar.
  it('reports a lock file with foreign content without throwing and without rewriting it', () => {
    const dir = tempDir();
    const garbage = Buffer.from('\uFEFFno soy sqlite \u0000 \u202E'.repeat(64));
    fs.writeFileSync(join(dir, INSTANCE_LOCK_FILE), garbage, { mode: 0o600 });

    const result = acquire(dir);

    expect(result.ok).toBe(false);
    expect(fs.readFileSync(join(dir, INSTANCE_LOCK_FILE)).equals(garbage)).toBe(true);
  });

  // Categoría: idempotencia. Tomar, soltar y volver a tomar muchas veces no deja descriptores colgados.
  it('acquires and releases a thousand times without leaking descriptors', () => {
    const dir = tempDir();
    const before = fs.readdirSync('/proc/self/fd').length;
    for (let round = 0; round < 1000; round += 1) {
      const lock = InstanceLock.acquire(dir);
      if (!lock.ok) throw new Error(`ronda ${String(round)}: ${lock.error.code}`);
      lock.value.release();
    }

    expect(fs.readdirSync('/proc/self/fd').length).toBeLessThanOrEqual(before);
  });

  // Categoría: estado. Soltar un bloqueo no suelta el de otro dueño de otra carpeta (estado compartido por inodo).
  it('releasing one folder does not free another one', () => {
    const first = tempDir();
    const second = tempDir();
    const a = acquire(first);
    expect(acquire(second).ok).toBe(true);

    if (a.ok) a.value.release();

    const intruder = acquire(second);
    expect(intruder.ok ? 'acquired' : intruder.error.code).toBe('held');
  });
});

describe('sweepOrphanSnapshots against look-alike names', () => {
  const uuid = (): string => randomUUID();

  function lockedFolder(): { dir: string; db: string } {
    const dir = tempDir();
    const lock = acquire(dir);
    if (!lock.ok) throw new Error('no se pudo tomar la carpeta');
    return { dir, db: join(dir, 'dbmigrator.db') };
  }

  function sweep(db: string): number {
    const lock = held.at(-1);
    if (lock === undefined) throw new Error('sin bloqueo');
    const result = sweepOrphanSnapshots(lock, db);
    if (!result.ok) throw new Error(result.error.code);
    return result.value;
  }

  // Categoría: Unicode difícil y valores límite. Solo el nombre exacto de un temporal se borra.
  it('keeps every look-alike name and removes only exact temporaries', () => {
    const { dir, db } = lockedFolder();
    const id = uuid();
    const kept = [
      'dbmigrator.db.bak-1',
      'dbmigrator.db.bak-4294967295',
      `dbmigrator.db.bak-1.tmp-${id.toUpperCase()}`,
      `dbmigrator.db.bak-1.tmp-${id}\n`,
      `dbmigrator.db.bak-1.tmp-${id} `,
      `\uFEFFdbmigrator.db.bak-1.tmp-${id}`,
      `dbmigrator.db.bak-\u0661.tmp-${id}`,
      `dbmigrator.db.bak-1\u0301.tmp-${id}`,
      `dbmigrator.db.bak-1.tmp-${id}\u200F`,
      `dbmigrator.db.bak-.tmp-${id}`,
      `dbmigrator.db.bak-12345678901.tmp-${id}`,
      `dbmigrator.db.bak--1.tmp-${id}`,
      `dbmigrator.db.bak-1.tmp-${id}.tmp-${uuid()}`,
      `Dbmigrator.db.bak-1.tmp-${id}`,
      `dbmigrator.db.bak-1.TMP-${id}`,
      `dbmigrator.db-wal.bak-1.tmp-${id}`,
      `dbmigrator.dbx.bak-1.tmp-${id}`,
      `x.dbmigrator.db.bak-1.tmp-${id}`,
      `dbmigrator.db.bak-1.tmp-${id.replaceAll('-', '')}`,
      `dbmigrator.db.bak-1.tmp-😀${id}`,
    ];
    const orphans = [`dbmigrator.db.bak-0.tmp-${uuid()}`, `dbmigrator.db.bak-4294967295.tmp-${uuid()}`];
    for (const name of [...kept, ...orphans]) fs.writeFileSync(join(dir, name), 'x');

    expect(sweep(db)).toBe(orphans.length);
    expect(fs.readdirSync(dir).sort()).toEqual([INSTANCE_LOCK_FILE, ...kept].sort());
  });

  // Categoría: seguridad. Un enlace duro con nombre de temporal a una copia válida: borrar el nombre no toca la copia.
  it('never loses a valid .bak copy through a hard link named like a temporary', () => {
    const { dir, db } = lockedFolder();
    const backup = join(dir, 'dbmigrator.db.bak-3');
    fs.writeFileSync(backup, 'copia válida');
    fs.linkSync(backup, join(dir, `dbmigrator.db.bak-3.tmp-${uuid()}`));

    sweep(db);

    expect(fs.readFileSync(backup, 'utf8')).toBe('copia válida');
  });

  // Categoría: seguridad. Un enlace simbólico con nombre de temporal que apunta fuera no se sigue ni se borra su destino.
  it('leaves a symbolic link named like a temporary and its outside target alone', () => {
    const { dir, db } = lockedFolder();
    const outside = join(tempDir(), 'ajeno.txt');
    fs.writeFileSync(outside, 'no es nuestro');
    const link = join(dir, `dbmigrator.db.bak-3.tmp-${uuid()}`);
    fs.symlinkSync(outside, link);

    expect(sweep(db)).toBe(0);
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(outside, 'utf8')).toBe('no es nuestro');
  });

  // Categoría: rutas. Una carpeta con nombre de temporal y contenido no se borra ni se vacía.
  it('leaves a folder named like a temporary and its content alone', () => {
    const { dir, db } = lockedFolder();
    const folder = join(dir, `dbmigrator.db.bak-3.tmp-${uuid()}`);
    fs.mkdirSync(folder);
    fs.writeFileSync(join(folder, 'dentro'), 'x');

    expect(sweep(db)).toBe(0);
    expect(fs.readFileSync(join(folder, 'dentro'), 'utf8')).toBe('x');
  });

  // Categoría: tamaños extremos. Con miles de entradas ajenas mezcladas, borra exactamente los temporales.
  it('removes exactly the temporaries among ten thousand entries', () => {
    const { dir, db } = lockedFolder();
    const ENTRIES = 10_000;
    const ORPHAN_EVERY = 97;
    let orphans = 0;
    for (let index = 0; index < ENTRIES; index += 1) {
      const isOrphan = index % ORPHAN_EVERY === 0;
      if (isOrphan) orphans += 1;
      const name = isOrphan ? `dbmigrator.db.bak-${String(index)}.tmp-${uuid()}` : `dbmigrator.db.bak-${String(index)}`;
      fs.writeFileSync(join(dir, name), '');
    }

    expect(sweep(db)).toBe(orphans);
    expect(fs.readdirSync(dir)).toHaveLength(ENTRIES - orphans + 1);
  });

  // Categoría: idempotencia. Barrer dos veces borra la primera y ninguna la segunda.
  it('is idempotent', () => {
    const { dir, db } = lockedFolder();
    fs.writeFileSync(join(dir, `dbmigrator.db.bak-0.tmp-${uuid()}`), 'x');

    expect(sweep(db)).toBe(1);
    expect(sweep(db)).toBe(0);
  });
});
