// Evidencia de verificación de tla-ts (015 T034, FR-043): scripts/dev/tla-evidence.awk sobre salidas armadas con el
// formato real de tla-ts 0.0.22 (copiado de corridas de los fixtures), sin correr tla. Un 0 de tla-ts vale solo con
// evidencia positiva: búsqueda terminada sin error, más de 0 estados distintos y ninguna exportación salteada.
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const AWK = join(REPO_ROOT, 'scripts/dev/tla-evidence.awk');
const COMPLETED = 'Model checking completed. No error has been found.';
const totals = (distinct: number): string =>
  `5 states generated, ${String(distinct)} distinct states found, 0 states left on queue.`;
// Salida de invariant-holds.tla.ts, sin las líneas que no cambian el veredicto.
const GOOD = [
  "tla-ts prepares JS.tla for this Node's realm on Node 24.21.0, which takes several seconds; the prebuilt runtime holds another realm",
  'tla-ts checks the model up to permutations of W',
  'TLC2 Version 0.0.22 (rev: tla-ts)',
  'Finished computing initial states: 1 distinct state generated at 2026-12-31 16:27:50.',
  COMPLETED,
  totals(3),
  'The depth of the complete state graph search is 2.',
  'Finished in 00s at (2026-12-31 16:27:50)',
];

const evidence = (lines: readonly string[]): { status: number | null; stdout: string } => {
  const root = makeTree({ 'out.txt': `${lines.join('\n')}\n` });
  const result = runBounded('awk', ['-f', AWK, join(root, 'out.txt')], { cwd: root });
  return { status: result.status, stdout: result.stdout };
};

afterAll(removeTrees);

describe('tla-evidence.awk accepts a real verification', () => {
  it('passes the output of a model that tla-ts explored and checked, printing nothing', () => {
    expect(evidence(GOOD)).toEqual({ status: 0, stdout: '' });
  });
});

describe('tla-evidence.awk rejects a 0 without evidence (FR-043)', () => {
  it.each([
    ['zero distinct states', GOOD.map((line) => (line === totals(3) ? totals(0) : line)), 'no exploró ningún estado'],
    ['a skipped export', ['tla-ts calls no zero: it is async', ...GOOD], 'tla-ts calls no zero'],
    [
      'the count of checked functions',
      [...GOOD, 'tla-ts checks 1 of the 2 functions that a.tla.ts exports: the lines above say why'],
      'tla-ts checks 1 of the 2',
    ],
    [
      'no export checked',
      [...GOOD, "tla-ts can't check any export of m.tla.ts: it calls no function that it exports"],
      "can't check any export",
    ],
    ['no completion line', GOOD.filter((line) => line !== COMPLETED), 'Model checking completed'],
    ['the completion line twice', [...GOOD, COMPLETED], 'Model checking completed'],
    ['no totals line', GOOD.filter((line) => line !== totals(3)), 'distinct states found'],
    ['the totals line twice', [...GOOD, totals(3)], 'distinct states found'],
    [
      'a totals line with another format',
      GOOD.map((line) => (line === totals(3) ? '5 states generated, 3 distinct states found.' : line)),
      'distinct states found',
    ],
    ['an empty output', [], 'Model checking completed'],
  ])('rejects %s', (_name, lines, message) => {
    const result = evidence(lines);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(message);
  });
});
