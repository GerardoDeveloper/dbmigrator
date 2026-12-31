// Lectura de los vectores dorados compartidos entre lenguajes (001 FR-028, T054). Toda suite de TS los lee con
// `readGoldenSet`, que solo abre archivos de tests/golden/ y valida el sobre común con Zod antes de entregarlo; la forma
// de `input` y `expected` la valida cada suite, porque la define su juego. No entra en el producto.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { z } from 'zod';

import { firstDuplicateKey } from './json-keys.ts';

/** Carpeta única de los vectores dorados. */
export const GOLDEN_DIR = resolve(import.meta.dirname, '../golden');

/** Archivo del esquema común, en JSON Schema 2020-12, para las suites de Go, Java y Rust. */
export const GOLDEN_SCHEMA_FILE = 'golden.schema.json';

/** Versión del esquema común que entiende este lector. */
export const GOLDEN_SCHEMA_VERSION = 1;

/** Manifiesto con la huella de cada versión publicada de cada juego; lo revisa check:forbidden. */
export const GOLDEN_MANIFEST_FILE = 'golden.versions.json';

// Nombre de un juego: minúsculas, dígitos y guiones sueltos. Sin barras ni puntos, así no sale de tests/golden/.
const SET_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
// Nombres de dispositivo de Windows que SET_NAME admite: ese archivo no se puede crear ni leer ahí (FR-003, §3.3).
const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/u;

/**
 * Indica si un texto puede ser el nombre de un juego.
 *
 * @param name - Nombre sin validar.
 * @returns `true` si cumple `SET_NAME` y no es un nombre de dispositivo de Windows.
 */
const isSetName = (name: string): boolean => SET_NAME.test(name) && !WINDOWS_DEVICE.test(name);

const vectorSchema = z.strictObject({ name: z.string().min(1), input: z.json(), expected: z.json() });

/** Sobre común de un juego de vectores; replica tests/golden/golden.schema.json. */
export const goldenSetSchema = z.strictObject({
  schemaVersion: z.literal(GOLDEN_SCHEMA_VERSION),
  goldenSet: z.string().refine(isSetName),
  version: z.int().min(1),
  description: z.string().min(1),
  vectors: z.array(vectorSchema).min(1),
});

/** Un juego de vectores ya validado. */
export type GoldenSet = z.infer<typeof goldenSetSchema>;

/**
 * Valida un juego leído de tests/golden/: el sobre, que su nombre coincida con el del archivo y que los nombres de los
 * vectores no se repitan.
 *
 * Complejidad: O(v); v = vectores del juego.
 *
 * @param name - Nombre del juego: el del archivo sin `.json`.
 * @param data - JSON ya parseado, sin validar.
 * @returns El juego validado.
 * @throws {Error} Si algo no cumple, con el motivo.
 */
export function parseGoldenSet(name: string, data: unknown): GoldenSet {
  const set = goldenSetSchema.parse(data);
  if (set.goldenSet !== name) {
    throw new Error(`tests/golden/${name}.json declara el juego «${set.goldenSet}»`);
  }
  const seen = new Set<string>();
  for (const vector of set.vectors) {
    if (seen.has(vector.name)) throw new Error(`tests/golden/${name}.json repite el vector «${vector.name}»`);
    seen.add(vector.name);
  }
  return set;
}

/**
 * Lee un juego de vectores de tests/golden/ y comprueba que tenga la versión que la suite espera: si un vector cambia,
 * su versión sube y cada suite que lo usa tiene que enterarse.
 *
 * @param name - Nombre del juego, sin `.json` ni carpetas.
 * @param version - Versión del juego contra la que se escribió la suite.
 * @returns El juego validado.
 * @throws {Error} Si el nombre no es válido, el archivo no existe, repite una clave en un objeto o no cumple el
 * esquema, o la versión es otra.
 */
export function readGoldenSet(name: string, version: number): GoldenSet {
  if (!isSetName(name)) throw new Error(`nombre de juego dorado inválido: «${name}»`);
  const text = readFileSync(join(GOLDEN_DIR, `${name}.json`), 'utf8');
  const data: unknown = JSON.parse(text);
  const duplicate = firstDuplicateKey(text);
  if (duplicate !== undefined) throw new Error(`tests/golden/${name}.json repite la clave «${duplicate}»`);
  const set = parseGoldenSet(name, data);
  if (set.version !== version) {
    throw new Error(
      `tests/golden/${name}.json está en la versión ${String(set.version)}; la suite espera ${String(version)}`,
    );
  }
  return set;
}
