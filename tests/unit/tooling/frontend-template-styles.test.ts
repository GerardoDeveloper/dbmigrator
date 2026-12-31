// Plantillas del renderer sin estilos en línea (010 T003, §27.2; CSP sin `unsafe-inline`, 012 FR-004): ninguna
// plantilla, `host` ni `.html` de src/frontend escribe `style="…"`, `[style]`, `[style.x]`, `[attr.style]` ni
// `[ngStyle]`. El verificador vive en template-styles.ts.
import { describe, expect, it } from 'vitest';

import { frontendTemplateProblems, sourceStyleProblems, templateStyleProblems } from './template-styles.ts';

describe('plantillas del renderer: sin estilos en línea', () => {
  it('ninguna plantilla de src/frontend tiene estilos en línea', () => {
    expect(frontendTemplateProblems()).toEqual([]);
  });

  it.each<[string, string]>([
    ['atributo style', '<div style="color: red"></div>'],
    ['atributo STYLE en mayúsculas', '<div STYLE="margin: 0"></div>'],
    ['enlace de una propiedad de estilo', '<div [style.inline-size.%]="ancho()"></div>'],
    ['enlace del estilo entero', '<div [style]="estilos()"></div>'],
    ['enlace del atributo style', '<div [attr.style]="estilos()"></div>'],
    ['ngStyle', '<div [ngStyle]="{ color: color() }"></div>'],
    ['dentro de un @if y un @for', '@if (a) { @for (x of xs; track x) { <p style="gap: 0"></p> } }'],
    ['sobre un componente', '<dbm-button style="margin: 0">Guardar</dbm-button>'],
    ['sobre un ng-template', '<ng-template [style.color]="c"></ng-template>'],
    ['elemento <style>', '<style>.a { color: red; }</style>'],
    ['hoja enlazada', '<link rel="stylesheet" href="otra.css" />'],
    ['plantilla que no se puede leer', '<div [style.color]="c"'],
  ])('rechaza: %s', (_name, template) => {
    expect(templateStyleProblems(template, 'prueba.html')).not.toEqual([]);
  });

  it.each<[string, string]>([
    ['clases y enlaces de clase', '<div class="root" [class.open]="open()"></div>'],
    ['atributos de accesibilidad', '<p role="status" aria-live="polite" [attr.aria-label]="label()"></p>'],
    ['una entrada con «style» en el nombre', '<dbm-thing [styleName]="n" data-style="x"></dbm-thing>'],
    ['texto que menciona style=', '<p>{{ "style=" }} no es un atributo</p>'],
  ])('permite: %s', (_name, template) => {
    expect(templateStyleProblems(template, 'prueba.html')).toEqual([]);
  });

  it.each<[string, string]>([
    ['plantilla de un componente', "@Component({ template: '<p style=\"gap: 0\"></p>' }) class A {}"],
    ['plantilla con texto de plantilla', '@Component({ template: `<p [style.color]="c"></p>` }) class A {}'],
    ['plantilla que no es un literal', '@Component({ template: PLANTILLA }) class A {}'],
    ['atributo style en host', "@Component({ host: { style: 'display: block' } }) class A {}"],
    ['enlace de estilo en host', "@Component({ host: { '[style.inline-size]': 'w()' } }) class A {}"],
    ['enlace del atributo style en host', "@Component({ host: { '[attr.style]': 's()' } }) class A {}"],
    ['host que no es un objeto literal', '@Component({ host: HOST }) class A {}'],
    ['spread dentro de host', "@Component({ host: { class: 'a', ...HOST } }) class A {}"],
    ['@HostBinding de una propiedad de estilo', "class A { @HostBinding('style.inline-size') w = '1px'; }"],
    ['@HostBinding del estilo entero', "class A { @HostBinding('style') s = ''; }"],
    ['@HostBinding del atributo style', "class A { @HostBinding('attr.style') s = ''; }"],
    ['@HostBinding calificado', "class A { @core.HostBinding('STYLE.color') c = ''; }"],
    ['@HostBinding sin argumento sobre style', 'class A { @HostBinding() style = ""; }'],
    ['@HostBinding con un destino que no es un literal', 'class A { @HostBinding(DESTINO) s = ""; }'],
  ])('rechaza en un componente: %s', (_name, source) => {
    expect(sourceStyleProblems(source, 'prueba.ts')).not.toEqual([]);
  });

  it('permite un componente con clases, eventos y estilos en styles', () => {
    const source = `@Component({
      host: { class: 'root', '(focusin)': 'onFocusIn()', '[class.open]': 'open()' },
      template: '<div class="a"></div>',
      styles: '.a { color: var(--dbm-color-text); }',
    }) class A {}`;

    expect(sourceStyleProblems(source, 'prueba.ts')).toEqual([]);
  });

  it.each<[string, string]>([
    ['@HostBinding de una clase', "class A { @HostBinding('class.open') open = true; }"],
    ['@HostBinding de un atributo de accesibilidad', "class A { @HostBinding('attr.aria-label') l = ''; }"],
    ['@HostBinding sin argumento sobre otra propiedad', 'class A { @HostBinding() hidden = false; }'],
  ])('permite en un componente: %s', (_name, source) => {
    expect(sourceStyleProblems(source, 'prueba.ts')).toEqual([]);
  });
});
