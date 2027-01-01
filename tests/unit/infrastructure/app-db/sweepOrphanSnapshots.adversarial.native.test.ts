// test-breaker de 001 T043 (barrido de temporales huérfanos de la copia): ataca el barrido con nombres parecidos,
// Unicode difícil, enlaces duros y simbólicos, carpetas y miles de entradas, siempre con la App DB tomada. Las que
// fallan por un defecto real quedan en rojo.
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { sweepOrphanSnapshots } from '@infrastructure/app-db/appDbBackup';
import type { HeldAppDb } from '@infrastructure/app-db/heldAppDb';

import { closeHeldAppDbs, holdIn } from './held-app-db.ts';
import { removeTempDirs, tempDir } from './temp-dirs.ts';

afterEach(() => {
  closeHeldAppDbs();
  removeTempDirs();
});

describe('sweepOrphanSnapshots against look-alike names', () => {
  const uuid = (): string => randomUUID();

  // Carpeta con su App DB tomada; `own` son los archivos de la base (`dbmigrator.db`, `-wal`, `-shm`).
  function heldFolder(): { dir: string; held: HeldAppDb; own: string[] } {
    const dir = tempDir();
    const held = holdIn(dir);
    return { dir, held, own: fs.readdirSync(dir) };
  }

  function sweep(held: HeldAppDb): number {
    const result = sweepOrphanSnapshots(held);
    if (!result.ok) throw new Error(result.error.code);
    return result.value;
  }

  // Categoría: Unicode difícil y valores límite. Solo el nombre exacto de un temporal se borra.
  it('keeps every look-alike name and removes only exact temporaries', () => {
    const { dir, held, own } = heldFolder();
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

    expect(sweep(held)).toBe(orphans.length);
    expect(fs.readdirSync(dir).sort()).toEqual([...own, ...kept].sort());
  });

  // Categoría: seguridad. Un enlace duro con nombre de temporal a una copia válida: borrar el nombre no toca la copia.
  it('never loses a valid .bak copy through a hard link named like a temporary', () => {
    const { dir, held } = heldFolder();
    const backup = join(dir, 'dbmigrator.db.bak-3');
    fs.writeFileSync(backup, 'copia válida');
    fs.linkSync(backup, join(dir, `dbmigrator.db.bak-3.tmp-${uuid()}`));

    sweep(held);

    expect(fs.readFileSync(backup, 'utf8')).toBe('copia válida');
  });

  // Categoría: seguridad. Un enlace simbólico con nombre de temporal que apunta fuera no se sigue ni se borra su destino.
  it('leaves a symbolic link named like a temporary and its outside target alone', () => {
    const { dir, held } = heldFolder();
    const outside = join(tempDir(), 'ajeno.txt');
    fs.writeFileSync(outside, 'no es nuestro');
    const link = join(dir, `dbmigrator.db.bak-3.tmp-${uuid()}`);
    fs.symlinkSync(outside, link);

    expect(sweep(held)).toBe(0);
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(outside, 'utf8')).toBe('no es nuestro');
  });

  // Categoría: rutas. Una carpeta con nombre de temporal y contenido no se borra ni se vacía.
  it('leaves a folder named like a temporary and its content alone', () => {
    const { dir, held } = heldFolder();
    const folder = join(dir, `dbmigrator.db.bak-3.tmp-${uuid()}`);
    fs.mkdirSync(folder);
    fs.writeFileSync(join(folder, 'dentro'), 'x');

    expect(sweep(held)).toBe(0);
    expect(fs.readFileSync(join(folder, 'dentro'), 'utf8')).toBe('x');
  });

  // Categoría: tamaños extremos. Con miles de entradas ajenas mezcladas, borra exactamente los temporales.
  it('removes exactly the temporaries among ten thousand entries', () => {
    const { dir, held, own } = heldFolder();
    const ENTRIES = 10_000;
    const ORPHAN_EVERY = 97;
    let orphans = 0;
    for (let index = 0; index < ENTRIES; index += 1) {
      const isOrphan = index % ORPHAN_EVERY === 0;
      if (isOrphan) orphans += 1;
      const name = isOrphan ? `dbmigrator.db.bak-${String(index)}.tmp-${uuid()}` : `dbmigrator.db.bak-${String(index)}`;
      fs.writeFileSync(join(dir, name), '');
    }

    expect(sweep(held)).toBe(orphans);
    expect(fs.readdirSync(dir)).toHaveLength(ENTRIES - orphans + own.length);
  });

  // Categoría: idempotencia. Barrer dos veces borra la primera y ninguna la segunda.
  it('is idempotent', () => {
    const { dir, held } = heldFolder();
    fs.writeFileSync(join(dir, `dbmigrator.db.bak-0.tmp-${uuid()}`), 'x');

    expect(sweep(held)).toBe(1);
    expect(sweep(held)).toBe(0);
  });
});
