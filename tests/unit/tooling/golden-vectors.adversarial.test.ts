// Pruebas adversariales de los vectores dorados (001 T054, FR-028, FR-003): el esquema JSON que leen Go, Java y Rust
// tiene que aceptar y rechazar los mismos valores que el sobre de Zod, no solo declarar las mismas claves; un nombre de
// juego tiene que poder ser un archivo en Windows; un archivo con claves repetidas significa cosas distintas según el
// parser de cada lenguaje; y el control de copias no se tiene que perder una copia guardada con BOM.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { scanGoldenCopy } from '../../../scripts/check-forbidden/golden-vectors.ts';
import type { RuleId } from '../../../scripts/check-forbidden/rules.ts';
import {
  GOLDEN_DIR,
  GOLDEN_SCHEMA_FILE,
  goldenSetSchema,
  parseGoldenSet,
  readGoldenSet,
} from '../../support/golden.ts';

// Contenido de juegos que no existen en el repositorio: el lector los recibe como si estuvieran en tests/golden/.
const FAKE_SETS: Readonly<Record<string, string>> = {
  // Una resolución de conflicto que dejó las dos versiones: JSON.parse se queda con la última, serde_json (Rust) falla
  // con «duplicate field» y otros parsers se quedan con la primera.
  'dup-version.json':
    '{"schemaVersion":1,"goldenSet":"dup-version","version":2,"description":"d",' +
    '"vectors":[{"name":"a","input":1,"expected":2}],"version":1}',
  'dup-expected.json':
    '{"schemaVersion":1,"goldenSet":"dup-expected","version":1,"description":"d",' +
    '"vectors":[{"name":"a","input":1,"expected":2,"expected":3}]}',
};

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const readFake = (path: unknown, options?: unknown): unknown => {
    const name = typeof path === 'string' ? path.split(/[/\\]/u).at(-1) : undefined;
    const fake = name === undefined ? undefined : FAKE_SETS[name];
    return fake ?? (actual.readFileSync as (p: unknown, o?: unknown) => unknown)(path, options);
  };
  return { ...actual, readFileSync: readFake, default: { ...actual, readFileSync: readFake } };
});

// Oráculo mínimo de JSON Schema 2020-12 para las palabras que usa golden.schema.json, escrito según la especificación
// (no según Zod): `integer` es cualquier número sin parte fraccionaria, `minLength` cuenta puntos de código y `pattern`
// es una expresión ECMA-262 sin anclar, y `not` invierte el veredicto de su subesquema. Una palabra que no conoce hace
// fallar la prueba: si no, el esquema podría sumar una restricción que nadie compara con Zod.
interface Schema {
  readonly type?: unknown;
  readonly const?: unknown;
  readonly minLength?: unknown;
  readonly pattern?: unknown;
  readonly minimum?: unknown;
  readonly maximum?: unknown;
  readonly minItems?: unknown;
  readonly properties?: unknown;
  readonly required?: unknown;
  readonly additionalProperties?: unknown;
  readonly items?: unknown;
  readonly not?: unknown;
}

// Palabras de validación que el oráculo implementa, más las anotaciones, que no validan nada.
const VALIDATION_KEYWORDS = new Set([
  'type',
  'const',
  'minLength',
  'pattern',
  'minimum',
  'maximum',
  'minItems',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'not',
]);
const ANNOTATION_KEYWORDS = new Set(['$schema', '$id', 'title', 'description']);

// Recorre todos los subesquemas, no solo los que visita un valor: una palabra desconocida en una propiedad que ningún
// caso trae también se detecta.
function assertKnownKeywords(schema: unknown, at: string): void {
  if (!isRecord(schema)) throw new Error(`subesquema que no es un objeto en ${at}`);
  for (const key of Object.keys(schema)) {
    if (!VALIDATION_KEYWORDS.has(key) && !ANNOTATION_KEYWORDS.has(key)) {
      throw new Error(`palabra no soportada por el oráculo en ${at}: ${key}`);
    }
  }
  if (isRecord(schema['properties'])) {
    for (const [key, child] of Object.entries(schema['properties']))
      assertKnownKeywords(child, `${at}/properties/${key}`);
  }
  if ('items' in schema) assertKnownKeywords(schema['items'], `${at}/items`);
  if ('not' in schema) assertKnownKeywords(schema['not'], `${at}/not`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function typeMatches(type: unknown, value: unknown): boolean {
  if (type === undefined) return true;
  if (type === 'object') return isRecord(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'string') return typeof value === 'string';
  if (type === 'integer') return typeof value === 'number' && Number.isInteger(value);
  throw new Error(`tipo no soportado por el oráculo: ${JSON.stringify(type)}`);
}

function stringValid(schema: Schema, value: string): boolean {
  if (typeof schema.minLength === 'number' && Array.from(value).length < schema.minLength) return false;
  return typeof schema.pattern !== 'string' || new RegExp(schema.pattern, 'u').test(value);
}

function numberValid(schema: Schema, value: number): boolean {
  if (typeof schema.minimum === 'number' && value < schema.minimum) return false;
  return typeof schema.maximum !== 'number' || value <= schema.maximum;
}

function scalarValid(schema: Schema, value: unknown): boolean {
  if ('const' in schema && schema.const !== value) return false;
  if (typeof value === 'string') return stringValid(schema, value);
  if (typeof value === 'number') return numberValid(schema, value);
  return !Array.isArray(value) || typeof schema.minItems !== 'number' || value.length >= schema.minItems;
}

function objectValid(schema: Schema, value: Record<string, unknown>): boolean {
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  if (!required.every((key) => typeof key === 'string' && Object.hasOwn(value, key))) return false;
  return Object.keys(value).every((key) => {
    const child = Object.hasOwn(properties, key) ? properties[key] : undefined;
    if (child === undefined) return schema.additionalProperties !== false;
    return schemaValid(child as Schema, value[key]);
  });
}

function schemaValid(schema: Schema, value: unknown): boolean {
  if (!typeMatches(schema.type, value) || !scalarValid(schema, value)) return false;
  if (isRecord(schema.not) && schemaValid(schema.not, value)) return false;
  if (isRecord(value) && !objectValid(schema, value)) return false;
  if (Array.isArray(value) && isRecord(schema.items)) {
    const items = schema.items;
    return value.every((item) => schemaValid(items, item));
  }
  return true;
}

const jsonSchema = JSON.parse(readFileSync(join(GOLDEN_DIR, GOLDEN_SCHEMA_FILE), 'utf8')) as Schema;
assertKnownKeywords(jsonSchema, '#');

const ENVELOPE = { schemaVersion: 1, goldenSet: 'demo', version: 1, description: 'd' };
const VECTOR = { name: 'a', input: { x: 1 }, expected: null };
const withSet = (patch: Readonly<Record<string, unknown>>): unknown => ({ ...ENVELOPE, vectors: [VECTOR], ...patch });
const withVector = (patch: Readonly<Record<string, unknown>>): unknown =>
  withSet({ vectors: [{ ...VECTOR, ...patch }] });

// [descripción, valor ya parseado]
const SAME_VERDICT: readonly (readonly [string, unknown])[] = [
  ['a valid set', withSet({})],
  ['version 2^53, an integer that a double still represents', withSet({ version: 2 ** 53 })],
  ['version Infinity, what JSON.parse gives for 1e400', withSet({ version: Number.POSITIVE_INFINITY })],
  ['version -0', withSet({ version: -0 })],
  ['version as a string', withSet({ version: '1' })],
  ['schemaVersion 1.0, the same number', withSet({ schemaVersion: 1.0 })],
  ['a set name with a double hyphen', withSet({ goldenSet: 'a--b' })],
  ['a set name with a non-ASCII letter', withSet({ goldenSet: 'año' })],
  ['a set name with a trailing newline', withSet({ goldenSet: 'demo\n' })],
  ['a set named con', withSet({ goldenSet: 'con' })],
  ['a description of one space', withSet({ description: ' ' })],
  ['an empty description', withSet({ description: '' })],
  ['a description that is a single emoji', withSet({ description: '😀' })],
  ['vectors that is an object', withSet({ vectors: { a: VECTOR } })],
  ['a null input', withVector({ input: null })],
  ['an array as expected', withVector({ expected: [1, 'x', null] })],
  ['an empty vector name', withVector({ name: '' })],
  ['a vector name of a lone surrogate', withVector({ name: '\ud800' })],
  ['an extra key in a vector', withVector({ note: 'x' })],
  ['an own __proto__ key, as JSON.parse creates it', JSON.parse('{"__proto__":1,"schemaVersion":1}') as unknown],
  [
    'an own __proto__ key in a full set',
    JSON.parse(
      '{"__proto__":{},"schemaVersion":1,"goldenSet":"demo","version":1,"description":"d",' +
        '"vectors":[{"name":"a","input":1,"expected":2}]}',
    ) as unknown,
  ],
];

describe('golden.schema.json and the Zod envelope', () => {
  it.each(SAME_VERDICT)('give the same verdict for %s', (_name, value) => {
    expect(goldenSetSchema.safeParse(value).success).toBe(schemaValid(jsonSchema, value));
  });
});

// Nombres de dispositivo de Windows que SET_NAME acepta: tests/golden/<nombre>.json no se puede crear ni leer en
// Windows (CON lee la consola, NUL da vacío), aunque las suites corren también ahí (FR-003, §3.3).
const WINDOWS_DEVICES = ['con', 'nul', 'aux', 'com1', 'lpt9'];

describe('golden set names on Windows', () => {
  it.each(WINDOWS_DEVICES)('readGoldenSet refuses the device name %j', (name) => {
    expect(() => readGoldenSet(name, 1)).toThrow(/nombre de juego dorado inválido/u);
  });

  it.each(WINDOWS_DEVICES)('parseGoldenSet refuses a set named %j', (name) => {
    expect(() => parseGoldenSet(name, withSet({ goldenSet: name }))).toThrow();
  });
});

describe('golden sets with repeated keys', () => {
  it('refuses a set whose version appears twice', () => {
    expect(() => readGoldenSet('dup-version', 1)).toThrow();
  });

  it('refuses a vector whose expected appears twice', () => {
    expect(() => readGoldenSet('dup-expected', 1)).toThrow();
  });

  it('still reads the real sets through the same reader', () => {
    expect(readGoldenSet('framing', 1).goldenSet).toBe('framing');
  });
});

const SET = JSON.stringify(withSet({ goldenSet: 'framing' }));

function rulesFor(path: string, text: string): string[] {
  const found: string[] = [];
  scanGoldenCopy(path, text, (rule: RuleId, line: number) => {
    found.push(`${String(line)}:${rule}`);
  });
  return found;
}

describe('check:forbidden golden copies saved by other editors', () => {
  // Defecto: readFileSync con 'utf8' deja el BOM y JSON.parse lo rechaza, así que la copia pasa como «no es JSON».
  it('marks a copy saved with a UTF-8 BOM, as Windows PowerShell 5 writes it', () => {
    expect(rulesFor('src/backend/drivers/go/internal/framing/testdata/framing.json', `\ufeff${SET}`)).toEqual([
      '1:golden-vector-outside-golden',
    ]);
  });

  it('marks a copy with CRLF line ends and indentation', () => {
    const text = JSON.stringify(JSON.parse(SET), null, 2).replaceAll('\n', '\r\n');

    expect(rulesFor('tests/unit/x/framing.json', text)).toEqual(['1:golden-vector-outside-golden']);
  });

  it('marks a copy with a repeated key', () => {
    expect(rulesFor('tests/unit/x/framing.json', '{"goldenSet":"framing","goldenSet":"framing"}')).toEqual([
      '1:golden-vector-outside-golden',
    ]);
  });

  it('does not mark a real JSON with comments that mentions the marker, like a tsconfig', () => {
    const tsconfig = '{\n  // goldenSet: no aplica\n  "compilerOptions": { "strict": true },\n}\n';

    expect(rulesFor('tsconfig.json', tsconfig)).toEqual([]);
  });

  it('does not mark a package.json or a lock file', () => {
    expect(rulesFor('package.json', '{"name":"x","scripts":{"golden":"vitest"}}')).toEqual([]);
    expect(rulesFor('package-lock.json', '{"lockfileVersion":3,"packages":{}}')).toEqual([]);
  });
});
