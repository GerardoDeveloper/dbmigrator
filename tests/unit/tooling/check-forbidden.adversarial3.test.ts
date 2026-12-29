// Ronda 3 de test-breaker sobre check:forbidden (001 T007): código legítimo del producto que no debería caer en la
// regla de modificadores de prueba ni en la de console. Ataca el sombreado de nombres (una variable o un parámetro
// local llamado test o it que no es la API de Vitest) y usos de console que solo escriben en stderr.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const check = (file: string, content: string): { status: number | null; stderr: string } =>
  runNode('scripts/check-forbidden.ts', ['--root', makeTree({ [file]: content })]);

afterEach(removeTrees);

describe('check:forbidden on product code that shadows a Vitest API name', () => {
  it.each([
    // Una regla de validación del dominio con su propia bandera skip.
    'export const skipped = (plan: { test: { skip: boolean } }): boolean => {\n  const test = plan.test;\n  return test.skip;\n};\n',
    // Parámetro llamado test.
    'export const isSkipped = (test: { skip: boolean }): boolean => test.skip;\n',
    // Variable de iteración llamada it (patrón Iterator): la tabla elegida con «only».
    'export function chosen(tables: readonly { only: boolean }[]): number {\n  let n = 0;\n' +
      '  for (const it of tables) {\n    n += it.only ? 1 : 0;\n  }\n  return n;\n}\n',
  ])('accepts in src/backend/domain %j', (content) => {
    const result = check('src/backend/domain/a.ts', content);

    expect(result.stderr).not.toContain('[focused-or-skipped-test]');
    expect(result.status).toBe(0);
  });
});

describe('check:forbidden on product code that only writes to stderr', () => {
  it.each([
    // Un logger de stderr armado con bind: las dos menciones son console.error.
    'export const logError = console.error.bind(console);\n',
    // Un tipo derivado de console, sin ningún acceso en ejecución.
    "export type ErrorSink = (typeof console)['error'];\n",
  ])('accepts in src/backend/main %j', (content) => {
    const result = check('src/backend/main/a.ts', content);

    expect(result.stderr).not.toContain('[console-log]');
    expect(result.status).toBe(0);
  });
});
