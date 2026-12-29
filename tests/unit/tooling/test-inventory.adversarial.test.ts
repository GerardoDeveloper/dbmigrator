// Pruebas adversariales de test:inventory (001 T007, §16.7, test-breaker ronda 1): formas de exportar comportamiento
// público que el inventario no ve (y por lo tanto nunca exige probar), referencias que no cuentan y marcas raras de
// TEST_MATRIX.md.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runInventory } from '../../../scripts/test-inventory/inventory.ts';
import { END_MARKER, START_MARKER, writeMatrix } from '../../../scripts/test-inventory/matrix.ts';
import { makeTree, removeTrees } from './fixture-tree.ts';

const MATRIX = 'documentation/TEST_MATRIX.md';
const FILE = 'src/backend/lib/shapes/shapes.ts';

afterEach(removeTrees);

const idsOf = (root: string): string[] => runInventory(root, []).rows.map((row) => row.id.split('#')[1] ?? row.id);
const missingOf = (root: string): string[] => runInventory(root, []).missing.map((row) => row.id.split('#')[1] ?? '');

describe('test:inventory sees every exported behaviour', () => {
  it.each([
    ['export default () => 1;\n', 'default'],
    ['export class Box {\n  get size(): number { return 1; }\n}\n', 'Box.size'],
    ['export class Box {\n  readonly run = (): number => 1;\n}\n', 'Box.run'],
    ['export const api = {\n  run(): number { return 1; },\n};\n', 'api.run'],
  ])('inventories %j as %s', (source, name) => {
    const root = makeTree({ [FILE]: source });

    expect(idsOf(root).some((id) => id.endsWith(name))).toBe(true);
  });

  it('still inventories concrete methods of an abstract class and static methods', () => {
    const source =
      'export abstract class Base {\n  abstract area(): number;\n  describe(): string { return "b"; }\n  static of(): number { return 1; }\n}\n';

    expect(idsOf(makeTree({ [FILE]: source }))).toEqual(['Base.describe', 'Base.of']);
  });
});

describe('test:inventory counts only real references', () => {
  it('does not count a name that only appears in a comment or a string', () => {
    const root = makeTree({
      [FILE]: 'export function area(): number { return 1; }\n',
      'tests/unit/shapes.test.ts': "// area() se prueba en otro lado\nexport const label = 'area';\n",
    });

    expect(missingOf(root)).toEqual(['area']);
  });

  it('tells apart two functions with the same name in different files', () => {
    const root = makeTree({
      'src/backend/lib/a/run.ts': 'export function run(): number { return 1; }\n',
      'src/backend/lib/b/run.ts': 'export function run(): number { return 2; }\n',
      'tests/unit/a.test.ts': "import { run } from '../../src/backend/lib/a/run.ts';\nrun();\n",
    });

    expect(runInventory(root, []).missing.map((row) => row.id)).toEqual(['src/backend/lib/b/run.ts#run']);
  });

  it('follows export * and export default through an index', () => {
    const root = makeTree({
      [FILE]:
        'export function area(): number { return 1; }\nexport default function perimeter(): number { return 2; }\n',
      'src/backend/lib/shapes/index.ts':
        "export * from './shapes.ts';\nexport { default as perimeter } from './shapes.ts';\n",
      'tests/unit/shapes.test.ts':
        "import { area, perimeter } from '../../src/backend/lib/shapes/index.ts';\narea(); perimeter();\n",
    });

    expect(missingOf(root)).toEqual([]);
  });

  // Patrón común con vi.mock: el módulo se importa dinámicamente después de declarar el doble.
  it('counts a function taken from a dynamic import', () => {
    const root = makeTree({
      [FILE]: 'export function area(): number { return 1; }\n',
      'tests/unit/shapes.test.ts':
        "const { area } = await import('../../src/backend/lib/shapes/shapes.ts');\narea();\nexport {};\n",
    });

    expect(missingOf(root)).toEqual([]);
  });
});

describe('TEST_MATRIX.md markers', () => {
  it('refuses a file with the markers duplicated instead of leaving a stale second block', () => {
    const content = `${START_MARKER}\nA\n${END_MARKER}\n\n${START_MARKER}\nviejo\n${END_MARKER}\n`;
    const root = makeTree({ [MATRIX]: content });

    expect(() => {
      writeMatrix(join(root, MATRIX), 'nuevo');
    }).toThrow(/marcas/);
    expect(readFileSync(join(root, MATRIX), 'utf8')).toBe(content);
  });

  it('keeps CRLF content outside the markers untouched', () => {
    const content = `# Matriz\r\n\r\n${START_MARKER}\r\nviejo\r\n${END_MARKER}\r\nCierre.\r\n`;
    const root = makeTree({ [MATRIX]: content });

    writeMatrix(join(root, MATRIX), 'nuevo');

    const written = readFileSync(join(root, MATRIX), 'utf8');
    expect(written.startsWith('# Matriz\r\n\r\n')).toBe(true);
    expect(written.endsWith(`${END_MARKER}\r\nCierre.\r\n`)).toBe(true);
    expect(written).not.toContain('viejo');
  });
});

describe('test:inventory is linear and order independent', () => {
  // Propiedad: el resultado no depende del orden en que se crean los archivos (los ids salen ordenados).
  it('returns the same rows whatever the order of creation', () => {
    const names = ['zeta', 'alfa', 'Mu', 'beta_2', 'beta-1'];
    const files = (order: readonly string[]): Record<string, string> =>
      Object.fromEntries(
        order.map((n) => [`src/backend/lib/${n}/m.ts`, `export function ${n.replace('-', '_')}(): void {}\n`]),
      );

    expect(idsOf(makeTree(files(names)))).toEqual(idsOf(makeTree(files([...names].reverse()))));
  });

  // Escala (015 FR-045) sin reloj: con 10·N archivos salen exactamente 10·N símbolos.
  it.each([10, 100])('inventories exactly one symbol per file with %i files', (count) => {
    const files = Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        `src/backend/lib/m${String(i)}.ts`,
        `export function f${String(i)}(): void {}\n`,
      ]),
    );

    expect(runInventory(makeTree(files), []).rows).toHaveLength(count);
  });
});
