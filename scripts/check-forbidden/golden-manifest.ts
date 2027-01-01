// Versiones de los vectores dorados (001 T054, FR-028: «un cambio en un vector exige cambiar su versión»).
// tests/golden/golden.versions.json guarda la huella sha256 de los vectores de cada versión publicada de cada juego, y
// es una historia que solo crece. El control falla si la huella de un juego no es la que el manifiesto tiene para su
// versión (un vector cambió y la versión no), si falta esa entrada o si el manifiesto nombra un juego que no existe.
// Es contra descuidos: reescribir una entrada vieja queda a la vista en el diff del manifiesto. La huella se calcula
// sobre `JSON.stringify(vectors)` del JSON ya parseado, así no depende del fin de línea con que Git extrae el archivo ni
// de la sangría; un cambio en `description` no exige subir la versión.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Report } from './types.ts';

const GOLDEN_DIR = 'tests/golden';
const MANIFEST_FILE = 'golden.versions.json';
const SCHEMA_FILE = 'golden.schema.json';
const JSON_SUFFIX = '.json';
const MANIFEST_PATH = `${GOLDEN_DIR}/${MANIFEST_FILE}`;

/** Identificador de cada regla de este control. */
type ManifestRule =
  'golden-version-unchanged' | 'golden-version-unregistered' | 'golden-manifest-stale' | 'golden-manifest-invalid';

const MESSAGES: Readonly<Record<ManifestRule, string>> = {
  'golden-version-unchanged':
    `los vectores cambiaron y la versión no (001 FR-028): subí \`version\` en el juego y agregá en ${MANIFEST_PATH} ` +
    'la entrada de la versión nueva con esta huella, sin tocar las anteriores',
  'golden-version-unregistered': `versión de juego sin huella en ${MANIFEST_PATH} (001 FR-028): agregá esta entrada`,
  'golden-manifest-stale': `${MANIFEST_PATH} nombra un juego que no existe en ${GOLDEN_DIR}/ (001 FR-028)`,
  'golden-manifest-invalid':
    `no se puede leer (001 FR-028): ${MANIFEST_PATH} es {"description": "…", "sets": {"<juego>": {"<versión>": ` +
    '"<sha256>"}}} y cada juego tiene `version` entera y `vectors`',
};

/** Huellas por juego y, dentro de cada uno, por versión. */
type Manifest = ReadonlyMap<string, ReadonlyMap<string, unknown>>;

/** Lo que comparte la revisión de cada juego. */
interface ManifestCheck {
  /** Ruta absoluta de tests/golden/. */
  readonly dir: string;
  /** Manifiesto leído. */
  readonly manifest: Manifest;
  /** Informador del control. */
  readonly hit: (file: string, rule: ManifestRule, detail?: string) => void;
}

/** Lo que el control necesita de un juego. */
interface SetFingerprint {
  readonly version: number;
  readonly fingerprint: string;
}

/**
 * Indica si un valor es un objeto JSON (no un arreglo).
 *
 * @param value - Valor parseado.
 * @returns `true` si es un objeto.
 */
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Parsea un JSON sin lanzar.
 *
 * @param absolutePath - Archivo a leer.
 * @returns El valor, o `undefined` si no es JSON válido.
 */
function readJson(absolutePath: string): unknown {
  try {
    const value: unknown = JSON.parse(readFileSync(absolutePath, 'utf8'));
    return value;
  } catch {
    // Un archivo roto se informa como ilegible; los demás controles de tests/golden/ dicen por qué.
    return undefined;
  }
}

/**
 * Lee el manifiesto.
 *
 * Complejidad: O(j·v); j = juegos, v = versiones registradas por juego.
 *
 * @param value - Manifiesto ya parseado, sin validar.
 * @returns Las huellas por juego y versión, o `undefined` si no tiene la forma esperada.
 */
function toManifest(value: unknown): Manifest | undefined {
  if (!isRecord(value)) return undefined;
  const { sets: entries } = value;
  if (!isRecord(entries)) return undefined;
  const sets = new Map<string, ReadonlyMap<string, unknown>>();
  for (const [name, versions] of Object.entries(entries)) {
    if (!isRecord(versions)) return undefined;
    sets.set(name, new Map(Object.entries(versions)));
  }
  return sets;
}

/**
 * Calcula la versión y la huella de los vectores de un juego.
 *
 * Complejidad: O(c); c = caracteres del juego.
 *
 * @param value - Juego ya parseado, sin validar.
 * @returns Versión y huella sha256 en hexadecimal, o `undefined` si no tiene `version` entera ni `vectors`.
 */
function fingerprintOf(value: unknown): SetFingerprint | undefined {
  if (!isRecord(value) || !Object.hasOwn(value, 'vectors')) return undefined;
  const { version, vectors } = value;
  if (typeof version !== 'number' || !Number.isSafeInteger(version)) return undefined;
  return { version, fingerprint: createHash('sha256').update(JSON.stringify(vectors)).digest('hex') };
}

/**
 * Lista los juegos: los `.json` de la raíz de tests/golden/ salvo el esquema y el manifiesto.
 *
 * Complejidad: O(a log a); a = archivos de tests/golden/.
 *
 * @param dir - Ruta absoluta de tests/golden/.
 * @returns Los nombres de los juegos, sin `.json`, ordenados.
 */
function setNames(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(JSON_SUFFIX))
    .map((entry) => entry.name)
    .filter((name) => name !== SCHEMA_FILE && name !== MANIFEST_FILE)
    .map((name) => name.slice(0, -JSON_SUFFIX.length))
    .sort();
}

/**
 * Arma el informador del control.
 *
 * @param report - Destino de las violaciones.
 * @returns Informa una regla rota en la línea 1 de un archivo, con un detalle opcional.
 */
function reporter(report: Report): ManifestCheck['hit'] {
  return (file, rule, detail) => {
    const message = detail === undefined ? MESSAGES[rule] : `${MESSAGES[rule]}: ${detail}`;
    report({ file, line: 1, rule, message });
  };
}

/**
 * Compara un juego con su entrada del manifiesto y informa la primera regla rota.
 *
 * Porqué: FR-028 pide que un cambio de vector venga con una versión nueva. Una versión sin huella en el manifiesto, o
 * con una huella distinta, es justamente el descuido que este control atrapa.
 *
 * Efectos: lee el archivo del juego. Complejidad: O(c); c = caracteres del juego.
 *
 * @param name - Nombre del juego, sin `.json`.
 * @param check - Carpeta de `tests/golden/`, manifiesto leído e informador.
 */
function checkSet(name: string, { dir, manifest, hit }: ManifestCheck): void {
  const file = `${GOLDEN_DIR}/${name}${JSON_SUFFIX}`;
  const current = fingerprintOf(readJson(join(dir, `${name}${JSON_SUFFIX}`)));
  if (current === undefined) {
    hit(file, 'golden-manifest-invalid');
    return;
  }
  const version = String(current.version);
  const entry = `"${name}": {"${version}": "${current.fingerprint}"}`;
  const registered = manifest.get(name)?.get(version);
  if (registered === undefined) hit(file, 'golden-version-unregistered', entry);
  else if (registered !== current.fingerprint) hit(file, 'golden-version-unchanged', current.fingerprint);
}

/**
 * Revisa que cada juego de tests/golden/ tenga, para su versión, la huella que registra el manifiesto, y que el
 * manifiesto no nombre juegos que no existen. Sin tests/golden/ no hay nada que revisar.
 *
 * Porqué: el manifiesto solo crece. Si alguien reescribe una huella vieja para que pase el control, el cambio queda a
 * la vista en el diff; este control no lo impide, solo lo vuelve visible.
 *
 * Errores: un manifiesto ilegible o con otra forma informa `golden-manifest-invalid` y corta la revisión de los juegos.
 *
 * Efectos: lee tests/golden/. Complejidad: O(C + a log a); C = caracteres de todos los juegos y del manifiesto, a =
 * archivos de tests/golden/.
 *
 * @param root - Raíz absoluta del repositorio.
 * @param report - Destino de las violaciones.
 */
export function checkGoldenManifest(root: string, report: Report): void {
  const dir = join(root, GOLDEN_DIR);
  if (!existsSync(dir)) return;
  const hit = reporter(report);
  const names = setNames(dir);
  const manifestPath = join(dir, MANIFEST_FILE);
  const manifest: Manifest | undefined = existsSync(manifestPath)
    ? toManifest(readJson(manifestPath))
    : new Map<string, ReadonlyMap<string, unknown>>();
  if (manifest === undefined) {
    hit(MANIFEST_PATH, 'golden-manifest-invalid');
    return;
  }
  for (const name of names) checkSet(name, { dir, manifest, hit });
  const existing = new Set(names);
  for (const name of manifest.keys()) {
    if (!existing.has(name)) hit(MANIFEST_PATH, 'golden-manifest-stale', `«${name}»`);
  }
}
