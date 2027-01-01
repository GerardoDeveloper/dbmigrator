// check:forbidden y las versiones de los vectores dorados (001 T054, FR-028: «un cambio en un vector exige cambiar su
// versión»): cada juego de tests/golden/ tiene en golden.versions.json la huella de sus vectores para su versión. Un
// vector que cambia sin subir la versión, una versión sin entrada o una entrada de un juego que no existe fallan, y la
// huella no depende del fin de línea ni de la sangría.
import { createHash } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import { checkGoldenManifest } from '../../../scripts/check-forbidden/golden-manifest.ts';
import type { Violation } from '../../../scripts/check-forbidden/types.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const MANIFEST = 'tests/golden/golden.versions.json';
const SET_FILE = 'tests/golden/demo.json';
const VECTORS = [{ name: 'a', input: 1, expected: 2 }];

const fingerprint = (vectors: unknown): string => createHash('sha256').update(JSON.stringify(vectors)).digest('hex');
const setText = (version: number, vectors: unknown = VECTORS): string =>
  JSON.stringify({ schemaVersion: 1, goldenSet: 'demo', version, description: 'd', vectors }, null, 2);
const manifestText = (sets: unknown): string => JSON.stringify({ description: 'm', sets });

function violationsIn(files: Readonly<Record<string, string>>): Violation[] {
  const found: Violation[] = [];
  checkGoldenManifest(makeTree(files), (violation) => {
    found.push(violation);
  });
  return found;
}

const where = (found: readonly Violation[]): string[] => found.map((v) => `${v.file}:${v.rule}`);

afterEach(removeTrees);

describe('check:forbidden accepts golden sets registered at their version', () => {
  it('passes when the fingerprint matches', () => {
    expect(
      violationsIn({ [SET_FILE]: setText(1), [MANIFEST]: manifestText({ demo: { 1: fingerprint(VECTORS) } }) }),
    ).toEqual([]);
  });

  it('keeps the older versions as history', () => {
    const sets = { demo: { 1: fingerprint([]), 2: fingerprint(VECTORS) } };

    expect(violationsIn({ [SET_FILE]: setText(2), [MANIFEST]: manifestText(sets) })).toEqual([]);
  });

  it('gives the same fingerprint with CRLF line ends and another indentation', () => {
    const text = JSON.stringify(JSON.parse(setText(1)), null, 4).replaceAll('\n', '\r\n');

    expect(violationsIn({ [SET_FILE]: text, [MANIFEST]: manifestText({ demo: { 1: fingerprint(VECTORS) } }) })).toEqual(
      [],
    );
  });

  it('ignores the schema and the manifest, and a repository without tests/golden/', () => {
    expect(violationsIn({ 'tests/golden/golden.schema.json': '{}', [MANIFEST]: manifestText({}) })).toEqual([]);
    expect(violationsIn({ 'tests/x.json': '{}' })).toEqual([]);
  });

  it('passes on the real tests/golden/', () => {
    const found: Violation[] = [];
    checkGoldenManifest(REPO_ROOT, (violation) => {
      found.push(violation);
    });

    expect(found).toEqual([]);
  });
});

describe('check:forbidden rejects golden sets whose version does not match', () => {
  it('fails when a vector changed and the version did not, and says what to do', () => {
    const changed = [{ name: 'a', input: 1, expected: 3 }];
    const found = violationsIn({
      [SET_FILE]: setText(1, changed),
      [MANIFEST]: manifestText({ demo: { 1: fingerprint(VECTORS) } }),
    });

    expect(where(found)).toEqual([`${SET_FILE}:golden-version-unchanged`]);
    expect(found[0]?.message).toContain('subí `version`');
    expect(found[0]?.message).toContain(fingerprint(changed));
  });

  it('fails when the version has no entry, and prints the entry to add', () => {
    const found = violationsIn({ [SET_FILE]: setText(2), [MANIFEST]: manifestText({ demo: { 1: fingerprint([]) } }) });

    expect(where(found)).toEqual([`${SET_FILE}:golden-version-unregistered`]);
    expect(found[0]?.message).toContain(`"demo": {"2": "${fingerprint(VECTORS)}"}`);
  });

  it('fails when there is no manifest', () => {
    expect(where(violationsIn({ [SET_FILE]: setText(1) }))).toEqual([`${SET_FILE}:golden-version-unregistered`]);
  });

  it('fails when the manifest names a set that does not exist', () => {
    const sets = { demo: { 1: fingerprint(VECTORS) }, gone: { 1: fingerprint([]) } };

    const found = violationsIn({ [SET_FILE]: setText(1), [MANIFEST]: manifestText(sets) });

    expect(where(found)).toEqual([`${MANIFEST}:golden-manifest-stale`]);
    expect(found[0]?.message).toContain('«gone»');
  });

  it.each([
    ['a manifest that is not JSON', MANIFEST, '{'],
    ['a manifest whose sets is an array', MANIFEST, '{"sets": []}'],
    ['a manifest whose versions are not an object', MANIFEST, '{"sets": {"demo": "x"}}'],
  ])('fails on %s', (_name, file, text) => {
    expect(where(violationsIn({ [SET_FILE]: setText(1), [file]: text }))).toEqual([
      `${MANIFEST}:golden-manifest-invalid`,
    ]);
  });

  it.each([
    ['a set without vectors', '{"version": 1}'],
    ['a set with a fractional version', JSON.stringify({ version: 1.5, vectors: [] })],
    ['a set that is not JSON', '{'],
  ])('fails on %s', (_name, text) => {
    const found = violationsIn({ [SET_FILE]: text, [MANIFEST]: manifestText({ demo: { 1: fingerprint([]) } }) });

    expect(where(found)).toEqual([`${SET_FILE}:golden-manifest-invalid`]);
  });
});

describe('check:forbidden CLI with golden versions', () => {
  it('exits with 1 and names the set whose vectors changed', () => {
    const root = makeTree({ [SET_FILE]: setText(1), [MANIFEST]: manifestText({ demo: { 1: fingerprint([]) } }) });

    const result = runNode('scripts/check-forbidden.ts', ['--root', root]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${SET_FILE}:1: [golden-version-unchanged]`);
  });
});
