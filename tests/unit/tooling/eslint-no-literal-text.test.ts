// Regla dbm/no-literal-text con la configuración real de ESLint (010 T001, FR-003, NC-001.6): todo texto visible de una
// plantilla o de los metadatos host sale del catálogo, con lista blanca de símbolos y números. Los casos rechazados y
// permitidos imitan el código de src/frontend (Transloco, dbm-app-shell, dbm-tabs, Material) y los idiomas normales de
// Angular, para que la regla no marque lo legítimo ni deje pasar lo que busca (L-014).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const FILE = 'src/frontend/features/connections/pages/connections-page.ts';
const HTML = 'src/frontend/features/connections/pages/connections-page.html';
const RULE = 'dbm/no-literal-text';
const CORE = "import { ChangeDetectionStrategy, Component, Directive, HostBinding } from '@angular/core';\n";

async function ruleMessages(code: string, file = FILE): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages.filter((message) => message.ruleId === RULE).map((message) => message.message);
}

// Componente con la plantilla dada, escrita como template literal (como en src/frontend).
const component = (template: string, extra = ''): string =>
  `${CORE}\n@Component({\n  selector: 'dbm-x',\n  changeDetection: ChangeDetectionStrategy.OnPush,\n${extra}` +
  `  template: \`${template}\`,\n})\nexport class X {}\n`;

describe('T001: dbm/no-literal-text rejects visible text written in a template', () => {
  it.each([
    ['a text node, as app.ts would without Transloco', '<h1>DBMigrator</h1>', 'DBMigrator'],
    ['the nav entry of app.ts', '<a class="nav-link" href="/" aria-current="page">Inicio</a>', 'Inicio'],
    ['a static aria-label', '<button aria-label="Cerrar aviso"></button>', 'Cerrar aviso'],
    ['a static title', '<span title="Ver detalle">i</span>', 'Ver detalle'],
    ['an alt text', '<img alt="Logo" src="a.png" />', 'Logo'],
    ['a placeholder', '<input placeholder="Buscar tabla" />', 'Buscar tabla'],
    ['a label of dbm-tabs', '<dbm-tabs label="Conexión"></dbm-tabs>', 'Conexión'],
    ['the message of dbm-empty-state', '<dbm-empty-state message="Sin conexiones" />', 'Sin conexiones'],
    [
      'a bound label of dbm-app-shell',
      `<dbm-app-shell [skipLinkLabel]="'Saltar al contenido'" />`,
      'Saltar al contenido',
    ],
    ['a bound attribute', `<button [attr.aria-label]="'Cerrar'"></button>`, 'Cerrar'],
    ['the retryLabel of dbm-error-state', `<dbm-error-state [retryLabel]="'Reintentar'" />`, 'Reintentar'],
    ['a matTooltip', '<button matTooltip="Copiar"></button>', 'Copiar'],
    ['the text around an interpolation', '<p>Total: {{ n }}</p>', 'Total:'],
    ['an interpolated title', '<p title="Fila {{ n }}"></p>', 'Fila'],
    ['both branches of a conditional', `{{ ok ? 'Sí' : 'No' }}`, 'Sí'],
    ['the fallback of ??', `{{ name ?? 'Sin nombre' }}`, 'Sin nombre'],
    ['a concatenation', `{{ 'Filas: ' + n }}`, 'Filas:'],
    ['a parenthesized literal with !', `{{ (label ?? 'Etiqueta')! }}`, 'Etiqueta'],
    ['the input of a pipe that is not Transloco', `{{ 'hola' | uppercase }}`, 'hola'],
    ['a parameter of the Transloco message', `{{ 'rows.count' | transloco: { table: 'clientes' } }}`, 'clientes'],
    ['a text inside @if', '@if (ready()) { <p>Listo</p> }', 'Listo'],
    ['a text inside @for and @empty', '@for (t of tables; track t.id) { {{ t.name }} } @empty { Vacío }', 'Vacío'],
    ['a text inside ng-template', '<ng-template dbmTab label="General">Panel</ng-template>', 'General'],
    ['a @let value', `@let title = 'Conexiones'; <h2>{{ title }}</h2>`, 'Conexiones'],
    ['a text in another alphabet', '<p>Привет</p>', 'Привет'],
    ['a text after an entity', '<p>&nbsp;Hola</p>', 'Hola'],
  ])('rejects %s', async (_case, template, text) => {
    const messages = await ruleMessages(component(template));
    expect(messages.length).toBeGreaterThan(0);
    expect(messages[0]).toContain(`«${text}`);
  });

  it('reports each text once, also when a structural directive repeats the attributes', async () => {
    expect(await ruleMessages(component('<div *ngIf="a" title="Chau">x</div>'))).toHaveLength(2);
  });

  it('rejects an ICU message written in the template: it belongs in the catalog', async () => {
    expect(await ruleMessages(component('{n, plural, =0 {nada} other {muchas}}'))).toHaveLength(1);
  });

  it('points to the line and column where the text starts', async () => {
    const [result] = await eslint.lintText(component('<p>\n  Hola\n</p>'), { filePath: join(REPO_ROOT, FILE) });
    const message = result?.messages.find((m) => m.ruleId === RULE);
    expect([message?.line, message?.column]).toEqual([7, 3]);
  });

  it('still rejects a template with escapes, at the start of the literal', async () => {
    const code = `${CORE}@Component({ selector: 'x', changeDetection: ChangeDetectionStrategy.OnPush, template: '<p>D\\'Hola</p>' })\nexport class X {}\n`;
    expect(await ruleMessages(code)).toHaveLength(1);
  });

  it('rejects text in a .html template', async () => {
    expect(await ruleMessages('<section>\n  <h2>Conexiones</h2>\n</section>\n', HTML)).toHaveLength(1);
  });
});

describe('T001: dbm/no-literal-text rejects visible text in host metadata', () => {
  it.each([
    ['a static aria-label', `{ 'aria-label': 'Cerrar' }`],
    ['a bound title', `{ '[attr.title]': "ok ? 'Abierto' : 'Cerrado'" }`],
    ['a bound aria-label', `{ '[attr.aria-label]': "'Pestaña'" }`],
  ])('rejects %s in a component host', async (_case, host) => {
    expect(await ruleMessages(component('', `  host: ${host},\n`))).not.toEqual([]);
  });

  it('rejects a directive host and a literal @HostBinding', async () => {
    const code = `${CORE}@Directive({ selector: '[dbmX]', host: { title: 'Ayuda' } })\nexport class D {\n  @HostBinding('attr.aria-label') label = 'Etiqueta';\n  @HostBinding() title = 'Título';\n}\n`;
    expect(await ruleMessages(code)).toHaveLength(3);
  });

  it.each([
    ['a template in a variable', '  template: TEMPLATE,\n', "const TEMPLATE = '<p>Hola</p>';\n"],
    ['a template with an interpolated expression', '  template: `<p>${TEXT}</p>`,\n', "const TEXT = 'Hola';\n"],
    ['metadata with a spread', "  ...{ template: '<p>Hola</p>' },\n  template: '',\n", ''],
    ['a host in a variable', "  host: HOST,\n  template: '',\n", "const HOST = { 'aria-label': 'x' };\n"],
    ['a host with a spread', "  host: { ...HOST },\n  template: '',\n", "const HOST = { 'aria-label': 'x' };\n"],
  ])('rejects %s, which the rule cannot read', async (_case, options, before) => {
    const code = `${CORE}${before}@Component({\n  selector: 'x',\n  changeDetection: ChangeDetectionStrategy.OnPush,\n${options}})\nexport class X {}\n`;
    expect(await ruleMessages(code)).not.toEqual([]);
  });
});

describe('T001: dbm/no-literal-text passes the usual Angular and Transloco code', () => {
  it.each([
    [
      'symbols and numbers',
      '<span>·</span> <span>—</span> <span>→</span> <span>12 %</span> <span>×</span> <span>…</span>',
    ],
    ['interpolated numbers with symbols', '{{ done }} / {{ total }} ({{ percent }} %)'],
    ['the Transloco pipe with a key and params', `{{ 'connections.count' | transloco: { n: total } }}`],
    ['a Transloco key in a bound label', `<dbm-app-shell [skipLinkLabel]="'shell.skipToContent' | transloco" />`],
    ['the Transloco structural directive', `<ng-container *transloco="let t">{{ t('app.title') }}</ng-container>`],
    [
      'a comparison in @if and @switch',
      `@if (state() === 'error') { {{ x }} } @switch (k) { @case ('empty') { {{ y }} } }`,
    ],
    ['a class binding with a comparison', `<a [class.active]="tab === 'home'">{{ label }}</a>`],
    ['non-text attributes', '<button type="button" role="tab" id="t1" class="x" aria-labelledby="t1-title"></button>'],
    ['own component options', '<dbm-button variant="primary" data-testid="save">{{ text.save }}</dbm-button>'],
    [
      'a Material Symbols icon by name',
      '<mat-icon fontIcon="delete" aria-hidden="true" /> <mat-icon svgIcon="home" />',
    ],
    ['an event handler', `<button (click)="status.set('saved')">{{ text.save }}</button>`],
    ['pipe arguments and keyed reads', `{{ when | date: 'short' }} {{ labels['open'] }} {{ format(n, 'bytes') }}`],
    [
      'the gallery label from its catalog',
      '<dbm-tabs [label]="text.connection"><ng-template dbmTab [label]="text.general" /></dbm-tabs>',
    ],
    ['ng-content projection', '<ng-content select="[dbmShellTop]" /><ng-content />'],
  ])('passes %s', async (_case, template) => {
    expect(await ruleMessages(component(template))).toEqual([]);
  });

  it('passes host bindings that show no text', async () => {
    const host = `{ class: 'dbm-tab', role: 'tab', '[attr.aria-selected]': 'selected()', '(keydown)': 'onKey($event)', '[attr.aria-label]': "label() | transloco" }`;
    expect(await ruleMessages(component('<ng-content />', `  host: ${host},\n`))).toEqual([]);
  });

  it('passes a @HostBinding to a non-text target and one without a literal', async () => {
    const code = `${CORE}@Directive({ selector: '[dbmX]' })\nexport class D {\n  @HostBinding('attr.role') role = 'button';\n  @HostBinding('attr.aria-label') label = LABEL;\n}\nconst LABEL = '';\n`;
    expect(await ruleMessages(code)).toEqual([]);
  });

  it('passes the real components of src/frontend', async () => {
    const files = [
      'src/frontend/app/app.ts',
      'src/frontend/gallery/gallery.ts',
      'src/frontend/gallery/tabs-demo.ts',
      'src/frontend/shared-ui/templates/app-shell/app-shell.ts',
      'src/frontend/shared-ui/organisms/tabs/tabs.ts',
    ];
    for (const file of files) {
      expect(await ruleMessages(readFileSync(join(REPO_ROOT, file), 'utf8'), file)).toEqual([]);
    }
  });

  it('leaves out test hosts and the two boot documents, which are not Angular templates', async () => {
    const spec = component('<dbm-button>Guardar</dbm-button>');
    expect(await ruleMessages(spec, 'src/frontend/shared-ui/atoms/button/button.spec.ts')).toEqual([]);
    expect(await eslint.isPathIgnored(join(REPO_ROOT, 'src/frontend/index.html'))).toBe(true);
    expect(await eslint.isPathIgnored(join(REPO_ROOT, 'src/frontend/gallery/index.html'))).toBe(true);
  });

  it('does not run outside src/frontend', async () => {
    expect(await ruleMessages(component('<p>Hola</p>'), 'src/backend/application/x.ts')).toEqual([]);
  });
});
