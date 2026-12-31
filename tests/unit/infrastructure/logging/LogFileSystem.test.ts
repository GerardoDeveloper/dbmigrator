// Sistema de archivos real de los logs (001 T046): crea la carpeta con sus padres y solo para el dueño, abre para
// agregar al final (dos aperturas del mismo archivo no se pisan) y crea el archivo solo para el dueño.
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { nodeLogFileSystem } from '@infrastructure/logging/LogFileSystem';

// En Windows los permisos son ACL y Node informa 0o666 y 0o777.
const OWNER_FILE_MODE = process.platform === 'win32' ? 0o666 : 0o600;
const OWNER_DIR_MODE = process.platform === 'win32' ? 0o777 : 0o700;
const dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe('nodeLogFileSystem', () => {
  it('creates nested folders for the owner only, and does not fail if they exist', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dbm-logfs-'));
    dirs.push(root);
    const nested = join(root, 'a', 'b');
    await nodeLogFileSystem.mkdir(nested);
    await nodeLogFileSystem.mkdir(nested);

    expect((await stat(nested)).mode & 0o777).toBe(OWNER_DIR_MODE);
  });

  it('appends from two handles of the same file and creates it for the owner only', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dbm-logfs-'));
    dirs.push(root);
    const path = join(root, 'x.log');
    const first = await nodeLogFileSystem.open(path);
    const second = await nodeLogFileSystem.open(path);
    await first.write(Buffer.from('one\n'));
    await second.write(Buffer.from('two\n'));
    await first.write(Buffer.from('three\n'));
    const { size, mode } = await first.stat();
    await first.chmod(0o600);
    await Promise.all([first.close(), second.close()]);

    expect(await readFile(path, 'utf8')).toBe('one\ntwo\nthree\n');
    expect(size).toBe(14);
    expect(mode & 0o777).toBe(OWNER_FILE_MODE);
  });
});
