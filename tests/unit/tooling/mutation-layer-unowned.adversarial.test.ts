// Pruebas adversariales de 7bd556e (001 T034), de test-breaker: archivos que la corrida completa de Stryker muta fuera
// de toda capa y que unownedFiles no ve (carpetas que solo walkFiles saltea, enlaces simbólicos), controles de lo que
// MUTATE excluye, y variables de make que llegan sin estar en su línea de comandos. Todo en árboles temporales.
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { removeTrees, type ToolRun } from './fixture-tree.ts';
import { CODE, envWith, layerRun, mutationTree, unownedTree } from './mutation-tree.ts';

afterEach(removeTrees);

describe('unownedFiles against what Stryker really walks (7bd556e)', () => {
  /** Corre mutation-layers.ts en el árbol dado. */
  function layersIn(root: string): ToolRun {
    const result = runBounded(process.execPath, [join(root, 'scripts/mutation-layers.ts')], {
      cwd: root,
      env: envWith({}),
    });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  // Categoría: coherencia de invariantes. Stryker solo ignora node_modules, .git y sus ignorePatterns (reports,
  // documentation, spikes, infra, docker…); walkFiles además saltea dist, coverage y target. Un .ts fuera de capa dentro
  // de una de esas carpetas lo muta la corrida completa y unownedFiles no lo ve: pasa en silencio.
  it.each(['src/backend/dist/a.ts', 'src/backend/coverage/a.ts', 'src/backend/drivers/jvm/target/gen.ts'])(
    'fails naming %s, which Stryker mutates although walkFiles skips its folder',
    (path) => {
      const root = unownedTree(path);

      const result = layersIn(root);

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(path);
    },
  );

  // Categoría: entradas raras del sistema de archivos. Stryker trata como archivo toda entrada que no es directorio
  // (también un enlace simbólico a un .ts); walkFiles solo emite `isFile()`, así que el enlace no se ve.
  it('fails naming a symlinked .ts outside every layer, which Stryker mutates', () => {
    const root = mutationTree();
    writeFileSync(join(root, 'real.ts'), CODE);
    mkdirSync(join(root, 'src/backend/drivers/proto'), { recursive: true });
    symlinkSync(join(root, 'real.ts'), join(root, 'src/backend/drivers/proto/gen.ts'));

    const result = layersIn(root);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('src/backend/drivers/proto/gen.ts');
  });

  // Controles: lo que MUTATE excluye no es «sin capa», aunque esté fuera de toda carpeta de capa.
  it.each([
    'src/backend/drivers/proto/gen.d.ts',
    'src/backend/drivers/proto/gen.d.mts',
    'src/backend/drivers/proto/gen.d.cts',
    'src/backend/x.spec.ts',
    'src/frontend/app/a.ts',
    'src/frontend/a.mts',
    'src/backend/tla-tsTest/run.tla.ts',
    'src/backend/tla-tsTest/deep/m.mts',
    'src/backend/drivers/proto/gen.js',
    'src/backend/drivers/proto/gen.tsx',
    'src/backend/.gen/a.ts',
  ])('accepts %s, which the full run does not mutate (control)', (path) => {
    const root = mutationTree();
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), CODE);

    const result = layersIn(root);

    expect([result.status, result.stderr]).toEqual([0, '']);
  });

  // Y lo que MUTATE sí incluye fuera de capa se nombra aunque tenga la forma de algo excluido en otra parte.
  it.each(['src/backend/drivers/proto/gen.spec.mts', 'src/backend/frontend/a.ts', 'src/backend/tla-tsTest.ts'])(
    'fails naming %s, which the full run mutates outside every layer',
    (path) => {
      const result = layersIn(unownedTree(path));

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(path);
    },
  );

  // make test-mutation LAYER=<capa> valida la capa con $(shell node scripts/mutation-layers.ts): con un archivo sin capa
  // la lista sale vacía, y make tiene que fallar igual nombrándolo, no correr la capa.
  it('fails make test-mutation LAYER=lib naming the file outside every layer', () => {
    const root = unownedTree('src/backend/drivers/proto/gen.ts');

    const result = runBounded('make', ['--no-print-directory', 'test-mutation', 'LAYER=lib'], {
      cwd: root,
      env: envWith({ DBM_IN_CONTAINER: '1' }),
    });

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain('src/backend/drivers/proto/gen.ts');
    expect(existsSync(join(root, 'scripts/dev/npm-run.args'))).toBe(false);
  });
});

describe('make test-mutation with variables that are not on its command line (7bd556e)', () => {
  // Categoría: nulos y faltantes del entorno. make lee las asignaciones de MAKEFLAGS como si fueran de la línea de
  // comandos ($(origin) = «command line»): un MAKEFLAGS que otra herramienta dejó exportado convierte la corrida completa
  // en la de una capa, igual que el LAYER olvidado que 7bd556e quiso cerrar.
  it('does not turn make test-mutation into a one-layer run because MAKEFLAGS=LAYER=lib is exported', () => {
    const root = mutationTree();

    const result = runBounded('make', ['--no-print-directory', 'test-mutation'], {
      cwd: root,
      env: envWith({ DBM_IN_CONTAINER: '1', MAKEFLAGS: 'LAYER=lib' }),
    });

    expect(result.status).toBe(0);
    expect(layerRun(root)).toBe('<sin capa>');
  });

  it.each([['-e'], ['--environment-overrides']])('ignores an exported LAYER also with make %s', (flag) => {
    const root = mutationTree();

    const result = runBounded('make', ['--no-print-directory', flag, 'test-mutation'], {
      cwd: root,
      env: envWith({ DBM_IN_CONTAINER: '1', LAYER: 'lib' }),
    });

    expect(result.status).toBe(0);
    expect(layerRun(root)).toBe('<sin capa>');
  });

  // is_listed compara con `[ a != b ]`: operandos que parecen operadores de test no pueden colarse como capa.
  it.each(['!', '-n', '=', '(', 'lib\r', '*', 'l*', '-e lib', '--', 'lib;', '$(echo lib)'])(
    'rejects the layer %j in test-mutation.sh with exit code 2',
    (layer) => {
      const root = mutationTree();

      const result = runBounded('bash', [join(root, 'scripts/dev/test-mutation.sh'), 'ts', layer], {
        cwd: root,
        env: envWith({}),
      });

      expect(result.status).toBe(2);
      expect(existsSync(join(root, 'scripts/dev/npm-run.args'))).toBe(false);
    },
  );
});
