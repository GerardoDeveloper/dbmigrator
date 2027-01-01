// Mutación de una sola capa (001 T034): la lista de capas sale de scripts/quality-thresholds.ts, Stryker muta solo la
// carpeta de la capa con las mismas exclusiones, y mutation-score evalúa y sube la base solo de esa capa. Todo corre sobre
// reportes de ejemplo en árboles temporales: nunca se lanza Stryker.
import { readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  hasMutableFiles,
  layerMutate,
  MUTATION_LAYERS,
  mutationLayer,
} from '../../../scripts/mutation-score/layers.ts';
import { LAYER_THRESHOLDS } from '../../../scripts/quality-thresholds.ts';
import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode, type ToolRun } from './fixture-tree.ts';

afterEach(removeTrees);

const MUTATE = [
  'src/**/*.{ts,mts,cts}',
  '!src/**/*.d.{ts,mts,cts}',
  '!src/**/*.spec.ts',
  '!src/frontend/**',
  '!src/backend/tla-tsTest/**',
];
const BASELINE = 'scripts/mutation-baseline.json';
const CODE = 'export const a = 1;\n';
// Una hora antes de ahora: los archivos fuente quedan más viejos que el reporte, como en una corrida real.
const PAST_SECONDS = 3600;

/** Corre mutation-score.ts en `root` sobre su report.json, con la capa en DBM_MUTATION_LAYER y las opciones `extra`. */
function scoreLayer(root: string, layer: string, extra: readonly string[] = []): ToolRun {
  const env = { ...process.env, DBM_MUTATION_LAYER: layer };
  const args = [resolve(REPO_ROOT, 'scripts/mutation-score.ts'), ...extra, join(root, 'report.json')];
  const result = runBounded(process.execPath, args, { cwd: root, env });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Árbol con código en `lib` y en `domain`, y un reporte que solo trae `lib` (la corrida de esa capa). */
function libOnlyRun(killed: number, baseline?: string): string {
  const files: Record<string, string> = {
    'src/backend/lib/a/a.ts': CODE,
    'src/backend/domain/b.ts': CODE,
  };
  if (baseline !== undefined) {
    files[BASELINE] = baseline;
  }
  const root = makeTree(files);
  const past = Date.now() / 1000 - PAST_SECONDS;
  for (const file of ['src/backend/lib/a/a.ts', 'src/backend/domain/b.ts']) {
    utimesSync(join(root, file), past, past);
  }
  const statuses = [...Array<string>(killed).fill('Killed'), ...Array<string>(100 - killed).fill('Survived')];
  const report = { files: { 'src/backend/lib/a/a.ts': { mutants: statuses.map((status) => ({ status })) } } };
  writeFileSync(join(root, 'report.json'), JSON.stringify(report));
  return root;
}

describe('mutation layers', () => {
  it('are the layers of quality-thresholds.ts with a mutation minimum, so the renderer is not one', () => {
    expect(MUTATION_LAYERS.map((layer) => layer.layer)).toEqual(
      LAYER_THRESHOLDS.filter((layer) => layer.mutation !== undefined).map((layer) => layer.layer),
    );
    expect(MUTATION_LAYERS.map((layer) => layer.layer)).not.toContain('renderer');
  });

  it.each(['renderer', 'LIB', 'lib ', '', 'src/backend/lib'])('rejects %j as a layer', (name) => {
    expect(() => mutationLayer(name)).toThrow(/no es una capa con mutación/);
  });

  it('moves the include glob into the layer folder and keeps every exclusion in order', () => {
    expect(layerMutate(MUTATE, 'engine-host')).toEqual([
      'src/backend/engine-host/**/*.{ts,mts,cts}',
      ...MUTATE.slice(1),
    ]);
  });

  it('refuses an include glob it cannot move, instead of mutating other layers', () => {
    expect(() => layerMutate(['src/backend/**/*.ts'], 'lib')).toThrow(/no empieza en src\/\*\*\//);
    expect(() => layerMutate(MUTATE, 'renderer')).toThrow(/no es una capa con mutación/);
  });

  it('finds mutable files only by the names Stryker mutates', () => {
    const root = makeTree({
      'src/backend/lib/a.d.ts': 'export {};\n',
      'src/backend/lib/a.spec.ts': CODE,
      'src/backend/lib/README.md': '# lib\n',
      'src/backend/main/deep/x/a.mts': CODE,
    });

    expect(hasMutableFiles(root, mutationLayer('lib'))).toBe(false);
    expect(hasMutableFiles(root, mutationLayer('main'))).toBe(true);
    expect(hasMutableFiles(root, mutationLayer('plugins'))).toBe(false);
  });
});

describe('mutation-layers CLI', () => {
  it('lists every mutation layer, and with --with-code only those with mutable files', () => {
    const root = makeTree({ 'src/backend/shared/a.ts': CODE, 'src/backend/domain/a.cts': CODE });

    const all = runNode('scripts/mutation-layers.ts', [], root);
    const withCode = runNode('scripts/mutation-layers.ts', ['--with-code'], root);

    expect(all.status).toBe(0);
    expect(all.stdout).toBe(`${MUTATION_LAYERS.map((layer) => layer.layer).join('\n')}\n`);
    expect(withCode.status).toBe(0);
    expect(withCode.stdout).toBe('domain\nshared\n');
  });

  it.each([[['--all']], [['--with-code', '--with-code']], [['lib']]])('fails with 2 on the options %j', (args) => {
    const result = runNode('scripts/mutation-layers.ts', args, makeTree({}));

    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
  });
});

describe('stryker.config.mjs with DBM_MUTATION_LAYER', () => {
  const mutateOf = (layer: string): ToolRun => {
    const script = `import(${JSON.stringify(join(REPO_ROOT, 'stryker.config.mjs'))}).then((m) => process.stdout.write(JSON.stringify(m.default.mutate)))`;
    const env = { ...process.env, DBM_MUTATION_LAYER: layer };
    const result = runBounded(process.execPath, ['-e', script], { cwd: REPO_ROOT, env });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  };

  it('mutates only the layer folder, with the same exclusions as the full run', () => {
    const result = mutateOf('shared');

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(['src/backend/shared/**/*.{ts,mts,cts}', ...MUTATE.slice(1)]);
  });

  it('refuses to load with an unknown layer, so Stryker never mutates the whole tree by mistake', () => {
    const result = mutateOf('renderer');

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('no es una capa con mutación');
  });

  it('keeps the full run when the variable is empty (control)', () => {
    expect(JSON.parse(mutateOf('').stdout)).toEqual(MUTATE);
  });
});

describe('mutation-score with DBM_MUTATION_LAYER', () => {
  it('scores only that layer, so the files of other layers are not missing from its run', () => {
    const root = libOnlyRun(90);

    const one = scoreLayer(root, 'lib');
    const all = runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);

    expect(one.stdout).toContain('ok: lib 90.00 % (mínimo 80 %)');
    expect(one.stdout).not.toContain('domain');
    expect(one.status).toBe(0);
    // Control: sin la variable, la misma corrida no sirve para todo el árbol.
    expect(all.stdout).toContain('FALLA: domain tiene 1 archivo(s) fuera del reporte de Stryker');
    expect(all.status).toBe(1);
  });

  it('still fails the layer below its minimum or below its baseline', () => {
    const below = libOnlyRun(79);
    const belowBase = libOnlyRun(85, '{ "lib": 90 }\n');

    const low = scoreLayer(below, 'lib');
    const lowered = scoreLayer(belowBase, 'lib');

    expect(low.stdout).toContain('FALLA: lib 79.00 % (mínimo 80 %)');
    expect(low.status).toBe(1);
    expect(lowered.stdout).toContain('bajó de su base');
    expect(lowered.status).toBe(1);
  });

  it('with --write-baseline changes only the key of that layer', () => {
    const root = libOnlyRun(95, '{\n  "domain": 91.5,\n  "lib": 90\n}\n');

    const result = scoreLayer(root, 'lib', ['--write-baseline']);

    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(join(root, BASELINE), 'utf8'))).toEqual({ domain: 91.5, lib: 95 });
  });

  it('fails a layer with code that the report does not bring', () => {
    const root = libOnlyRun(95);

    const result = scoreLayer(root, 'domain');

    expect(result.stdout).toContain('FALLA: domain tiene 1 archivo(s) fuera del reporte de Stryker');
    expect(result.status).toBe(1);
  });

  it('warns and passes for a layer without code, as the full run does', () => {
    const root = libOnlyRun(95);

    const result = scoreLayer(root, 'plugins');

    expect(result.stdout).toContain('AVISO: plugins sin mutantes todavía');
    expect(result.status).toBe(0);
  });

  it('fails without scoring on an unknown layer', () => {
    const root = libOnlyRun(95);

    const result = scoreLayer(root, 'renderer');

    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain('ok:');
    expect(result.stderr).toContain('no es una capa con mutación');
  });
});
