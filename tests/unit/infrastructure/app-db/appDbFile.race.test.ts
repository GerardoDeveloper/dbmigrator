// Dos core que arrancan a la vez sobre una carpeta nueva (001 T043, historia 6 escenario 1): entre el `lstat` que no
// encuentra la App DB y su creación con O_EXCL, el otro core la crea. El perdedor sigue con el archivo del otro, nunca
// `open_failed` (que el shell muestra como «App DB no disponible»); quién se queda lo decide después el bloqueo.
import * as fs from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { prepareAppDbFile } from '@infrastructure/app-db/appDbFile';

import { removeTempDirs, tempDir } from './temp-dirs.ts';

// Interceptor de `lstatSync` para meter, de forma determinista, un paso de otro proceso entre la consulta y la creación
// del archivo. Sin interceptor, pasa al original.
const lstatHook: { after?: (path: fs.PathLike) => void } = {};

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  const lstatSync = ((path: fs.PathLike, options?: fs.StatSyncOptions) => {
    const result = original.lstatSync(path, options);
    lstatHook.after?.(path);
    return result;
  }) as typeof original.lstatSync;
  return { ...original, default: { ...original, lstatSync }, lstatSync };
});

afterEach(() => {
  delete lstatHook.after;
  removeTempDirs();
});

// El otro core hace `act` una sola vez, justo después de la primera consulta sobre `target`.
function otherCoreAfterCheck(target: string, act: () => void): void {
  lstatHook.after = (path) => {
    if (String(path) !== target) return;
    delete lstatHook.after;
    act();
  };
}

describe('prepareAppDbFile with another core on the same new folder', () => {
  // Categoría: concurrencia.
  it('goes on with the file the other core created between the check and the create', () => {
    const path = join(tempDir(), 'dbmigrator.db');
    otherCoreAfterCheck(path, () => {
      fs.writeFileSync(path, '', { mode: 0o600 });
    });

    expect(prepareAppDbFile(path)).toEqual({ ok: true, value: undefined });
  });

  // Categoría: seguridad. Si lo que aparece en el medio no es un archivo común, no se usa.
  it('refuses a folder that appeared between the check and the create as unsafe_path', () => {
    const path = join(tempDir(), 'dbmigrator.db');
    otherCoreAfterCheck(path, () => {
      fs.mkdirSync(path);
    });

    expect(prepareAppDbFile(path)).toEqual({ ok: false, error: { code: 'unsafe_path' } });
  });
});
