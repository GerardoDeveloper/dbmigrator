// Pruebas adversariales del control de estilos con tokens (010 T003, §27.2: «prohibidos colores o tamaños sueltos en
// componentes»). Importan el mismo verificador que el control (style-tokens.ts).
import { beforeAll, describe, expect, it } from 'vitest';

import { styleProblems, themeNames } from './style-tokens.ts';

let defined: ReadonlySet<string> = new Set();

beforeAll(async () => {
  defined = await themeNames();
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
