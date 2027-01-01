// Carpeta de vectores dorados (001 T054, FR-028): cada JSON de tests/golden/ cumple el sobre común, se llama como su
// juego y no repite nombres de vectores; el esquema JSON que leen Go, Java y Rust dice lo mismo que el sobre de Zod; y
// el lector de TS solo abre tests/golden/ y exige la versión que la suite espera.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  GOLDEN_DIR,
  GOLDEN_MANIFEST_FILE,
  GOLDEN_SCHEMA_FILE,
  GOLDEN_SCHEMA_VERSION,
  goldenSetSchema,
  parseGoldenSet,
  readGoldenSet,
} from '../../support/golden.ts';

const JSON_SUFFIX = '.json';

function readJson(file: string): unknown {
  const value: unknown = JSON.parse(readFileSync(join(GOLDEN_DIR, file), 'utf8'));
  return value;
}

const setFiles = readdirSync(GOLDEN_DIR, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith(JSON_SUFFIX) && file !== GOLDEN_SCHEMA_FILE && file !== GOLDEN_MANIFEST_FILE)
  .sort();

// Lo que el esquema JSON declara del sobre y de cada vector; Zod lo valida, así la prueba no confía en una conversión.
const jsonSchemaFile = z.object({
  required: z.array(z.string()),
  properties: z
    .object({
      schemaVersion: z.object({ const: z.unknown() }),
      vectors: z.object({
        items: z.object({ properties: z.record(z.string(), z.unknown()), required: z.array(z.string()) }),
      }),
    })
    .catchall(z.unknown()),
});

const jsonSchema = jsonSchemaFile.parse(readJson(GOLDEN_SCHEMA_FILE));

const VALID = { schemaVersion: 1, goldenSet: 'demo', version: 2, description: 'd', vectors: [] as unknown[] };
const vector = (name: string): unknown => ({ name, input: {}, expected: null });

describe('tests/golden/', () => {
  it('has at least one set', () => {
    expect(setFiles.length).toBeGreaterThan(0);
  });

  it.each(setFiles)('%s follows the common envelope and is named after its set', (file) => {
    const set = parseGoldenSet(file.slice(0, -JSON_SUFFIX.length), readJson(file));

    expect(set.schemaVersion).toBe(GOLDEN_SCHEMA_VERSION);
  });

  it('describes in JSON Schema the same envelope that Zod validates', () => {
    const zodKeys = Object.keys(goldenSetSchema.shape).sort();

    const items = jsonSchema.properties.vectors.items;

    expect(Object.keys(jsonSchema.properties).sort()).toEqual(zodKeys);
    expect([...jsonSchema.required].sort()).toEqual(zodKeys);
    expect(jsonSchema.properties.schemaVersion.const).toBe(GOLDEN_SCHEMA_VERSION);
    expect(Object.keys(items.properties).sort()).toEqual(['expected', 'input', 'name']);
    expect([...items.required].sort()).toEqual(['expected', 'input', 'name']);
  });
});

describe('parseGoldenSet', () => {
  it('accepts a valid set', () => {
    expect(parseGoldenSet('demo', { ...VALID, vectors: [vector('a'), vector('b')] }).version).toBe(2);
  });

  it.each([
    ['another schema version', { ...VALID, schemaVersion: 2, vectors: [vector('a')] }],
    ['no vectors', VALID],
    ['an unknown key', { ...VALID, vectors: [vector('a')], extra: true }],
    ['a vector without expected', { ...VALID, vectors: [{ name: 'a', input: {} }] }],
    ['a version below 1', { ...VALID, version: 0, vectors: [vector('a')] }],
    ['a fractional version', { ...VALID, version: 1.5, vectors: [vector('a')] }],
  ])('rejects %s', (_name, data) => {
    expect(() => parseGoldenSet('demo', data)).toThrow();
  });

  it('rejects a set named differently from its file', () => {
    expect(() => parseGoldenSet('other', { ...VALID, vectors: [vector('a')] })).toThrow(/declara el juego/u);
  });

  it('rejects a repeated vector name', () => {
    expect(() => parseGoldenSet('demo', { ...VALID, vectors: [vector('a'), vector('a')] })).toThrow(/repite/u);
  });
});

describe('readGoldenSet', () => {
  it.each(['../golden/framing', 'framing.json', 'sub/framing', '', 'Framing', '/etc/passwd'])(
    'refuses the name %j, which could leave tests/golden/',
    (name) => {
      expect(() => readGoldenSet(name, 1)).toThrow(/nombre de juego dorado inválido/u);
    },
  );

  it('refuses a set whose version is not the one the suite expects', () => {
    expect(() => readGoldenSet('framing', 2)).toThrow(/la suite espera 2/u);
  });

  it('fails on a set that does not exist', () => {
    expect(() => readGoldenSet('missing-set', 1)).toThrow();
  });
});
