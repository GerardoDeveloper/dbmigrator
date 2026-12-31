// Bordes de las correcciones de 015 T026 y T029 tras las pruebas adversariales: la ventana de líneas de la regla de
// privacidad no se estira más allá de su tope, los codificadores y `params` no marcan fuera de una petición, y las
// reglas nuevas de singleton (instancia de la propia clase, objeto contenedor mutado, getInstance con argumentos)
// siguen marcando lo que tienen que marcar. El email se arma con join: check:forbidden revisa tests/.
import { describe, expect, it } from 'vitest';

import { scanPrivacyLines } from '../../../scripts/check-forbidden/line-rules.ts';
import type { RuleId } from '../../../scripts/check-forbidden/rules.ts';
import { scanScript } from '../../../scripts/check-forbidden/script-scan.ts';

const EMAIL = ['usuario', 'example.com'].join('@');
const PRODUCT = 'src/backend/infrastructure/clock/SystemClock.ts';

// Líneas en las que un archivo TS rompe una regla dada.
function ruleLines(text: string, rule: RuleId): number[] {
  const lines: number[] = [];
  scanScript({ path: PRODUCT, extension: '.ts', text, engines: undefined }, (found: RuleId, line: number) => {
    if (found === rule) {
      lines.push(line);
    }
  });
  return lines;
}

// Líneas que la regla de privacidad por línea marca en un archivo de texto.
function textLines(text: string): number[] {
  const lines: number[] = [];
  scanPrivacyLines(text, (_rule, line) => {
    lines.push(line);
  });
  return lines;
}

describe('user-data-in-request: the line window has a cap', () => {
  it('reports an email three lines after the header name', () => {
    expect(textLines(`.header(\n  a,\n  b,\n  "${EMAIL}",\n`)).toEqual([4]);
  });

  it('does not report an email four lines after the header name', () => {
    expect(textLines(`.header(\n  a,\n  b,\n  c,\n  "${EMAIL}",\n`)).toEqual([]);
  });

  it('does not report an email before the header name', () => {
    expect(textLines(`author = "${EMAIL}"\nheaders = {}\n`)).toEqual([]);
  });

  it('reports curl -A and not a lowercase -a', () => {
    expect(textLines(`curl -A "${EMAIL}" https://x.example\n`)).toEqual([1]);
    expect(textLines(`curl -a "${EMAIL}"\n`)).toEqual([]);
  });
});

describe('user-data-in-request: encoders and params outside a request', () => {
  it.each([
    ['an encoded email in a log', `logger.info(encodeURIComponent('${EMAIL}'));\n`],
    ['params of a non-request call', `export const p = format({ c: '${EMAIL}' });\n`],
    ['an email joined to a substitution', `export const s = \`\${user}${EMAIL.replace('usuario', '')}\`;\n`],
  ])('does not report %s', (_label, text) => {
    expect(ruleLines(text, 'user-data-in-request')).toEqual([]);
  });

  it('reports a server account only when the email is in the query', () => {
    const text = `export const u = 'https://${['app', 'api.example.com'].join('@')}/v?c=${EMAIL}';\n`;

    expect(ruleLines(text, 'user-data-in-request')).toEqual([1]);
  });
});

describe('global-singleton: the new rules keep their edges', () => {
  it.each([
    [
      'a static getInstance with a key',
      'export class C {\n  static getInstance(id: string): C {\n    return new C();\n  }\n}\n',
      2,
    ],
    [
      'an instance getInstance without arguments',
      'export class C {\n  getInstance(): number {\n    return 1;\n  }\n}\n',
      2,
    ],
    [
      'a holder mutated by delete',
      'const cache = { a: 1 };\nexport const drop = (): void => {\n  delete cache.a;\n};\n',
      1,
    ],
    ['a holder mutated deep', 'const s = { a: { b: 0 } };\nexport const f = (): void => {\n  s.a.b++;\n};\n', 1],
  ])('reports %s', (_label, text, line) => {
    expect(ruleLines(text, 'global-singleton')).toEqual([line]);
  });

  it.each([
    ['a static readonly instance of another class', 'export class C {\n  static readonly DEFAULT = new Other();\n}\n'],
    ['a holder that is never written', 'const limits = { max: 3 };\nexport const read = (): number => limits.max;\n'],
    [
      'a holder with a readonly type',
      'const s: Readonly<{ a: number }> = { a: 0 };\nexport const f = (o: { a: number }): void => {\n  o.a = s.a;\n};\n',
    ],
    [
      'a module function that looks up by key',
      'export function getInstance(key: string): number {\n  return key.length;\n}\n',
    ],
    ['a const inside declare module', "declare module 'x' {\n  let hook: number;\n}\nexport {};\n"],
  ])('does not report %s', (_label, text) => {
    expect(ruleLines(text, 'global-singleton')).toEqual([]);
  });
});
