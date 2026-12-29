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
