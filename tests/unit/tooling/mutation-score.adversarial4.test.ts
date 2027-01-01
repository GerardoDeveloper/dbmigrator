// Pruebas adversariales del puntaje por capa y de la regla de «no bajar» (001 T034, 015 T010, FR-012), de test-breaker.
// Atacan lo que pasa cuando el reporte no es de la corrida completa del árbol actual: una corrida de un solo archivo que
// sube la base como si fuera la capa entera, un reporte viejo, estados que no son de Stryker, una capa con todos sus
// mutantes ignorados, el redondeo justo debajo del mínimo y una base con claves repetidas o cortada a la mitad.
import { readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode, type ToolRun } from './fixture-tree.ts';

afterEach(removeTrees);

const BASELINE = 'scripts/mutation-baseline.json';
const LIB_A = 'src/backend/lib/a/a.ts';
const LIB_B = 'src/backend/lib/b/b.ts';
// Código de ejecución que genera mutantes: los dos archivos de la capa `lib` del árbol de prueba.
const CODE = 'export function twice(value: number): number {\n  return value * 2;\n}\n';
// Fechas fijas (sin reloj): las fuentes son de T0 y el reporte, de T1, salvo que el caso diga otra cosa.
const T0 = new Date('2027-01-01T00:00:00Z');
const T1 = new Date('2027-01-01T01:00:00Z');
const FULL_MUTATE = ['src/**/*.{ts,mts,cts}', '!src/**/*.d.{ts,mts,cts}', '!src/**/*.spec.ts', '!src/frontend/**'];

/** Lista de mutantes con los estados dados, repetidos `count` veces cada uno. */
function mutants(...groups: readonly (readonly [string, number])[]): { status: string }[] {
  return groups.flatMap(([status, count]) => Array.from({ length: count }, () => ({ status })));
}

/** Datos de un árbol de prueba: archivos, reporte y base. */
interface Case {
  /** Archivos de `files` del reporte, con sus mutantes. */
  readonly reported: Readonly<Record<string, unknown>>;
  /** Globs `mutate` que el reporte dice haber tenido. */
  readonly mutate?: readonly string[];
  /** Contenido de la base; sin él, no hay archivo. */
  readonly baseline?: string;
  /** Fecha del reporte (por defecto T1, posterior a las fuentes). */
  readonly reportAt?: Date;
  /** Argumentos extra del control (por ejemplo `--write-baseline`). */
  readonly args?: readonly string[];
}

/** Arma el árbol con los dos archivos de `lib`, el reporte y la base, y corre el control. */
function score(input: Case): ToolRun & { root: string } {
  const files: Record<string, string> = { [LIB_A]: CODE, [LIB_B]: CODE };
  if (input.baseline !== undefined) {
    files[BASELINE] = input.baseline;
  }
  const root = makeTree(files);
  utimesSync(join(root, LIB_A), T0, T0);
  utimesSync(join(root, LIB_B), T0, T0);
  const report = {
    schemaVersion: '2',
    files: input.reported,
    projectRoot: root,
    config: { mutate: input.mutate ?? FULL_MUTATE },
  };
  writeFileSync(join(root, 'report.json'), JSON.stringify(report));
  const at = input.reportAt ?? T1;
  utimesSync(join(root, 'report.json'), at, at);
  return { ...runNode('scripts/mutation-score.ts', [...(input.args ?? []), join(root, 'report.json')], root), root };
}

/** Los dos archivos de `lib` en el reporte, con los mutantes dados para cada uno. */
const both = (a: unknown, b: unknown): Record<string, unknown> => ({
  [LIB_A]: { mutants: a },
  [LIB_B]: { mutants: b },
});

describe('mutation-score on a run of a single file', () => {
  // `npx stryker run --mutate src/backend/lib/a/a.ts` y después el control con --write-baseline: el reporte trae solo
  // a.ts, con todos sus mutantes muertos. La capa tiene otro archivo con código que la corrida nunca vio.
  const partial: Case = {
    reported: { [LIB_A]: { mutants: mutants(['Killed', 10]) } },
    mutate: [LIB_A],
    baseline: '{ "lib": 85 }\n',
    args: ['--write-baseline'],
  };

  it('does not approve a layer when one of its files with code is missing from the report', () => {
    const result = score(partial);

    expect(result.stdout).toContain('FALLA');
    expect(result.status).toBe(1);
  });

  it('never raises the baseline of the whole layer from a run of one of its files', () => {
    const result = score(partial);

    expect(readFileSync(join(result.root, BASELINE), 'utf8')).toBe('{ "lib": 85 }\n');
  });

  it('approves the same layer when the report has both files (control)', () => {
    const result = score({
      ...partial,
      reported: both(mutants(['Killed', 10]), mutants(['Killed', 9], ['Survived', 1])),
    });

    expect(result.stdout).toContain('ok: lib 95.00 %');
    expect(result.status).toBe(0);
  });
});

describe('mutation-score on a report older than the code', () => {
  it('does not approve a scored layer whose file changed after the report was written', () => {
    const result = score({
      reported: both(mutants(['Killed', 10]), mutants(['Killed', 10])),
      reportAt: new Date('2026-12-31T00:00:00Z'),
    });

    expect(result.status).toBe(1);
  });
});

describe('mutation-score on statuses that Stryker does not write', () => {
  it.each([
    ['without a status', [{}]],
    ['with a misspelled status', [{ status: 'Kiled' }]],
    ['with a status that is not text', [{ status: 1 }]],
  ])('rejects a report whose mutants are %s instead of warning that the layer has none', (_case, broken) => {
    const result = score({ reported: both(broken, broken) });

    expect(result.stdout).not.toContain('AVISO: lib sin mutantes');
    expect(result.status).toBe(1);
  });
});

describe('mutation-score on a layer whose mutants were all ignored', () => {
  it('does not approve a layer with code where every mutant is Ignored', () => {
    const result = score({ reported: both(mutants(['Ignored', 10]), mutants(['Ignored', 10])) });

    expect(result.status).toBe(1);
  });
});

describe('mutation-score on the statuses that count', () => {
  it('counts Timeout as detected and NoCoverage as undetected, and leaves RuntimeError and Ignored out', () => {
    const result = score({
      reported: both(
        mutants(['Timeout', 40], ['NoCoverage', 10], ['RuntimeError', 5]),
        mutants(['Killed', 40], ['Ignored', 7], ['Survived', 10]),
      ),
    });

    expect(result.stdout).toContain('ok: lib 80.00 % (mínimo 80 %)');
    expect(result.status).toBe(0);
  });
});

describe('mutation-score rounding at the minimum', () => {
  it('fails a layer at 79.996 %, which the two decimals would print as 80.00 %', () => {
    // 19999 detectados sobre 25000: 79,996 %, debajo del mínimo de 80 % de lib.
    const result = score({ reported: both(mutants(['Killed', 10000]), mutants(['Killed', 9999], ['Survived', 5001])) });

    expect(result.status).toBe(1);
  });

  it('passes a layer exactly at 80 % (control)', () => {
    const result = score({
      reported: both(mutants(['Killed', 10000]), mutants(['Killed', 10000], ['Survived', 5000])),
    });

    expect(result.status).toBe(0);
  });
});

describe('mutation-score on a damaged baseline', () => {
  it('rejects a baseline with a repeated layer, which JSON.parse would silently lower to the last value', () => {
    // Lo que deja un conflicto de fusión mal resuelto: la misma capa dos veces, la segunda más baja.
    const result = score({
      reported: both(mutants(['Killed', 9], ['Survived', 1]), mutants(['Killed', 9], ['Survived', 1])),
      baseline: '{ "lib": 95, "lib": 10 }\n',
    });

    expect(result.status).toBe(1);
  });

  it('names the baseline file when it is cut in half (disk full while writing)', () => {
    const result = score({ reported: both(mutants(['Killed', 10]), mutants(['Killed', 10])), baseline: '{ "lib": 9' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('base de mutación inválida');
  });
});
