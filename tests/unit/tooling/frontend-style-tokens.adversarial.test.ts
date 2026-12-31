// Pruebas adversariales del control de estilos con tokens (010 T003, §27.2: «prohibidos colores o tamaños sueltos en
// componentes»). El verificador vive dentro de frontend-style-tokens.test.ts y no se exporta, así que esta prueba copia
// su parte de funciones (todo lo anterior al primer `describe(`) a un módulo temporal y la importa: ejercita el mismo
// código sin tocar el control. Si el archivo cambia de forma, la extracción falla con un error claro.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

type StyleProblems = (css: string, defined: ReadonlySet<string>) => string[];

const CONTROL = join(REPO_ROOT, 'tests/unit/tooling/frontend-style-tokens.test.ts');
const require = createRequire(import.meta.url);

let workDir = '';
let styleProblems: StyleProblems = () => {
  throw new Error('verificador sin cargar');
};
let defined: ReadonlySet<string> = new Set();

/**
 * Copia las funciones del control a un módulo temporal, con los imports en rutas absolutas, y lo importa.
 *
 * @returns El verificador y la carga de nombres del tema.
 * @throws {Error} Si el control ya no tiene la forma esperada.
 */
async function loadChecker(): Promise<{ check: StyleProblems; names: () => Promise<ReadonlySet<string>> }> {
  const source = readFileSync(CONTROL, 'utf8');
  const cut = source.indexOf("\ndescribe('");
  if (cut < 0 || !source.includes('function styleProblems(')) {
    throw new Error('el control cambió de forma: no se encontró styleProblems ni el primer describe');
  }
  const body = source
    .slice(0, cut)
    .replace("import { describe, expect, it } from 'vitest';\n", '')
    .replace("from 'typescript'", `from ${JSON.stringify(pathToFileURL(require.resolve('typescript')).href)}`)
    .replace(
      "from '../../../scripts/tooling/files.ts'",
      `from ${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'scripts/tooling/files.ts')).href)}`,
    )
    .replace(
      "from './fixture-tree.ts'",
      `from ${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'tests/unit/tooling/fixture-tree.ts')).href)}`,
    );
  workDir = mkdtempSync(join(tmpdir(), 'dbm-style-tokens-'));
  const target = join(workDir, 'checker.ts');
  writeFileSync(target, `${body}\nexport { styleProblems, themeNames };\n`);
  const loaded = (await import(pathToFileURL(target).href)) as {
    styleProblems: StyleProblems;
    themeNames: () => Promise<ReadonlySet<string>>;
  };
  return { check: loaded.styleProblems, names: loaded.themeNames };
}

beforeAll(async () => {
  const checker = await loadChecker();
  styleProblems = checker.check;
  defined = await checker.names();
});

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

describe('control de estilos con tokens (adversarial)', () => {
  it('control positivo: la copia del verificador rechaza lo que el control rechaza', () => {
    expect(styleProblems('.a { margin: 13px; }', defined)).not.toEqual([]);
    expect(styleProblems('.a { color: var(--dbm-color-text); }', defined)).toEqual([]);
  });

  // Evasiones: CSS con colores o tamaños sueltos que el control deja pasar.
  it.each<[string, string]>([
    // El lookbehind excluye «-» para no mirar dentro de nombres, y con eso deja pasar todo tamaño negativo.
    ['margen negativo', '.a { margin-inline-start: -13px; }'],
    ['desplazamiento negativo del contorno', '.a { outline-offset: -3px; }'],
    // Un color con nombre en una propiedad propia, leído después con var(): ni la propiedad ni el var() se revisan.
    ['color con nombre en una propiedad local', '.a { --tint: red; color: var(--tint); }'],
    // Propiedades que llevan color y no están en la lista de propiedades de color.
    ['degradado con colores con nombre', '.a { background-image: linear-gradient(red, blue); }'],
    ['regla de columnas', '.a { column-rule: thin solid red; }'],
    ['subrayado con color', '.a { text-decoration: underline wavy red; }'],
    ['sombra por filtro', '.a { filter: drop-shadow(0 0 red); }'],
    // Tamaños sueltos que no tienen unidad de la lista.
    ['tamaño de letra con palabra clave', '.a { font-size: large; }'],
    ['notación científica', '.a { padding: 1e1px; }'],
    ['unidad de ancho de ideograma', '.a { font-size: 2ic; }'],
    ['unidad de altura de mayúscula', '.a { margin: 3cap; }'],
  ])('rechaza: %s', (_name, css) => {
    expect(styleProblems(css, defined)).not.toEqual([]);
  });

  // Falsos positivos: CSS legítimo, con tokens, que la app va a escribir.
  it.each<[string, string]>([
    ['!important en un color con token', '.a { color: var(--dbm-color-text) !important; }'],
    [
      'fondo con token y palabras clave de posición',
      '.a { background: var(--dbm-color-background) no-repeat center; }',
    ],
    [
      'colores del sistema en modo de alto contraste',
      '@media (forced-colors: active) { .line { background-color: CanvasText; } }',
    ],
  ])('permite: %s', (_name, css) => {
    expect(styleProblems(css, defined)).toEqual([]);
  });

  it('aguanta: comentario sin cerrar, CSS vacío y texto de 1 MB sin cuelgue ni excepción', () => {
    expect(styleProblems('', defined)).toEqual([]);
    expect(() => styleProblems('.a { color: red; /* sin cerrar', defined)).not.toThrow();
    const big = '.a { color: var(--dbm-color-text); }\n'.repeat(30_000);
    expect(styleProblems(big, defined)).toEqual([]);
  });
});
