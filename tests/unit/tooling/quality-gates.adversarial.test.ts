// Pruebas adversariales de los controles que tratan «sin archivos» o «sin mutantes» como aviso (test-breaker ronda 1):
// el aviso solo vale cuando de verdad no hay nada que revisar; no puede tapar código existente ni un reporte roto.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

afterEach(removeTrees);

const report = (files: Record<string, readonly string[]>): string =>
  JSON.stringify({
    schemaVersion: '2',
    files: Object.fromEntries(
      Object.entries(files).map(([file, statuses]) => [file, { mutants: statuses.map((status) => ({ status })) }]),
    ),
  });

describe('mutation-score does not take a broken run for a layer without code', () => {
  it('fails when every mutant of a layer is a compile or runtime error', () => {
    const root = makeTree({
      'reports/mutation.json': report({ 'src/backend/domain/run-status.ts': ['CompileError', 'RuntimeError'] }),
    });

    const result = runNode('scripts/mutation-score.ts', [join(root, 'reports/mutation.json')], root);

    expect(result.status).toBe(1);
  });

  it('fails when a layer has source files but the report has no mutants for it', () => {
    const root = makeTree({
      'src/backend/domain/run-status.ts': "export const isTerminal = (s: string): boolean => s === 'done';\n",
      'reports/mutation.json': report({}),
    });

    const result = runNode('scripts/mutation-score.ts', [join(root, 'reports/mutation.json')], root);

    expect(result.status).toBe(1);
  });

  it.each(['{"files": []}', '{"files": {"src/backend/domain/a.ts": {"mutants": {}}}}', 'no es json'])(
    'fails on the malformed report %s',
    (content) => {
      const root = makeTree({ 'reports/mutation.json': content });

      expect(runNode('scripts/mutation-score.ts', [join(root, 'reports/mutation.json')], root).status).toBe(1);
    },
  );
});

describe('typecheck does not report «no files» while TypeScript sources exist', () => {
  // Un .mts con un error de tipos bajo src/backend/: tsconfig.node.json solo incluye *.ts, así que el control dice
  // «sin archivos todavía» y sale con 0 aunque haya código TypeScript sin revisar.
  it('fails on a type error in a .mts file of src/backend', () => {
    const root = makeTree({ 'src/backend/domain/clock.mts': "export const now: number = 'ayer';\n" });
    copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
    copyFileSync(join(REPO_ROOT, 'tsconfig.node.json'), join(root, 'tsconfig.node.json'));

    const result = runNode('scripts/typecheck.ts', ['tsconfig.node.json'], root);

    expect(result.stdout).not.toContain('AVISO');
    expect(result.status).toBe(1);
  });

  it('fails on a missing tsconfig instead of skipping it', () => {
    const root = makeTree({ 'src/backend/domain/a.ts': 'export const a = 1;\n' });

    expect(runNode('scripts/typecheck.ts', ['tsconfig.missing.json'], root).status).toBe(1);
  });
});
