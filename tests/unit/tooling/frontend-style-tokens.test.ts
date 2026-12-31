// Estilos del renderer solo con tokens (010 T003, §27.2: «prohibidos colores o tamaños sueltos en componentes»): los
// `styles` de cada @Component de src/frontend y sus hojas .css/.scss no escriben colores ni longitudes sueltas, y toda
// propiedad `--dbm-*` o `--mat-sys-*` que leen la define el tema (`themeProperties()` de app/theme.ts). Un nombre mal
// escrito (`--dbm-space-5`, que la escala no tiene) deja el valor vacío sin ningún error en el navegador.
// El verificador vive en style-tokens.ts, que también importa la prueba adversarial.
import { describe, expect, it } from 'vitest';

import { frontendStyles, styleProblems, themeNames } from './style-tokens.ts';

describe('estilos del renderer: solo tokens del tema (§27.2)', () => {
  it('ningún componente ni hoja de estilos usa colores o tamaños sueltos ni propiedades que el tema no define', async () => {
    const defined = await themeNames();
    const styles = frontendStyles();
    const problems = styles.flatMap(([file, css]) =>
      styleProblems(css, defined).map((problem) => `${file}: ${problem}`),
    );

    // Control positivo: el recorrido encontró los estilos de los componentes y de styles.css.
    const files = new Set(styles.map(([file]) => file));
    expect(files).toContain('src/frontend/styles.css');
    expect(files).toContain('src/frontend/shared-ui/atoms/button/button.ts');
    expect(files).toContain('src/frontend/shared-ui/templates/app-shell/app-shell.ts');
    expect(problems).toEqual([]);
  });

  it('el tema define las propiedades que se leen de verdad (control del conjunto)', async () => {
    const defined = await themeNames();

    for (const name of ['--dbm-color-text', '--dbm-space-4', '--dbm-radius', '--mat-sys-body-medium']) {
      expect(defined).toContain(name);
    }
    expect(defined).not.toContain('--dbm-space-5');
  });

  it.each<[string, string]>([
    ['hexadecimal', '.a { color: #fff; }'],
    ['rgb', '.a { background: rgb(0 0 0 / 50%); }'],
    ['light-dark fuera del tema', '.a { color: light-dark(white, black); }'],
    ['color con nombre', '.a { background-color: gray; }'],
    ['color con nombre en un borde', '.a { border-inline-start: thin solid red; }'],
    ['color con nombre como respaldo de var()', '.a { color: var(--dbm-color-text, black); }'],
    ['tamaño en px', '.a { margin: 13px; }'],
    ['tamaño en rem', '.a { font-size: 0.9rem; }'],
    ['1px fuera de la caja oculta', '.a { border: 1px solid var(--dbm-color-border); }'],
    ['paso de espaciado que no existe', '.a { gap: var(--dbm-space-5); }'],
    ['rol de color mal escrito', '.a { color: var(--dbm-color-txt); }'],
    ['propiedad de Material que no existe', '.a { font: var(--mat-sys-body-huge); }'],
    ['estilo que no es un literal', '/* no literal */ color: estilos;'],
    ['color de sistema fuera de colores forzados', '.a { color: CanvasText; }'],
    [
      'colores forzados no siguen después de su bloque',
      '@media (forced-colors: active) { .a { color: CanvasText; } } .b { background-color: Canvas; }',
    ],
    ['ancho con nombre fuera de un borde', '.a { font-size: medium; }'],
    ['función de color en una propiedad propia', '.a { --tint: hsl(0 0% 0%); }'],
    ['color con nombre en un respaldo anidado', '.a { color: var(--dbm-color-text, var(--dbm-color-border, red)); }'],
    ['tamaño suelto dentro de un calc() de respaldo', '.a { gap: var(--dbm-space-2, calc(2 * 13px)); }'],
    ['var() en mayúsculas con color de respaldo', '.a { color: VAR(--dbm-color-text, red); }'],
  ])('rechaza: %s', async (_name, css) => {
    expect(styleProblems(css, await themeNames())).not.toEqual([]);
  });

  it.each<[string, string]>([
    ['tokens y palabras clave', '.a { border: thin solid var(--dbm-color-border); color: var(--dbm-color-text); }'],
    ['cero y porcentajes', '.a { margin: 0; inline-size: 60%; inset-block-start: 0px; }'],
    ['caja oculta de 1 px', '.a { position: absolute; inline-size: 1px; block-size: 1px; clip-path: inset(50%); }'],
    ['alto de la ventana', ':host { min-block-size: 100dvh; }'],
    ['calc con tokens', '.a { max-inline-size: calc(100% - 2 * var(--dbm-space-2)); }'],
    [
      'animación y media',
      '@media (prefers-reduced-motion: no-preference) { .a { animation: p 1.5s ease-in-out infinite; } }',
    ],
    ['propiedad propia de Material con token', '.a { --mat-button-filled-container-shape: var(--dbm-radius); }'],
    ['selector con pseudoclase', '.a:last-child:not(:first-child) { color: currentColor; }'],
    ['comentario con un color', '/* antes era #fff y 13px */ .a { color: var(--dbm-color-text); }'],
    ['cadena con # y números', ".a::before { content: '#1 de 13px'; }"],
    ['respaldo con calc() y tokens', '.a { gap: var(--dbm-space-2, calc(var(--dbm-space-1) * 2)); }'],
    [
      'borde con color de sistema en colores forzados',
      '@media (forced-colors: active) { .a { border: thin solid CanvasText; } }',
    ],
  ])('permite: %s', async (_name, css) => {
    expect(styleProblems(css, await themeNames())).toEqual([]);
  });
});
