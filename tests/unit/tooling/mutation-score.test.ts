// Mutation score por capa (§16.8) sobre el reporte JSON de Stryker.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { parseReport, scoreLayers } from '../../../scripts/mutation-score/score.ts';
import { LAYER_THRESHOLDS } from '../../../scripts/quality-thresholds.ts';
import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const mutants = (...statuses: string[]): { mutants: { status: string }[] } => ({
  mutants: statuses.map((status) => ({ status })),
});

function report(files: Record<string, { mutants: { status: string }[] }>): string {
  return JSON.stringify({ schemaVersion: '2', files });
}

afterEach(removeTrees);

describe('scoreLayers', () => {
  it('scores each layer as detected over detected plus undetected', () => {
    const json = report({
      'src/backend/domain/a.ts': mutants('Killed', 'Killed', 'Timeout', 'Survived'),
      'src/backend/application/b.ts': mutants('Killed', 'NoCoverage', 'Ignored', 'CompileError'),
    });

    const scores = scoreLayers(parseReport(json), LAYER_THRESHOLDS);

    expect(scores.find((s) => s.layer === 'domain')?.score).toBe(75);
    expect(scores.find((s) => s.layer === 'application')?.score).toBe(50);
  });

  it('leaves layers without mutants unscored and skips the renderer, which has no mutation threshold', () => {
    const scores = scoreLayers(parseReport(report({})), LAYER_THRESHOLDS);

    expect(scores.map((s) => s.layer)).toEqual(['domain', 'application', 'infrastructure', 'plugins']);
    expect(scores.every((s) => s.score === undefined)).toBe(true);
  });

  it('normalizes Windows paths', () => {
    const scores = scoreLayers(
      parseReport(report({ 'src\\backend\\plugins\\pg\\a.ts': mutants('Killed') })),
      LAYER_THRESHOLDS,
    );

    expect(scores.find((s) => s.layer === 'plugins')?.score).toBe(100);
  });

  it.each(['[]', '{}', '{"files":{"a.ts":{}}}'])('rejects an invalid report %s', (json) => {
    expect(() => parseReport(json)).toThrow(/reporte de Stryker inválido/);
  });
});

describe('mutation-score CLI', () => {
  it('fails when a layer is below its threshold and passes when every layer meets it', () => {
    const root = makeTree({});
    const failing = join(root, 'failing.json');
    const passing = join(root, 'passing.json');
    writeFileSync(failing, report({ 'src/backend/domain/a.ts': mutants('Killed', 'Survived') }));
    writeFileSync(passing, report({ 'src/backend/domain/a.ts': mutants('Killed') }));

    const bad = runNode('scripts/mutation-score.ts', [failing]);
    const good = runNode('scripts/mutation-score.ts', [passing]);

    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain('FALLA: domain 50.00 % (mínimo 85 %)');
    expect(good.status).toBe(0);
    expect(good.stdout).toContain('AVISO: application sin mutantes todavía');
  });
});

describe('mutation-score CLI on layers without valid mutants', () => {
  const run = (files: Readonly<Record<string, string>>): { status: number | null; stdout: string } => {
    const root = makeTree(files);
    return runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);
  };

  it('warns and passes when the reported files of a layer have no mutants (only types)', () => {
    const result = run({
      'src/backend/application/ports/clock.ts': 'export interface Clock { now(): bigint }\n',
      'src/backend/application/ports/types.d.ts': 'export {};\n',
      'report.json': report({ 'src/backend/application/ports/clock.ts': mutants() }),
    });

    expect(result.stdout).toContain('AVISO: application sin mutantes todavía');
    expect(result.status).toBe(0);
  });

  it('fails when a source file of the layer is missing from the report, but not for .d.ts or specs', () => {
    const result = run({
      'src/backend/domain/a.mts': 'export const a = (): number => 1;\n',
      'src/backend/infrastructure/b.d.ts': 'export {};\n',
      'src/backend/infrastructure/b.spec.ts': 'export {};\n',
      'report.json': report({}),
    });

    expect(result.stdout).toContain('FALLA: domain tiene 1 archivo(s) fuera del reporte de Stryker');
    expect(result.stdout).toContain('AVISO: infrastructure sin mutantes todavía');
    expect(result.status).toBe(1);
  });

  it('fails when a layer only has errored mutants, even if other layers pass', () => {
    const result = run({
      'report.json': report({
        'src/backend/domain/a.ts': mutants('Killed'),
        'src/backend/plugins/x/b.ts': mutants('RuntimeError'),
      }),
    });

    expect(result.stdout).toContain('ok: domain 100.00 %');
    expect(result.stdout).toContain('FALLA: plugins con 1 mutantes con error y ninguno válido');
    expect(result.status).toBe(1);
  });
});
