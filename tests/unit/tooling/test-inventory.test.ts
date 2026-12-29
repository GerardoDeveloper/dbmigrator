// test:inventory (001 T007, §16.7, quickstart escenario 4).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runInventory } from '../../../scripts/test-inventory/inventory.ts';
import { END_MARKER, renderMatrix, START_MARKER, writeMatrix } from '../../../scripts/test-inventory/matrix.ts';
import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const CLI = 'scripts/test-inventory.ts';
const MATRIX = 'documentation/TEST_MATRIX.md';

const SOURCE = [
  'export function covered(): number { return 1; }',
  'export const arrow = (): number => 2;',
  'export const constant = 3;',
  'export interface Shape { readonly side: number }',
  'export class Box {',
  '  run(): number { return 3; }',
  '  static make(): Box { return new Box(); }',
  '  private hidden(): number { return 4; }',
  '  protected guarded(): number { return 5; }',
  '}',
  'export function uncovered(): void {}',
  'function internal(): void {}',
  'export abstract class Base { abstract area(): number; }',
  '',
].join('\n');

const TEST = [
  "import { covered } from '../../src/backend/lib/geo/index.ts';",
  "import { Box, arrow as alias } from '../../src/backend/lib/geo/geo.ts';",
  'covered(); alias(); Box.make().run();',
  '',
].join('\n');

function tree(extra: Readonly<Record<string, string>> = {}): string {
  return makeTree({
    'src/backend/lib/geo/geo.ts': SOURCE,
    'src/backend/lib/geo/index.ts': "export { covered } from './geo.ts';\n",
    'tests/unit/geo.test.ts': TEST,
    ...extra,
  });
}

afterEach(removeTrees);

describe('runInventory', () => {
  it('inventories exported functions and public methods, resolving imports through re-exports', () => {
    const result = runInventory(tree(), []);

    expect(result.rows.map((row) => row.id.split('#')[1])).toEqual([
      'arrow',
      'Box.make',
      'Box.run',
      'covered',
      'uncovered',
    ]);
    expect(result.missing.map((row) => row.id)).toEqual(['src/backend/lib/geo/geo.ts#uncovered']);
    expect(result.rows.find((row) => row.id.endsWith('#covered'))?.tests).toEqual(['tests/unit/geo.test.ts']);
  });

  it('accepts a justified exception and reports stale or unjustified ones', () => {
    const exceptions = [
      { id: 'src/backend/lib/geo/geo.ts#uncovered', reason: 'se prueba por la CLI' },
      { id: 'src/backend/lib/geo/geo.ts#gone', reason: 'ya no existe' },
      { id: 'src/backend/lib/geo/geo.ts#arrow', reason: '  ' },
    ];

    const result = runInventory(tree(), exceptions);

    expect(result.missing).toEqual([]);
    expect(result.staleExceptions).toEqual(['src/backend/lib/geo/geo.ts#gone']);
    expect(result.unjustifiedExceptions).toEqual(['src/backend/lib/geo/geo.ts#arrow']);
  });

  it('counts colocated Angular spec files as tests', () => {
    const root = makeTree({
      'src/frontend/app/format.ts': 'export function format(): string { return "x"; }\n',
      'src/frontend/app/format.spec.ts': "import { format } from './format.ts';\nformat();\n",
    });

    expect(runInventory(root, []).missing).toEqual([]);
  });

  // 015 T034: los modelos de tla-ts los comprueba make test-tla; una carpeta vecina con nombre parecido sí cuenta.
  it('leaves out the tla-ts models and only that folder', () => {
    const model = 'export function next(): number { return 1; }\n';
    const root = makeTree({
      'src/backend/tla-tsTest/ledger.tla.ts': model,
      'src/backend/tla-tsTest/fixtures/broken.tla.ts': model,
      'src/backend/lib/tla-tsTest/real.ts': model,
    });

    expect(runInventory(root, []).missing.map((row) => row.id)).toEqual(['src/backend/lib/tla-tsTest/real.ts#next']);
  });

  it('returns no symbols for an empty src/', () => {
    expect(runInventory(makeTree({ 'src/backend/domain/.gitkeep': '' }), []).rows).toEqual([]);
  });
});

describe('TEST_MATRIX.md', () => {
  it('replaces only the block between the markers and keeps the rest', () => {
    const root = makeTree({ [MATRIX]: `# Matriz\n\nIntro.\n\n${START_MARKER}\nviejo\n${END_MARKER}\n\nCierre.\n` });

    writeMatrix(join(root, MATRIX), 'nuevo');

    expect(readFileSync(join(root, MATRIX), 'utf8')).toBe(
      `# Matriz\n\nIntro.\n\n${START_MARKER}\nnuevo\n${END_MARKER}\n\nCierre.\n`,
    );
  });

  it('creates the file with the markers when it does not exist', () => {
    const root = makeTree({});

    writeMatrix(join(root, MATRIX), 'bloque');

    expect(readFileSync(join(root, MATRIX), 'utf8')).toContain(`${START_MARKER}\nbloque\n${END_MARKER}`);
  });

  it.each([['sin marcas\n'], [`${END_MARKER}\n${START_MARKER}\n`]])(
    'refuses to overwrite a file without ordered markers',
    (content) => {
      const root = makeTree({ [MATRIX]: content });

      expect(() => {
        writeMatrix(join(root, MATRIX), 'x');
      }).toThrow(/marcas/);
      expect(readFileSync(join(root, MATRIX), 'utf8')).toBe(content);
    },
  );

  it('renders a deterministic table that escapes pipes', () => {
    const rows = [{ id: 'src/a.ts#f', location: 'src/a.ts:1', tests: [], exception: 'motivo | con barra' }];

    expect(renderMatrix(rows)).toBe(renderMatrix(rows));
    expect(renderMatrix(rows)).toContain(String.raw`excepción: motivo \| con barra`);
    expect(renderMatrix(rows)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

describe('test:inventory CLI', () => {
  it('fails, lists the symbol without test and writes it in the matrix', () => {
    const root = tree();

    const result = runNode(CLI, ['--root', root]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/lib/geo/geo.ts:11: src/backend/lib/geo/geo.ts#uncovered');
    expect(readFileSync(join(root, MATRIX), 'utf8')).toContain(
      '| `uncovered` | `src/backend/lib/geo/geo.ts:11` | **sin prueba** |',
    );
  });

  it('passes once the symbol gets a test, with the same output on every run', () => {
    const root = tree({
      'tests/unit/more.test.ts': "import { uncovered } from '../../src/backend/lib/geo/geo.ts';\nuncovered();\n",
    });

    const first = runNode(CLI, ['--root', root]);
    const matrix = readFileSync(join(root, MATRIX), 'utf8');
    const second = runNode(CLI, ['--root', root]);

    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(readFileSync(join(root, MATRIX), 'utf8')).toBe(matrix);
  });
});

describe('runInventory on members and default exports', () => {
  const ids = (source: string): string[] =>
    runInventory(makeTree({ 'src/backend/lib/m/m.ts': source }), []).rows.map((row) => row.id.split('#')[1] ?? '');

  it('inventories setters, static getters and object members behind as const or satisfies', () => {
    const source = [
      'export class Box {',
      '  static get empty(): number { return 0; }',
      '  set size(v: number) { void v; }',
      '  get size(): number { return 1; }',
      '  private readonly hidden = (): number => 1;',
      '  #secret = (): number => 2;',
      '  readonly label = 1;',
      '}',
      'export const api = { run: (): number => 1, label: 1 } as const;',
      'export const ops = { stop(): number { return 1; } } satisfies Record<string, () => number>;',
      'export default { start(): number { return 1; } };',
      '',
    ].join('\n');

    expect(ids(source)).toEqual(['api.run', 'Box.empty', 'Box.size', 'default.start', 'ops.stop']);
  });

  it('counts a renamed destructuring and a namespace taken from a dynamic import', () => {
    const root = makeTree({
      'src/backend/lib/m/m.ts':
        'export function area(): number { return 1; }\nexport function side(): number { return 2; }\n',
      'tests/unit/m.test.ts': [
        "const { area: computeArea } = await import('../../src/backend/lib/m/m.ts');",
        "const mod = await import('../../src/backend/lib/m/m.ts');",
        'computeArea(); mod.side();',
        'export {};',
        '',
      ].join('\n'),
    });

    expect(runInventory(root, []).missing).toEqual([]);
  });

  it('counts a member of an exported object and a default arrow function', () => {
    const root = makeTree({
      'src/backend/lib/m/m.ts':
        'export const api = { run(): number { return 1; } };\nexport default (): number => 2;\n',
      'tests/unit/m.test.ts': "import area, { api } from '../../src/backend/lib/m/m.ts';\napi.run(); area();\n",
    });

    expect(runInventory(root, []).missing).toEqual([]);
  });
});
