// Barrido de temporales huérfanos de la copia (001 T043, historia 6 escenario 2): solo corre con la App DB tomada en
// exclusiva (el tipo lo exige y una base ya soltada se rechaza), solo en la carpeta de esa base y solo borra archivos
// con el nombre exacto de un temporal.
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { sweepOrphanSnapshots } from '@infrastructure/app-db/appDbBackup';

import { closeHeldAppDbs, closeLastHeldAppDb, holdIn } from './held-app-db.ts';
import { removeTempDirs, tempDir } from './temp-dirs.ts';

const locked: string[] = [];

afterEach(() => {
  for (const dir of locked.splice(0)) chmodSync(dir, 0o700);
  closeHeldAppDbs();
  removeTempDirs();
});

describe('sweepOrphanSnapshots', () => {
  function folderWithLeftovers(): { dir: string; orphans: string[]; kept: string[] } {
    const dir = tempDir();
    const orphans = [`dbmigrator.db.bak-0.tmp-${randomUUID()}`, `dbmigrator.db.bak-12.tmp-${randomUUID()}`];
    const kept = [
      'dbmigrator.db.bak-0',
      `dbmigrator.db.bak-0.tmp-${randomUUID()}.extra`,
      `dbmigrator.db.bak-x.tmp-${randomUUID()}`,
      `other.db.bak-0.tmp-${randomUUID()}`,
      'dbmigrator.db.bak-0.tmp-not-a-uuid',
    ];
    for (const name of [...orphans, ...kept]) writeFileSync(join(dir, name), 'x');
    return { dir, orphans, kept };
  }

  it('removes only the temporaries of an interrupted backup while the App DB is held', () => {
    const { dir, orphans, kept } = folderWithLeftovers();
    const held = holdIn(dir);

    expect(sweepOrphanSnapshots(held)).toEqual({ ok: true, value: orphans.length });
    for (const name of orphans) expect(existsSync(join(dir, name))).toBe(false);
    for (const name of [...kept, 'dbmigrator.db']) expect(existsSync(join(dir, name))).toBe(true);
  });

  it('sweeps only the folder of the held App DB', () => {
    const { dir: other, orphans } = folderWithLeftovers();
    const held = holdIn(tempDir());

    expect(sweepOrphanSnapshots(held)).toEqual({ ok: true, value: 0 });
    for (const name of orphans) expect(existsSync(join(other, name))).toBe(true);
  });

  it('leaves a folder or a link named like a temporary alone', () => {
    const dir = tempDir();
    const folder = join(dir, `dbmigrator.db.bak-0.tmp-${randomUUID()}`);
    mkdirSync(folder);
    const link = join(dir, `dbmigrator.db.bak-1.tmp-${randomUUID()}`);
    const target = join(tempDir(), 'target');
    writeFileSync(target, 'keep');
    symlinkSync(target, link);

    expect(sweepOrphanSnapshots(holdIn(dir))).toEqual({ ok: true, value: 0 });
    expect(existsSync(folder)).toBe(true);
    expect(existsSync(link)).toBe(true);
  });

  it('refuses to sweep once the App DB is no longer held, and touches nothing', () => {
    const { dir, orphans } = folderWithLeftovers();
    const held = holdIn(dir);
    closeLastHeldAppDb();

    expect(sweepOrphanSnapshots(held)).toEqual({ ok: false, error: { code: 'sweep_failed' } });
    for (const name of orphans) expect(existsSync(join(dir, name))).toBe(true);
  });

  it('reports a folder it cannot read instead of throwing', () => {
    const dir = tempDir();
    const held = holdIn(dir);
    chmodSync(dir, 0o300);
    locked.push(dir);

    expect(sweepOrphanSnapshots(held)).toEqual({ ok: false, error: { code: 'sweep_failed' } });
  });
});
