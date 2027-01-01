// Sistema de archivos real de los logs (001 T046): crea la carpeta con sus padres y solo para el dueño, abre para
// agregar al final (dos aperturas del mismo archivo no se pisan) y crea el archivo solo para el dueño.
import { constants } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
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

  it('opens an existing file only in existing mode, and creates nothing when it is missing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dbm-logfs-'));
    dirs.push(root);
    const path = join(root, 'missing.log');

    await expect(nodeLogFileSystem.open(path, 'existing')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' });
    await writeFile(path, 'a\n');
    const handle = await nodeLogFileSystem.open(path, 'existing');
    await handle.write(Buffer.from('b\n'));
    await handle.close();
    expect(await readFile(path, 'utf8')).toBe('a\nb\n');
  });

  it('refuses a log folder that is a symbolic link', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dbm-logfs-'));
    dirs.push(root);
    const target = join(root, 'elsewhere');
    await mkdir(target);
    const link = join(root, 'logs');
    // `junction` vale en Windows sin privilegios; en los demás sistemas se ignora.
    await symlink(target, link, 'junction');

    await expect(nodeLogFileSystem.mkdir(link)).rejects.toThrow('log folder is a symbolic link');
  });

  it('refuses to open a log file that is a symbolic link where the system has O_NOFOLLOW', async () => {
    // Windows no tiene `O_NOFOLLOW`; ahí la carpeta del dueño es la barrera.
    expect(await openThroughLink()).toBe(process.platform === 'win32' ? 'no O_NOFOLLOW' : 'ELOOP ELOOP keep\n');
  });
});

/**
 * Abre, en las dos formas, un enlace simbólico a otro archivo y cuenta qué pasó.
 *
 * @returns Los códigos de error de las dos aperturas y el contenido final del destino, o `no O_NOFOLLOW`.
 */
async function openThroughLink(): Promise<string> {
  const optionalFlags: { readonly O_NOFOLLOW?: number } = constants;
  if (optionalFlags.O_NOFOLLOW === undefined) return 'no O_NOFOLLOW';
  const root = await mkdtemp(join(tmpdir(), 'dbm-logfs-'));
  dirs.push(root);
  const target = join(root, 'other.txt');
  await writeFile(target, 'keep\n');
  const link = join(root, 'x.log');
  await symlink(target, link);
  const codes = await Promise.all(
    (['create', 'existing'] as const).map((mode) =>
      nodeLogFileSystem.open(link, mode).then(
        async (handle) => {
          await handle.close();
          return 'opened';
        },
        (error: unknown) => (error as { code?: string }).code ?? 'unknown',
      ),
    ),
  );
  return `${codes.join(' ')} ${await readFile(target, 'utf8')}`;
}
