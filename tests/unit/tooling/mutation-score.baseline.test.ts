// Regla de «no bajar» del mutation score (015 FR-012, T010): cada capa se compara también con su puntaje aprobado en
// scripts/mutation-baseline.json. Los casos quedan justo debajo, justo en y justo arriba de la base, con la base por
// encima del mínimo de §16.8, así un control que solo mira el mínimo deja pasar el primero.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { raiseBaseline, readBaseline, roundScore } from '../../../scripts/mutation-score/baseline.ts';
import { makeTree, removeTrees, runNode, type ToolRun } from './fixture-tree.ts';

afterEach(removeTrees);

const BASELINE = 'scripts/mutation-baseline.json';
const LAYERS: ReadonlySet<string> = new Set(['domain', 'lib']);

/** Reporte de Stryker con un archivo de `lib` y `killed` mutantes muertos sobre 100. */
function libReport(killed: number): string {
  const statuses = [...Array<string>(killed).fill('Killed'), ...Array<string>(100 - killed).fill('Survived')];
  return JSON.stringify({ files: { 'src/backend/lib/a/a.ts': { mutants: statuses.map((status) => ({ status })) } } });
}

/** Corre el control en un árbol con el reporte y, si se pasa, la base; devuelve la corrida y la raíz. */
function score(
  killed: number,
  baseline: string | undefined,
  extra: readonly string[] = [],
): ToolRun & { root: string } {
  const files: Record<string, string> = { 'report.json': libReport(killed) };
  if (baseline !== undefined) {
    files[BASELINE] = baseline;
  }
  const root = makeTree(files);
  return { ...runNode('scripts/mutation-score.ts', [...extra, join(root, 'report.json')], root), root };
}

describe('mutation-score with a baseline', () => {
  it('fails a layer one point below its baseline even above the minimum', () => {
    const result = score(89, '{ "lib": 90 }\n');

    expect(result.stdout).toContain('FALLA: lib 89.00 % (mínimo 80 %, base 90.00 %)');
    expect(result.stdout).toContain('no puede bajar entre versiones');
    expect(result.status).toBe(1);
  });

  it('passes a layer exactly at its baseline without asking to raise it', () => {
    const result = score(90, '{ "lib": 90 }\n');

    expect(result.stdout).toContain('ok: lib 90.00 % (mínimo 80 %, base 90.00 %)');
    expect(result.stdout).not.toContain('subió');
    expect(result.status).toBe(0);
  });

  it('passes a layer above its baseline and says how to raise it, without writing the file', () => {
    const result = score(95, '{ "lib": 90 }\n');

    expect(result.stdout).toContain('AVISO: lib subió a 95.00 %: corré con --write-baseline');
    expect(result.status).toBe(0);
    expect(readFileSync(join(result.root, BASELINE), 'utf8')).toBe('{ "lib": 90 }\n');
  });

  it('raises the baseline with --write-baseline and keeps the layers it did not measure', () => {
    const result = score(95, '{ "domain": 88.5, "lib": 90 }\n', ['--write-baseline']);

    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(join(result.root, BASELINE), 'utf8'))).toEqual({ domain: 88.5, lib: 95 });
  });

  it('never writes the baseline when a layer fails', () => {
    const result = score(85, '{ "lib": 90 }\n', ['--write-baseline']);

    expect(result.status).toBe(1);
    expect(readFileSync(join(result.root, BASELINE), 'utf8')).toBe('{ "lib": 90 }\n');
  });

  it('still applies the minimum when the baseline is lower than it', () => {
    const result = score(79, '{ "lib": 50 }\n');

    expect(result.stdout).toContain('FALLA: lib 79.00 % (mínimo 80 %, base 50.00 %)');
    expect(result.status).toBe(1);
  });

  it('warns that only the minimums apply when there is no baseline file', () => {
    const result = score(85, undefined);

    expect(result.stdout).toContain('AVISO: no existe scripts/mutation-baseline.json');
    expect(result.status).toBe(0);
  });

  it.each([
    ['an unknown layer', '{ "libs": 90 }'],
    ['a value above 100', '{ "lib": 101 }'],
    ['a negative value', '{ "lib": -1 }'],
    ['a string value', '{ "lib": "90" }'],
    ['an array', '[90]'],
    ['null', 'null'],
  ])('rejects a baseline with %s instead of ignoring it', (_label, content) => {
    const result = score(95, content);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('base de mutación inválida');
  });
});

describe('baseline module', () => {
  it('compares and stores the score rounded as it is printed', () => {
    expect(roundScore(200 / 3)).toBe(66.67);
    expect(roundScore(89.994)).toBe(89.99);
  });

  it('never lowers a layer and leaves unscored layers alone', () => {
    const raised = raiseBaseline(
      new Map([
        ['lib', 90],
        ['domain', 88],
      ]),
      [
        { layer: 'lib', minimum: 80, score: 70, errors: 0 },
        { layer: 'domain', minimum: 85, score: undefined, errors: 0 },
        { layer: 'main', minimum: 70, score: 75.555, errors: 0 },
      ],
    );

    expect(Object.fromEntries(raised)).toEqual({ lib: 90, domain: 88, main: 75.56 });
  });

  it('reads a missing file as no baseline', () => {
    expect(readBaseline(join(makeTree({}), BASELINE), LAYERS)).toBeUndefined();
  });
});
