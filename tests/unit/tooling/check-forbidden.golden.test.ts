// check:forbidden y los vectores dorados (001 T054, FR-028): un juego de vectores (un JSON con la clave `goldenSet`)
// fuera de tests/golden/ es una copia y falla, esté en tests/, en la carpeta de pruebas de un driver Go o Java o en
// scripts/. Dentro de tests/golden/ pasa, y un JSON sin la marca, con la marca anidada o que no parsea no es un juego.
import { createHash } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import { scanGoldenCopy } from '../../../scripts/check-forbidden/golden-vectors.ts';
import type { RuleId } from '../../../scripts/check-forbidden/rules.ts';
import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const CLI = 'scripts/check-forbidden.ts';
const RULE = 'golden-vector-outside-golden';
const SET = JSON.stringify({ schemaVersion: 1, goldenSet: 'framing', version: 1, description: 'x', vectors: [] });
// Manifiesto de versiones que registra SET, para que el árbol de prueba solo rompa la regla de las copias.
const MANIFEST = {
  'tests/golden/golden.versions.json': JSON.stringify({
    sets: { framing: { 1: createHash('sha256').update('[]').digest('hex') } },
  }),
};

// Reglas que la revisión de vectores informa sobre un archivo.
function rulesFor(path: string, text: string): string[] {
  const found: string[] = [];
  scanGoldenCopy(path, text, (rule: RuleId, line: number) => {
    found.push(`${String(line)}:${rule}`);
  });
  return found;
}

afterEach(removeTrees);

describe('check:forbidden rejects golden vectors outside tests/golden/', () => {
  it.each([
    ['a copy next to a TS suite', 'tests/unit/lib/framing/framing.json'],
    ['a copy in the testdata of a Go driver', 'src/backend/drivers/go/internal/framing/testdata/framing.json'],
    ['a copy in a Java test resource', 'src/backend/drivers/jvm/core/src/test/resources/framing.json'],
    ['a copy in a sibling folder whose name starts like tests/golden', 'tests/golden-copy/framing.json'],
    ['a copy in scripts/', 'scripts/framing.json'],
  ])('%s', (_name, path) => {
    expect(rulesFor(path, SET)).toEqual([`1:${RULE}`]);
  });

  it('marks a set whatever its other keys are', () => {
    expect(rulesFor('tests/x.json', '{"goldenSet": null}')).toEqual([`1:${RULE}`]);
  });
});

describe('check:forbidden accepts what is not a copy of golden vectors', () => {
  it.each([
    ['a set inside tests/golden/', 'tests/golden/framing.json', SET],
    ['a set in a subfolder of tests/golden/', 'tests/golden/canonical/decimal.json', SET],
    ['a JSON without the marker', 'tests/fixtures/data.json', '{"vectors": []}'],
    ['the marker nested below the top level', 'tests/fixtures/data.json', '{"wrapper": {"goldenSet": "framing"}}'],
    ['the marker as a value', 'tests/fixtures/data.json', '{"name": "goldenSet"}'],
    ['a top-level array', 'tests/fixtures/data.json', '[{"goldenSet": "framing"}]'],
    ['a JSON with comments', 'tests/fixtures/tsconfig.json', '// goldenSet\n{"goldenSet": 1}'],
    ['an empty file', 'tests/fixtures/empty.json', ''],
  ])('%s', (_name, path, text) => {
    expect(rulesFor(path, text)).toEqual([]);
  });
});

describe('check:forbidden CLI with golden vectors', () => {
  it('fails on a copy and names the file', () => {
    const root = makeTree({
      ...MANIFEST,
      'tests/golden/framing.json': SET,
      'tests/unit/lib/framing/vectors.json': SET,
    });

    const result = runNode(CLI, ['--root', root]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`tests/unit/lib/framing/vectors.json:1: [${RULE}]`);
    expect(result.stderr).not.toContain('tests/golden/framing.json');
  });

  it('passes when the vectors live only in tests/golden/', () => {
    const root = makeTree({
      ...MANIFEST,
      'tests/golden/framing.json': SET,
      'tests/fixtures/data.json': '{"rows": []}',
    });

    const result = runNode(CLI, ['--root', root]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
