// Pruebas adversariales del mutation score por capa, ronda 2 (001 T006, §16.8), con la forma REAL del reporte de
// Stryker 10.2 medida en una corrida de verdad (npx stryker run sobre un árbol con un archivo de domain, uno de shared y
// un puerto de application que solo tiene tipos): las claves de «files» son rutas relativas a la raíz y un archivo sin
// mutantes (solo tipos) NO figura en el reporte. La prueba original arma el reporte con ese archivo y una lista vacía.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

// Mutante como lo escribe Stryker 10.2 (campos que usa el script más los que lo acompañan siempre).
const mutant = (id: string, status: string): Record<string, unknown> => ({
  id,
  mutatorName: 'EqualityOperator',
  replacement: 'requested < 0n',
  status,
  static: false,
  coveredBy: ['1'],
  killedBy: status === 'Killed' ? ['1'] : [],
  location: { start: { line: 2, column: 7 }, end: { line: 2, column: 21 } },
});

// Reporte con las claves de primer nivel que escribe Stryker 10.2 en reports/mutation/mutation.json.
function strykerReport(files: Readonly<Record<string, readonly Record<string, unknown>[]>>): string {
  const entries: [string, Record<string, unknown>][] = Object.entries(files).map(([file, mutants]) => [
    file,
    { language: 'typescript', source: '', mutants },
  ]);
  return JSON.stringify({
    files: Object.fromEntries(entries),
    schemaVersion: '2',
    thresholds: { high: 85, low: 70 },
    testFiles: {},
    projectRoot: '/repo',
    config: {},
    framework: { name: 'StrykerJS', version: '10.2.0' },
  });
}

const DOMAIN = 'export const positive = (n: bigint): boolean => n > 0n;\n';
const PORT = '/** Reloj inyectado. */\nexport interface Clock {\n  now(): bigint;\n}\n';

afterEach(removeTrees);

function score(files: Readonly<Record<string, string>>, report: string): { status: number | null; stdout: string } {
  const root = makeTree(files);
  writeFileSync(join(root, 'report.json'), report);
  return runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);
}

describe('mutation-score on the report shape Stryker 10.2 really writes', () => {
  it('passes the first well tested domain file next to a type-only port of application', () => {
    const result = score(
      { 'src/backend/domain/positive.ts': DOMAIN, 'src/backend/application/ports/clock.ts': PORT },
      strykerReport({ 'src/backend/domain/positive.ts': [mutant('1', 'Killed'), mutant('2', 'Killed')] }),
    );

    expect(result.stdout).toContain('ok: domain 100.00 %');
    expect(result.stdout).toContain('AVISO: application sin mutantes todavía');
    expect(result.status).toBe(0);
  });

  it('passes a layer whose only file is a barrel that re-exports types', () => {
    const result = score(
      {
        'src/backend/domain/positive.ts': DOMAIN,
        'src/backend/application/ports/clock.ts': PORT,
        'src/backend/application/ports/index.ts': "export type { Clock } from './clock.ts';\n",
      },
      strykerReport({ 'src/backend/domain/positive.ts': [mutant('1', 'Killed')] }),
    );

    expect(result.status).toBe(0);
  });

  it('still fails a layer with runtime code that the report left out (control)', () => {
    const result = score(
      { 'src/backend/domain/positive.ts': DOMAIN, 'src/backend/application/use.ts': DOMAIN },
      strykerReport({ 'src/backend/domain/positive.ts': [mutant('1', 'Killed')] }),
    );

    expect(result.stdout).toContain('FALLA: application tiene 1 archivo(s) fuera del reporte de Stryker');
    expect(result.status).toBe(1);
  });

  it('fails the domain at 0 % when the test has no assertions (every mutant survives)', () => {
    const result = score(
      { 'src/backend/domain/positive.ts': DOMAIN },
      strykerReport({ 'src/backend/domain/positive.ts': [mutant('1', 'Survived'), mutant('2', 'Survived')] }),
    );

    expect(result.stdout).toContain('FALLA: domain 0.00 % (mínimo 85 %)');
    expect(result.status).toBe(1);
  });
});
