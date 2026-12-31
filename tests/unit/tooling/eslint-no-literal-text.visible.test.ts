// Regla dbm/no-literal-text sobre lo que la primera versión no miraba (010 T001, FR-003, NC-001.6): campos de texto de
// la clase del componente, `content` de los estilos, el `value` de un botón de formulario, propiedades del DOM, los
// `@let` según cómo se muestran y las entradas técnicas de Material. Cada caso rechazado tiene al lado uno parecido que
// tiene que pasar (L-014).
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { cssContentTexts } from '../../../scripts/eslint/css-content.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const FILE = 'src/frontend/features/connections/pages/connections-page.ts';
const RULE = 'dbm/no-literal-text';
const CORE =
  "import { ChangeDetectionStrategy, Component, Directive, HostBinding, Input, input, model, signal } from '@angular/core';\n";

async function ruleMessages(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, FILE) });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages.filter((message) => message.ruleId === RULE).map((message) => message.message);
}

const component = (template: string, extra = ''): string =>
  `${CORE}\n@Component({\n  selector: 'dbm-x',\n  changeDetection: ChangeDetectionStrategy.OnPush,\n${extra}` +
  `  template: \`${template}\`,\n})\nexport class X {}\n`;

// Clase de componente con los miembros dados y una plantilla sin texto.
const withMembers = (members: string, decorator = 'Component'): string =>
  `${CORE}@${decorator}({ selector: 'dbm-x', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })\n` +
  `export class X {\n${members}\n}\n`;

describe('T001: text fields of a component or directive class', () => {
  it.each([
    ['a literal label', "  readonly label = 'Guardar';"],
    ['an @Input with a default', "  @Input() title = 'Conexiones';"],
    ['a model() default', "  readonly message = model('Sin datos');"],
    ['a signal() default', "  protected readonly emptyText = signal('Nada por acá');"],
    ['a typed input() default', "  readonly ariaLabel = input<string>('Cerrar');"],
    ['a template literal default', '  readonly description = input(`Filas`);'],
    ['a private field', "  #tooltip = 'Ayuda';"],
  ])('rejects %s', async (_case, members) => {
    expect(await ruleMessages(withMembers(members))).toHaveLength(1);
  });

  it('rejects a text field of a directive too', async () => {
    expect(await ruleMessages(withMembers("  readonly label = input('Hola');", 'Directive'))).toHaveLength(1);
  });

  it.each([
    ['a catalog key under a non-text name', "  readonly labelKey = 'connections.title';"],
    ['an input without default', '  readonly label = input.required<string>();'],
    ['an empty default', "  readonly label = input('');"],
    ['a non-text name', "  readonly role = 'button';\n  readonly variant = input('primary');"],
    ['a value from a constant', '  readonly label = input(LABEL);'],
    ['a @HostBinding to a non-text target', "  @HostBinding('attr.role') label = 'button';"],
    ['a symbol', "  readonly label = signal('—');"],
  ])('passes %s', async (_case, members) => {
    expect(await ruleMessages(withMembers(members))).toEqual([]);
  });

  it('does not look at classes without an Angular decorator', async () => {
    expect(await ruleMessages(`${CORE}export class Model {\n  readonly label = 'Guardar';\n}\n`)).toEqual([]);
  });
});

describe('T001: text drawn by CSS content', () => {
  it.each([
    ['a string', ".a::before { content: 'Sin datos'; }"],
    ['an alternative text after the slash', ".a::before { content: '\\\\2605' / 'Favorito'; }"],
    ['an array of styles', '.a { color: inherit; }`, `.b::after { content: "Nuevo"; }'],
  ])('rejects %s in the inline styles', async (_case, css) => {
    expect(await ruleMessages(component('<p class="a"></p>', `  styles: [\`${css}\`],\n`))).not.toEqual([]);
  });

  it.each([
    ['an escaped symbol', ".a::before { content: '\\\\2039'; }"],
    ['an empty string and a counter', ".a::before { content: ''; } .b::after { content: counter(item); }"],
    ['letters in another property', ".a { font-family: 'Roboto Flex'; quotes: '«' '»'; }"],
    ['a string with ; in another property', ".a { font-family: 'a;content: Hola'; }"],
    ['a comment with a quote', "/* it's content: 'Hola' */ .a::before { content: '·'; }"],
  ])('passes %s', async (_case, css) => {
    expect(await ruleMessages(component('<p class="a"></p>', `  styles: \`${css}\`,\n`))).toEqual([]);
  });

  it('decodes CSS escapes and points to the opening quote', () => {
    expect(cssContentTexts(".a { content: '\\4E o'; }")).toEqual([{ offset: 14, text: 'No' }]);
    expect(cssContentTexts(".a { content: '\\2014'; }")).toEqual([]);
  });
});

describe('T001: buttons, DOM properties, @let and Material options', () => {
  it.each([
    ['a reset button value', '<input type="reset" value="Limpiar" />'],
    ['a bound button value', `<input type="submit" [value]="'Enviar'" />`],
    ['a bound outerHTML', `<b [outerHTML]="'<i>Hola</i>'"></b>`],
    ['a @let shown through another @let', `@let a = 'Hola'; @let b = a; <b [title]="b"></b>`],
    ['a @let shown through a non-Transloco pipe', `@let a = 'Hola'; {{ a | uppercase }}`],
    ['a hint label of mat-form-field', '<mat-form-field hintLabel="Ayuda">{{ x }}</mat-form-field>'],
  ])('rejects %s', async (_case, template) => {
    expect(await ruleMessages(component(template))).toHaveLength(1);
  });

  it('rejects a DOM property bound in host metadata', async () => {
    expect(await ruleMessages(component('', `  host: { '[textContent]': "'Hola'" },\n`))).toHaveLength(1);
  });

  it.each([
    ['the value of a text input or a button element', '<input type="text" value="x1" /><button value="save"></button>'],
    ['a @let read through this', `@let a = 'Hola'; {{ this.a }}`],
    ['a @let key passed to Transloco in a binding', `@let k = 'tabs.close'; <b [title]="k | transloco"></b>`],
  ])('passes %s', async (_case, template) => {
    expect(await ruleMessages(component(template))).toEqual([]);
  });
});
