// Pruebas adversariales de la mutación por capa (001 T034), de test-breaker: variables olvidadas en el entorno que
// convierten una corrida completa en parcial y verde, una capa que se cuela en la validación con un salto de línea, y
// archivos que Stryker muta en la corrida completa pero que ninguna capa puntúa ni ninguna corrida por capa muta. Todo
// corre en árboles temporales con un npm-run.sh falso: nunca se lanza Stryker ni Docker.
import { chmodSync, copyFileSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import * as fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';

import { layerMutate, MUTATION_LAYERS } from '../../../scripts/mutation-score/layers.ts';
import { inScope } from '../../../scripts/mutation-score/scope.ts';
import { toPosixPath, walkFiles } from '../../../scripts/tooling/files.ts';
import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT, type ToolRun } from './fixture-tree.ts';

afterEach(removeTrees);

// Los mismos globs `mutate` de stryker.config.mjs (los compara con el archivo real una prueba de control).
const MUTATE = [
  'src/**/*.{ts,mts,cts}',
  '!src/**/*.d.{ts,mts,cts}',
  '!src/**/*.spec.ts',
  '!src/frontend/**',
  '!src/backend/tla-tsTest/**',
];
const CODE = 'export const a = 1;\n';
const PAST_SECONDS = 3600;
const SEED = 20_270_101;

// Anota la capa que recibió por DBM_MUTATION_LAYER («<sin capa>» si la variable no existe).
const FAKE_NPM_RUN =
  '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$(dirname "$0")/npm-run.args"\n' +
  'printf \'%s\' "${DBM_MUTATION_LAYER-<sin capa>}" > "$(dirname "$0")/npm-run.layer"\nexit 0\n';
const MUTATION_SCRIPTS = [
  'scripts/dev/test-mutation.sh',
  'scripts/dev/pending.sh',
  'scripts/mutation-layers.ts',
  'scripts/mutation-score/layers.ts',
  'scripts/quality-thresholds.ts',
  'scripts/tooling/files.ts',
];

/** Árbol con el Makefile y los scripts reales de la mutación, un npm-run.sh falso y código en lib y domain. */
function mutationTree(): string {
  const root = makeTree({
    'scripts/dev/npm-run.sh': FAKE_NPM_RUN,
    'src/backend/lib/a.ts': CODE,
    'src/backend/domain/b.ts': CODE,
  });
  copyFileSync(join(REPO_ROOT, 'Makefile'), join(root, 'Makefile'));
  for (const file of MUTATION_SCRIPTS) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(REPO_ROOT, file), join(root, file));
  }
  return root;
}

/** Entorno mínimo para los hijos: PATH y lo que se agregue. */
function envWith(extra: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  return { PATH: process.env['PATH'], HOME: process.env['HOME'], ...extra };
}

/** Capa con la que terminó corriendo npm run test:mutation en el árbol. */
function layerRun(root: string): string {
  return readFileSync(join(root, 'scripts/dev/npm-run.layer'), 'utf8');
}

describe('a full mutation run with a forgotten variable in the environment', () => {
  // Categoría: nulos y faltantes / idempotencia del entorno. Un DBM_MUTATION_LAYER que quedó exportado de una corrida
  // por capa no puede convertir `make test-mutation` (todas las capas) en la corrida de una sola capa: saldría 0 con
  // solo «ok: lib» y nadie vería que las otras siete capas no se mutaron.
  it('runs every layer with test-mutation.sh even if DBM_MUTATION_LAYER is left in the environment', () => {
    const root = mutationTree();

    const result = runBounded('bash', [join(root, 'scripts/dev/test-mutation.sh'), 'ts', ''], {
      cwd: root,
      env: envWith({ DBM_MUTATION_LAYER: 'lib' }),
    });

    expect(result.status).toBe(0);
    expect(layerRun(root)).toBe('<sin capa>');
  });

  it('runs every layer with make test-mutation inside the container even if DBM_MUTATION_LAYER is exported', () => {
    const root = mutationTree();

    const result = runBounded('make', ['--no-print-directory', 'test-mutation'], {
      cwd: root,
      env: envWith({ DBM_IN_CONTAINER: '1', DBM_MUTATION_LAYER: 'domain' }),
    });

    expect(result.status).toBe(0);
    expect(layerRun(root)).toBe('<sin capa>');
  });

  // LAYER es un nombre genérico que otra herramienta puede dejar exportado; make lo toma del entorno igual que de la
  // línea de comandos. Una corrida que nadie pidió por capa no debe quedar parcial y en verde.
  it('does not turn make test-mutation into a one-layer run because LAYER is exported in the shell', () => {
    const root = mutationTree();

    const result = runBounded('make', ['--no-print-directory', 'test-mutation'], {
      cwd: root,
      env: envWith({ DBM_IN_CONTAINER: '1', LAYER: 'lib' }),
    });

    expect(result.status).toBe(0);
    expect(layerRun(root)).toBe('<sin capa>');
  });

  it('runs one layer when LAYER is on the make command line (control)', () => {
    const root = mutationTree();

    const result = runBounded('make', ['--no-print-directory', 'test-mutation', 'LAYER=lib'], {
      cwd: root,
      env: envWith({ DBM_IN_CONTAINER: '1' }),
    });

    expect(result.status).toBe(0);
    expect(layerRun(root)).toBe('lib');
  });
});

describe('test-mutation.sh layer validation', () => {
  // Categoría: entradas inválidas. `grep -qxF` toma cada línea del patrón como un patrón aparte: una capa con un salto
  // de línea pasa la validación si alguna de sus líneas es una capa, y llega entera a DBM_MUTATION_LAYER.
  it.each(['renderer\nlib', 'lib\nrenderer', 'lib\n', '\nlib'])(
    'rejects the layer %j with exit code 2 before running npm',
    (layer) => {
      const root = mutationTree();

      const result = runBounded('bash', [join(root, 'scripts/dev/test-mutation.sh'), 'ts', layer], {
        cwd: root,
        env: envWith({}),
      });

      expect(result.status).toBe(2);
      expect(() => readFileSync(join(root, 'scripts/dev/npm-run.args'), 'utf8')).toThrow();
    },
  );

  it.each([' lib', 'lib ', '\tlib', 'lib\u200b', 'ｌｉｂ', 'lib'])(
    'rejects or accepts %j consistently with the exact list of layers',
    (layer) => {
      const root = mutationTree();

      const result = runBounded('bash', [join(root, 'scripts/dev/test-mutation.sh'), 'ts', layer], {
        cwd: root,
        env: envWith({}),
      });

      // Solo la capa exacta corre; cualquier otra forma sale con 2.
      expect(result.status).toBe(layer === 'lib' ? 0 : 2);
    },
  );
});

/** Corre mutation-score.ts en `root` sobre su report.json, con el entorno dado. */
function score(root: string, env: Readonly<Record<string, string>>): ToolRun {
  const args = [resolve(REPO_ROOT, 'scripts/mutation-score.ts'), join(root, 'report.json')];
  const result = runBounded(process.execPath, args, { cwd: root, env: envWith(env) });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Árbol con los archivos dados (todos viejos) y un reporte con `killed` de 100 mutantes muertos en cada uno. */
function reportedTree(files: readonly string[], killed: number): string {
  const root = makeTree(Object.fromEntries(files.map((file) => [file, CODE])));
  const past = Date.now() / 1000 - PAST_SECONDS;
  for (const file of files) {
    utimesSync(join(root, file), past, past);
  }
  const mutants = [...Array<string>(killed).fill('Killed'), ...Array<string>(100 - killed).fill('Survived')];
  const report = {
    files: Object.fromEntries(files.map((file) => [file, { mutants: mutants.map((status) => ({ status })) }])),
  };
  writeFileSync(join(root, 'report.json'), JSON.stringify(report));
  return root;
}

describe('mutation-score with DBM_MUTATION_LAYER left in the environment', () => {
  // Categoría: trazabilidad. La misma salida («ok: lib …», código 0) no debe servir a la vez de corrida de una capa y de
  // corrida completa: si la variable quedó puesta en `npm run test:mutation`, el informe tiene que decir que fue parcial.
  it('says the run covered only that layer, so it cannot be read as a full run', () => {
    const root = reportedTree(['src/backend/lib/a.ts', 'src/backend/domain/b.ts'], 95);

    const result = score(root, { DBM_MUTATION_LAYER: 'lib' });

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/parcial|solo la capa lib|DBM_MUTATION_LAYER/i);
  });

  it('scores every layer of a full report without the variable (control)', () => {
    const root = reportedTree(['src/backend/lib/a.ts', 'src/backend/domain/b.ts'], 95);

    const result = score(root, {});

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('ok: lib 95.00 %');
    expect(result.stdout).toContain('ok: domain 95.00 %');
  });
});

// Rutas de src/ que la corrida completa muta pero que no están en ninguna carpeta de capa: un hijo nuevo de
// src/backend/ (por ejemplo los tipos generados de drivers/proto/) o un archivo suelto.
const OUTSIDE = ['src/backend/drivers/proto/gen.ts', 'src/backend/tools/x.mts', 'src/backend/a.ts', 'src/z.cts'];

describe('coherence between the layers and what Stryker mutates', () => {
  it('the MUTATE list of this file is the one in stryker.config.mjs (control)', () => {
    const script = `import(${JSON.stringify(join(REPO_ROOT, 'stryker.config.mjs'))}).then((m) => process.stdout.write(JSON.stringify(m.default.mutate)))`;
    const result = runBounded(process.execPath, ['-e', script], { cwd: REPO_ROOT, env: envWith({}) });

    expect(JSON.parse(result.stdout)).toEqual(MUTATE);
  });

  // Categoría: coherencia de invariantes. Con la matriz nocturna partida por capa ya no hay corrida completa: un
  // archivo que la corrida completa mutaría pero que ninguna capa cubre no se mutaría nunca.
  it.each(OUTSIDE)('some layer run mutates %s, which the full run mutates', (path) => {
    expect(inScope({ mutate: MUTATE }, path)).toBe(true);
    const layers = MUTATION_LAYERS.filter((layer) => inScope({ mutate: layerMutate(MUTATE, layer.layer) }, path));
    expect(layers.map((layer) => layer.layer)).not.toEqual([]);
  });

  // Y en la corrida completa, sus mutantes sobrevivientes no pueden desaparecer del puntaje en silencio.
  it('fails a full run whose mutants survive in a file outside every layer', () => {
    const root = reportedTree(['src/backend/lib/a.ts', 'src/backend/drivers/proto/gen.ts'], 0);
    // lib aprueba; solo el archivo de afuera tiene todo vivo.
    const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8')) as {
      files: Record<string, { mutants: { status: string }[] }>;
    };
    report.files['src/backend/lib/a.ts'] = { mutants: [{ status: 'Killed' }] };
    writeFileSync(join(root, 'report.json'), JSON.stringify(report));

    const result = score(root, {});

    expect(result.status).toBe(1);
  });

  it('every file of the real src/ that the full run mutates falls in exactly one layer run', () => {
    const files = [...walkFiles(join(REPO_ROOT, 'src'))].map((file) => toPosixPath(REPO_ROOT, file));
    for (const path of files.filter((file) => inScope({ mutate: MUTATE }, file))) {
      const layers = MUTATION_LAYERS.filter((layer) => inScope({ mutate: layerMutate(MUTATE, layer.layer) }, path));
      expect([path, layers.length]).toEqual([path, 1]);
    }
  });

  // Propiedad: lo que muta la corrida de una capa es un subconjunto de la corrida completa y de la carpeta de la capa,
  // y dos capas nunca mutan el mismo archivo.
  it('a layer run mutates only files of the full run inside its folder, and no file is in two layers', async () => {
    const segment = fc.constantFrom('a', 'x-y', 'tla-tsTest', 'frontend', 'lib', 'domain', 'ñ', '.hidden');
    const top = fc.constantFrom(
      ...MUTATION_LAYERS.map((layer) => layer.glob.replace('/**', '')),
      'src/backend/tla-tsTest',
      'src/frontend',
      'src/backend/drivers/proto',
      'src/backend/libx',
    );
    const name = fc.constantFrom('a.ts', 'a.mts', 'a.cts', 'a.d.ts', 'a.d.mts', 'a.spec.ts', 'a.js', 'a.tsx');
    const path = fc
      .tuple(top, fc.array(segment, { maxLength: 3 }), name)
      .map(([dir, parts, file]) => [dir, ...parts, file].join('/'));
    await fc.assert(
      fc.property(path, (file) => {
        const owners = MUTATION_LAYERS.filter((layer) => inScope({ mutate: layerMutate(MUTATE, layer.layer) }, file));
        expect(owners.length).toBeLessThanOrEqual(1);
        for (const owner of owners) {
          expect(inScope({ mutate: MUTATE }, file)).toBe(true);
          expect(file.startsWith(owner.glob.replace('**', ''))).toBe(true);
        }
      }),
      { seed: SEED, numRuns: 500 },
    );
  });
});

describe('nightly.yml matrix from --ready', () => {
  /** Script del paso `check` del trabajo `detect`, sin la sangría. */
  function detectScript(): string {
    const lines = readFileSync(join(REPO_ROOT, '.github/workflows/nightly.yml'), 'utf8').split('\n');
    const start = lines.findIndex((line) => line.trim() === '- id: check');
    const runLine = lines.findIndex((line, index) => index > start && line.trim() === 'run: |');
    const indent = ' '.repeat((lines[runLine + 1] ?? '').search(/\S/));
    const body: string[] = [];
    for (const line of lines.slice(runLine + 1)) {
      if (line.trim() !== '' && !line.startsWith(indent)) {
        break;
      }
      body.push(line.slice(indent.length));
    }
    return body.join('\n');
  }

  /** Corre el paso con un test-mutation.sh falso que imprime `ready`; devuelve el código y la línea de la matriz. */
  function matrixFor(ready: string): { status: number | null; line: string } {
    const fake = `#!/usr/bin/env bash\ncat <<'READY'\n${ready}READY\n`;
    const root = makeTree({
      'detect.sh': detectScript(),
      'out.txt': '',
      'package.json': '{}\n',
      'scripts/dev/test-mutation.sh': fake,
    });
    chmodSync(join(root, 'detect.sh'), 0o755);
    const result = runBounded('bash', ['detect.sh'], {
      cwd: root,
      env: envWith({ GITHUB_OUTPUT: join(root, 'out.txt') }),
    });
    const line = readFileSync(join(root, 'out.txt'), 'utf8')
      .split('\n')
      .find((entry) => entry.startsWith('mutation-jobs='));
    return { status: result.status, line: (line ?? '').slice('mutation-jobs='.length) };
  }

  it('keeps one job per ready line with its layer (control)', () => {
    const { status, line } = matrixFor('ts domain\nts lib\n');

    expect(status).toBe(0);
    expect(JSON.parse(line)).toEqual([
      { lang: 'ts', layer: 'domain' },
      { lang: 'ts', layer: 'lib' },
    ]);
  });
});
