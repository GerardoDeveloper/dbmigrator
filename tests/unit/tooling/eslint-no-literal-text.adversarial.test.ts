// Pruebas adversariales de dbm/no-literal-text (010 T001, FR-003, NC-001.6; L-010, L-014): textos visibles que un
// componente real podría escribir por descuido y que la regla tiene que marcar, idiomas normales de Angular y Material
// que no tiene que marcar, plantillas rotas que tienen que dar un aviso claro sin tirar ESLint, y el costo del lint con
// plantillas grandes (contado en textos informados, nunca con el reloj).
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const FILE = 'src/frontend/features/connections/pages/connections-page.ts';
const HTML = 'src/frontend/features/connections/pages/connections-page.html';
const RULE = 'dbm/no-literal-text';
const CORE = "import { ChangeDetectionStrategy, Component } from '@angular/core';\n";

interface Linted {
  readonly fatal: string[];
  readonly rule: string[];
}

async function lint(code: string, file = FILE): Promise<Linted> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  const messages = result?.messages ?? [];
  return {
    fatal: messages.filter((m) => m.fatal === true).map((m) => m.message),
    rule: messages.filter((m) => m.ruleId === RULE).map((m) => m.message),
  };
}

const component = (template: string, extra = ''): string =>
  `${CORE}\n@Component({\n  selector: 'dbm-x',\n  changeDetection: ChangeDetectionStrategy.OnPush,\n${extra}` +
  `  template: \`${template}\`,\n})\nexport class X {}\n`;

describe('T001 adversarial: visible text the rule must still catch', () => {
  // Bloques de control de flujo: cada sub-bloque muestra su propio texto.
  it.each([
    ['@else if and @else', '@if (a) { {{ x }} } @else if (b) { Cargando } @else { Error }', 2],
    ['@switch @case and @default', `@switch (k) { @case ('a') { Uno } @default { Ninguno } }`, 2],
    [
      '@defer with @placeholder, @loading and @error',
      '@defer (on viewport) { <dbm-x /> } @placeholder { Espere } @loading { Cargando } @error { Falló }',
      3,
    ],
    [
      'an <option> and an <optgroup label>',
      '<select><optgroup label="Motores"><option>Oracle</option></optgroup></select>',
      2,
    ],
    ['an svg <title>', '<svg role="img"><title>Progreso</title></svg>', 1],
    [
      'an aria-placeholder and an aria-roledescription',
      '<div aria-placeholder="Buscar" aria-roledescription="lista"></div>',
      2,
    ],
  ])('rejects %s', async (_case, template, count) => {
    const { fatal, rule } = await lint(component(template));
    expect(fatal).toEqual([]);
    expect(rule).toHaveLength(count);
  });

  // Un botón de formulario muestra su `value` como rótulo: es texto visible (FR-003).
  it('rejects the visible value of an input type=submit or type=button', async () => {
    const { rule } = await lint(
      component('<input type="submit" value="Guardar" /><input type="button" value="Cancelar" />'),
    );
    expect(rule).toHaveLength(2);
  });

  // Enlazar el contenido como propiedad del DOM muestra el texto igual que un nodo de texto.
  it.each([
    ['[textContent]', `<span [textContent]="'Conectado'"></span>`],
    ['[innerText]', `<span [innerText]="'Conectado'"></span>`],
    ['[innerHTML]', `<span [innerHTML]="'<b>Conectado</b>'"></span>`],
  ])('rejects a literal bound to %s', async (_case, template) => {
    expect((await lint(component(template))).rule).not.toEqual([]);
  });

  // El insignia de Material (matBadge) dibuja su valor: «Nuevo» es texto visible.
  it('rejects a literal matBadge', async () => {
    expect((await lint(component('<button matBadge="Nuevo">{{ x }}</button>'))).rule).toHaveLength(1);
  });

  // CSS `content` en los estilos del componente dibuja texto en pantalla (y lo lee el lector de pantalla).
  it('rejects text drawn by CSS content in the component styles', async () => {
    const extra = "  styles: `.empty::before { content: 'Sin datos'; }`,\n";
    expect((await lint(component('<p class="empty"></p>', extra))).rule).not.toEqual([]);
  });

  // Un input con valor por defecto escrito es el texto que ve el usuario si el padre no pasa nada.
  it('rejects a literal default of a text input()', async () => {
    const code =
      "import { ChangeDetectionStrategy, Component, input } from '@angular/core';\n" +
      "@Component({ selector: 'dbm-x', changeDetection: ChangeDetectionStrategy.OnPush, template: '{{ label() }}' })\n" +
      "export class X {\n  readonly label = input('Guardar');\n}\n";
    expect((await lint(code)).rule).not.toEqual([]);
  });
});

describe('T001 adversarial: usual Angular, Transloco and Material templates must pass', () => {
  it.each([
    [
      '&nbsp; and other entities alone',
      '<span>&nbsp;</span><span>&times;</span><span>&mdash;</span><span>&copy;</span>',
    ],
    ['a number with a percent and &nbsp;', '<span>{{ n }}&nbsp;%</span>'],
    ['a dynamic Transloco key built with +', `{{ ('status.' + state()) | transloco }}`],
    ['a dynamic key in a conditional piped once', `<b [title]="(open ? 'tabs.close' : 'tabs.open') | transloco"></b>`],
    ['a key in a bound label', `<dbm-tabs [label]="'gallery.tabs' | transloco" />`],
    ['each branch piped', `<b [title]="open ? ('tabs.close' | transloco) : ('tabs.open' | transloco)"></b>`],
    ['an attribute interpolation of a key', `<b title="{{ 'a.b' | transloco }}"></b>`],
    [
      'role, type, id, class and ngClass',
      `<input type="text" role="searchbox" id="q" class="x y" [ngClass]="{ 'is-on': on }" />`,
    ],
    ['a Material Symbols name', '<dbm-icon name="delete" /><mat-icon fontIcon="label" />'],
    ['aria-labelledby and aria-describedby', '<div aria-labelledby="t1-title t1-tab" aria-describedby="hint"></div>'],
    [
      '@for with track and contextual variables',
      '@for (r of rows; track r.id; let i = $index, last = $last) { {{ i }} }',
    ],
    [
      '@defer triggers',
      '@defer (on viewport; prefetch on idle) { <dbm-x /> } @placeholder (minimum 500ms) { <span>…</span> }',
    ],
    ['a comment', '<!-- Comentario para quien mantiene la plantilla -->'],
    ['a Material label position', '<mat-checkbox labelPosition="before">{{ x }}</mat-checkbox>'],
    [
      'a tooltip position and class',
      '<button matTooltipPosition="above" matTooltipClass="wide" [matTooltip]="t"></button>',
    ],
    [
      'a badge position, size and description from the catalog',
      `<b matBadge="3" matBadgePosition="above after" matBadgeSize="small" [matBadgeDescription]="'a.b' | transloco"></b>`,
    ],
    [
      'a matInput type and autocomplete',
      '<input matInput type="password" autocomplete="current-password" inputmode="text" />',
    ],
  ])('passes %s', async (_case, template) => {
    const { fatal, rule } = await lint(component(template));
    expect(fatal).toEqual([]);
    expect(rule).toEqual([]);
  });

  // `floatLabel` de mat-form-field es una opción técnica ('always' | 'auto'), no un texto: termina en «Label» por nombre.
  it.each([
    ['static', '<mat-form-field appearance="outline" floatLabel="always">{{ x }}</mat-form-field>'],
    ['bound', `<mat-form-field [floatLabel]="'always'">{{ x }}</mat-form-field>`],
  ])('passes a %s floatLabel of mat-form-field', async (_case, template) => {
    expect((await lint(component(template))).rule).toEqual([]);
  });

  // Un `@let` que guarda una clave del catálogo (o una clase) no muestra ese texto: lo muestra el pipe.
  it.each([
    ['a catalog key', `@let key = 'connections.title'; {{ key | transloco }}`],
    ['a dynamic key prefix', `@let key = 'status.' + state(); {{ key | transloco }}`],
  ])('passes a @let that stores %s', async (_case, template) => {
    expect((await lint(component(template))).rule).toEqual([]);
  });
});

describe('T001 adversarial: broken templates give a clear message, never crash ESLint', () => {
  it.each([
    ['a closing tag that does not match', '<div><span>{{ x }}</div>'],
    ['an unclosed block', '@if (a) { {{ x }}'],
    ['@for without track', '@for (x of xs) { {{ x }} }'],
    ['a broken interpolation', '{{ a ? }}'],
    ['an unterminated string in a binding', `<b [title]="'abc"></b>`],
    ['an unknown block', '@foo { x }'],
    ['a @let without semicolon', '@let a = 1 {{ a }}'],
  ])('reports %s as a parse message of the rule', async (_case, template) => {
    const { fatal, rule } = await lint(component(template));
    expect(fatal).toEqual([]);
    expect(rule.some((m) => m.startsWith('La plantilla no se pudo leer:'))).toBe(true);
  });

  it.each([
    ['an empty .html', ''],
    ['an .html with only a BOM', '\uFEFF'],
    ['an .html with a NUL and a BOM in the text', '\u0000\uFEFF{{ x }}'],
    ['an .html with CRLF line endings', '<section>\r\n  <h2>{{ t }}</h2>\r\n</section>\r\n'],
  ])('lints %s without errors', async (_case, html) => {
    const { fatal, rule } = await lint(html, HTML);
    expect(fatal).toEqual([]);
    expect(rule).toEqual([]);
  });

  // El aviso tiene que ir a la parte fija con letras, no al inicio del nodo de texto con interpolación (el contrato de la
  // prueba «points to the line and column where the text starts»).
  it('points to the literal part of a text with interpolation, not to the start of the node', async () => {
    const [result] = await eslint.lintText('<p>\n  {{ t }}\n  Hola\n</p>\n', { filePath: join(REPO_ROOT, HTML) });
    const message = result?.messages.find((m) => m.ruleId === RULE);
    expect([message?.line, message?.column]).toEqual([3, 3]);
  });

  it('an invalid host binding gives a parse message, not a crash', async () => {
    const { fatal, rule } = await lint(component('', `  host: { '[attr.aria-label]': "'abc" },\n`));
    expect(fatal).toEqual([]);
    expect(rule.some((m) => m.startsWith('La plantilla no se pudo leer:'))).toBe(true);
  });
});

describe('T001 adversarial: scale (counted in reported texts, not time)', () => {
  // Plantilla con n textos: la regla tiene que informar exactamente n, sin perder ni duplicar al crecer.
  const many = (n: number, piece: (i: number) => string): string =>
    Array.from({ length: n }, (_, i) => piece(i)).join('');

  it.each([200, 2000])('reports each of %i texts exactly once', async (n) => {
    const { fatal, rule } = await lint(
      component(many(n, (i) => `<p title="t${String(i)}">{{ v }} Texto ${String(i)}</p>`)),
    );
    expect(fatal).toEqual([]);
    expect(rule).toHaveLength(2 * n);
  });

  it.each([200, 2000])('handles %i nested elements and a deep expression', async (n) => {
    const deep = `{{ ${many(n, () => 'a ?? ')}'Fin' }}`;
    const { fatal, rule } = await lint(component(`${'<div>'.repeat(n)}${deep}${'</div>'.repeat(n)}`));
    expect(fatal).toEqual([]);
    expect(rule).toHaveLength(1);
  });
});
