// Mutation score por capa (§16.8) sobre el reporte JSON de Stryker.
import { utimesSync, writeFileSync } from 'node:fs';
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

    expect(scores.map((s) => s.layer)).toEqual([
      'domain',
      'application',
      'infrastructure',
      'plugins',
      'lib',
      'shared',
      'main',
      'engine-host',
    ]);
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

    // Con la raíz en el árbol temporal: el control no depende de lo que haya en src/ del repositorio real.
    const bad = runNode('scripts/mutation-score.ts', [failing], root);
    const good = runNode('scripts/mutation-score.ts', [passing], root);

    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain('FALLA: domain 50.00 % (mínimo 85 %)');
    expect(good.status).toBe(0);
    expect(good.stdout).toContain('AVISO: application sin mutantes todavía');
  });
});

// NC-001.16: mínimos de las capas que §16.8 no nombra. Cada caso queda justo debajo del mínimo (un mutante sobreviviente
// de más) y su control justo en el mínimo, así un umbral más bajo o ausente deja pasar el primero y uno más alto
// hace fallar el segundo.
describe('mutation-score CLI on the layers of NC-001.16', () => {
  const killed = (count: number): string[] => Array.from({ length: count }, () => 'Killed');
  const survived = (count: number): string[] => Array.from({ length: count }, () => 'Survived');
  const score = (file: string, statuses: string[]): { status: number | null; stdout: string } => {
    const root = makeTree({ 'report.json': report({ [file]: mutants(...statuses) }) });
    return runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);
  };

  it.each([
    ['lib', 'src/backend/lib/retry/a.ts', 80],
    ['shared', 'src/backend/shared/contracts/a.ts', 80],
    ['main', 'src/backend/main/ipc/a.ts', 70],
    ['engine-host', 'src/backend/engine-host/worker-pool/a.ts', 70],
  ])('fails %s one point below its minimum and passes it at the minimum', (layer, file, minimum) => {
    // Sobre 100 mutantes, un sobreviviente de más baja el score exactamente un punto.
    const below = minimum - 1;
    const bad = score(file, [...killed(below), ...survived(100 - below)]);
    const good = score(file, [...killed(minimum), ...survived(100 - minimum)]);

    expect(bad.stdout).toContain(`FALLA: ${layer} ${String(below)}.00 % (mínimo ${String(minimum)} %)`);
    expect(bad.status).toBe(1);
    expect(good.stdout).toContain(`ok: ${layer} ${String(minimum)}.00 % (mínimo ${String(minimum)} %)`);
    expect(good.status).toBe(0);
  });

  it('warns and passes for those layers while they have no code, and ignores the i18n JSON of shared', () => {
    const root = makeTree({
      'src/backend/lib/.gitkeep': '',
      'src/backend/main/ipc/controllers/.gitkeep': '',
      'src/backend/shared/i18n/en.json': '{ "app.title": "DBMigrator" }\n',
      'src/backend/shared/i18n/README.md': '# i18n\n',
      'report.json': report({}),
    });

    const result = runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);

    for (const layer of ['lib', 'shared', 'main', 'engine-host']) {
      expect(result.stdout).toContain(`AVISO: ${layer} sin mutantes todavía`);
    }
    expect(result.status).toBe(0);
  });

  it('still fails shared when a .ts with code sits next to the JSON and is missing from the report (control)', () => {
    const root = makeTree({
      'src/backend/shared/i18n/en.json': '{}\n',
      'src/backend/shared/i18n/keys.ts': "export const TITLE = 'app.title';\n",
      'report.json': report({}),
    });

    const result = runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);

    expect(result.stdout).toContain('FALLA: shared tiene 1 archivo(s) fuera del reporte de Stryker');
    expect(result.status).toBe(1);
  });
});

describe('mutation-score CLI on layers without valid mutants', () => {
  const run = (files: Readonly<Record<string, string>>): { status: number | null; stdout: string } => {
    const root = makeTree(files);
    return runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);
  };

  // Stryker 10.2 no lista en el reporte los archivos sin mutantes: un puerto de solo tipos falta del reporte.
  it('warns and passes when the files of a layer only have types and are missing from the report', () => {
    const result = run({
      'src/backend/application/ports/clock.ts': 'export interface Clock { now(): bigint }\n',
      'src/backend/application/ports/types.d.ts': 'export {};\n',
      'report.json': report({}),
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

describe('mutation-score CLI on files that Stryker had as input but left out of the report', () => {
  const MUTATE = ['src/**/*.{ts,mts,cts}', '!src/**/*.d.{ts,mts,cts}', '!src/**/*.spec.ts', '!src/frontend/**'];
  const ALIAS = 'src/backend/application/ports/default-clock.ts';
  const run = (files: Readonly<Record<string, string>>): { status: number | null; stdout: string } => {
    const root = makeTree(files);
    return runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);
  };
  // Código de ejecución sin nada que Stryker pueda mutar: un alias de otro valor.
  const ALIAS_CODE = "import { systemClock } from './system-clock.ts';\nexport const defaultClock = systemClock;\n";

  // Árbol con el alias y su reporte, escrito después de los archivos, con el alcance que se indique.
  function scoreAlias(scope: { projectRoot?: string; mutate?: unknown }): { status: number | null; stdout: string } {
    const root = makeTree({ [ALIAS]: ALIAS_CODE });
    const config = scope.mutate === undefined ? {} : { mutate: scope.mutate };
    const json = JSON.stringify({ schemaVersion: '2', files: {}, projectRoot: scope.projectRoot ?? root, config });
    writeFileSync(join(root, 'report.json'), json);
    return runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);
  }

  it('passes a runtime file without mutants when the report of this tree had it in its mutate globs', () => {
    const result = scoreAlias({ mutate: MUTATE });

    expect(result.stdout).toContain('AVISO: application sin mutantes todavía');
    expect(result.status).toBe(0);
  });

  it.each([
    ['the report is of another tree', { projectRoot: '/otro/arbol', mutate: MUTATE }],
    ['the report has no mutate globs', {}],
    ['a later negated glob excludes the file', { mutate: [...MUTATE, '!src/backend/application/**'] }],
    ['the globs do not reach the file', { mutate: ['src/backend/domain/**/*.ts'] }],
    ['a glob is not text', { mutate: [...MUTATE, 3] }],
  ])('fails that file when %s', (_case, scope) => {
    const result = scoreAlias(scope);

    expect(result.stdout).toContain('FALLA: application tiene 1 archivo(s) fuera del reporte de Stryker');
    expect(result.status).toBe(1);
  });

  it('fails that file when it changed after the report was written', () => {
    const root = makeTree({ [ALIAS]: ALIAS_CODE });
    const json = JSON.stringify({ schemaVersion: '2', files: {}, projectRoot: root, config: { mutate: MUTATE } });
    writeFileSync(join(root, 'report.json'), json);
    const later = new Date(Date.now() + 60_000);
    utimesSync(join(root, ALIAS), later, later);

    const result = runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);

    expect(result.status).toBe(1);
  });

  it.each([
    ['an enum', 'export enum Mode { Copy }\n'],
    ['a side effect import', "import './setup.ts';\n"],
    ['a function', 'export function now(): bigint {\n  return 0n;\n}\n'],
  ])('counts %s as runtime code missing from a report without scope', (_case, code) => {
    const result = run({ 'src/backend/domain/a.ts': code, 'report.json': report({}) });

    expect(result.stdout).toContain('FALLA: domain tiene 1 archivo(s) fuera del reporte de Stryker');
  });

  it.each([
    [
      'type aliases and declarations',
      'export type Id = string;\ndeclare const z: number;\nexport type Z = typeof z;\n',
    ],
    ['a type-only import and re-export', "import type { Id } from './id.ts';\nexport type { Id };\n"],
    ['a declared function', 'export declare function now(): bigint;\n'],
  ])('does not count %s as runtime code', (_case, code) => {
    const result = run({ 'src/backend/domain/a.ts': code, 'report.json': report({}) });

    expect(result.stdout).toContain('AVISO: domain sin mutantes todavía');
    expect(result.status).toBe(0);
  });
});
