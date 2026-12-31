// Control de estilos en las plantillas del renderer (010 T003, §27.2 y CSP sin `unsafe-inline` de 012 FR-004): ninguna
// plantilla ni `host` de un componente escribe estilos en línea. `style="…"` lo bloquea la CSP del WebView; `[style.x]`,
// `[style]`, `[attr.style]` y `[ngStyle]` llevan un valor que se calcula en ejecución y que el control de tokens no puede
// revisar. El estilo va en `styles` (que revisa style-tokens.ts) y se elige con clases. Lo importa
// frontend-template-styles.test.ts. angular-eslint no está instalado: las plantillas se leen con el parser de
// @angular/compiler y los componentes con el de TypeScript, nunca con expresiones regulares (L-010).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  BindingType,
  parseTemplate,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
  type TmplAstBoundAttribute,
  type TmplAstElement,
  type TmplAstTemplate,
  type TmplAstTextAttribute,
} from '@angular/compiler';
import ts from 'typescript';

import { toPosixPath, walkFiles } from '../../../scripts/tooling/files.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const FRONTEND = join(REPO_ROOT, 'src/frontend');
const SPEC = /\.spec\.ts$/u;
const TS_SOURCE = /\.ts$/u;
const HTML = /\.html$/u;
// Nombres de atributo o de enlace que ponen estilos en línea, en minúsculas.
const STYLE_NAMES: ReadonlySet<string> = new Set(['style', 'ngstyle']);
// Claves de `host` que ponen estilos: el atributo y sus enlaces (`[style]`, `[style.x]`, `[attr.style]`).
const HOST_STYLE_KEY = /^(?:style$|\[(?:attr\.)?style[.\]])/iu;
// Destinos de `@HostBinding(…)` que ponen estilos: `style`, `style.x` y `attr.style`.
const HOST_BINDING_STYLE = /^(?:attr\.)?style(?:$|\.)/iu;
// Nombre del decorador `HostBinding`, también calificado (`core.HostBinding`).
const HOST_BINDING = /(?:^|\.)HostBinding$/u;

/** Lo que tiene atributos y enlaces en una plantilla: un elemento (también un componente) o un `<ng-template>`. */
interface WithBindings {
  readonly attributes: readonly TmplAstTextAttribute[];
  readonly inputs: readonly TmplAstBoundAttribute[];
}

/**
 * Visitante que junta los estilos en línea de una plantilla, también dentro de `@if`, `@for` y demás bloques.
 *
 * Patrón: Visitor, porque el árbol de plantillas de Angular ya lo ofrece (`TmplAstRecursiveVisitor`) y recorre todos los
 * tipos de nodo; acá solo se miran los que llevan atributos.
 */
class InlineStyleVisitor extends TmplAstRecursiveVisitor {
  /** Un texto por estilo en línea encontrado, con el elemento donde está. Lo lee `templateStyleProblems`. */
  readonly found: string[] = [];

  /**
   * Revisa un elemento (también un componente) y después sigue con sus hijos.
   *
   * Efectos: agrega a `found` los estilos del elemento. El recorrido de hijos lo hace la clase base
   * (`TmplAstRecursiveVisitor`), que entra en los bloques `@if`, `@for` y demás.
   *
   * @param element - Elemento del árbol de la plantilla.
   */
  override visitElement(element: TmplAstElement): void {
    this.collect(element.name, element);
    super.visitElement(element);
  }

  /**
   * Revisa un `<ng-template>` (la forma en que Angular dibuja los bloques `@if`, `@for` y `@switch`) y sigue con sus hijos.
   *
   * Efectos: agrega a `found` los estilos del bloque.
   *
   * @param template - Nodo de plantilla del árbol.
   */
  override visitTemplate(template: TmplAstTemplate): void {
    this.collect('ng-template', template);
    super.visitTemplate(template);
  }

  /**
   * Junta los atributos y enlaces de estilo de un nodo que tiene atributos.
   *
   * Porqué compara en minúsculas: `STYLE`, `ngStyle` o `ngstyle` tienen que caer igual, para que cambiar la capitalización
   * no escape del control.
   *
   * Efectos: agrega a `found` un texto por cada atributo o enlace que pone estilos.
   *
   * @param tag - Nombre de la etiqueta, para el mensaje (`ng-template` si es un bloque).
   * @param node - Nodo con sus atributos y enlaces.
   */
  private collect(tag: string, node: WithBindings): void {
    for (const attribute of node.attributes) {
      if (STYLE_NAMES.has(attribute.name.toLowerCase())) {
        this.found.push(`atributo ${attribute.name} en <${tag}>`);
      }
    }
    for (const input of node.inputs) {
      if (input.type === BindingType.Style || STYLE_NAMES.has(input.name.toLowerCase())) {
        this.found.push(`enlace [${input.keySpan.toString()}] en <${tag}>`);
      }
    }
  }
}

/**
 * Estilos en línea de una plantilla de Angular.
 *
 * @param template - Texto de la plantilla.
 * @param file - Nombre del archivo, para los errores del parser.
 * @returns Un texto por estilo en línea; una plantilla que no se puede parsear vuelve como problema.
 * Complejidad: O(c); c = largo de la plantilla.
 */
export function templateStyleProblems(template: string, file: string): string[] {
  const parsed = parseTemplate(template, file, { preserveWhitespaces: false });
  const visitor = new InlineStyleVisitor();
  tmplAstVisitAll(visitor, parsed.nodes);
  const problems = (parsed.errors ?? []).map((error) => `la plantilla no se pudo leer: ${error.msg}`);
  // El parser saca de los nodos los <style> y <link rel="stylesheet">: estilos que el control de tokens no ve.
  if (parsed.styles.length > 0 || parsed.styleUrls.length > 0) {
    problems.push('hoja de estilos dentro de la plantilla (<style> o <link rel="stylesheet">)');
  }
  return [...problems, ...visitor.found];
}

/**
 * Claves de estilo de un objeto `host:` de un decorador.
 *
 * @param host - El valor de `host`.
 * @param source - Archivo, para leer las claves.
 * @returns Un texto por clave de estilo; un `host` que no es un objeto literal vuelve como problema.
 */
function hostStyleProblems(host: ts.Expression, source: ts.SourceFile): string[] {
  if (!ts.isObjectLiteralExpression(host)) {
    return ['host que no es un objeto literal: el control no lo puede revisar'];
  }
  const problems: string[] = [];
  for (const property of host.properties) {
    if (ts.isSpreadAssignment(property)) {
      problems.push('host con «...» (spread): el control no lo puede revisar');
      continue;
    }
    const name = property.name.getText(source).replace(/^['"]|['"]$/gu, '');
    if (HOST_STYLE_KEY.test(name)) {
      problems.push(`estilo en host: ${name}`);
    }
  }
  return problems;
}

/**
 * Estilo que pone un decorador `@HostBinding(…)`, si lo es.
 *
 * Porqué: `@HostBinding('style.x')` es otra forma de escribir `host: { '[style.x]': … }` y tiene que caer igual.
 * Sin argumento, Angular enlaza la propiedad con su propio nombre, así que se mira el nombre del miembro.
 *
 * @param decorator - Decorador a revisar.
 * @param source - Archivo, para leer los nombres.
 * @returns Un problema si el decorador es `HostBinding` y apunta a un estilo o su destino no es un literal; si no, nada.
 */
function hostBindingProblems(decorator: ts.Decorator, source: ts.SourceFile): string[] {
  const call = decorator.expression;
  if (!ts.isCallExpression(call) || !HOST_BINDING.test(call.expression.getText(source))) {
    return [];
  }
  const [target] = call.arguments;
  let name: string;
  if (target === undefined) {
    const member = decorator.parent;
    name = ts.isClassElement(member) && member.name !== undefined ? member.name.getText(source) : '';
  } else if (ts.isStringLiteralLike(target)) {
    name = target.text;
  } else {
    return ['@HostBinding con un destino que no es un literal: el control no lo puede revisar'];
  }
  return HOST_BINDING_STYLE.test(name) ? [`estilo en @HostBinding: ${name}`] : [];
}

/**
 * Estilos en línea de las plantillas (`template:`), los `host:` y los `@HostBinding` de un archivo TypeScript.
 *
 * @param text - Texto del archivo.
 * @param file - Nombre del archivo, para el parser.
 * @returns Un texto por problema; una plantilla que no es un literal vuelve como problema.
 * Complejidad: O(c); c = largo del archivo.
 */
export function sourceStyleProblems(text: string, file: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const problems: string[] = [];
  /**
   * Recorre el árbol y revisa cada `template:` y cada `host:` de un objeto literal, y cada decorador.
   *
   * @param node - Nodo a revisar; sus hijos se recorren después.
   */
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node)) {
      const key = node.name.getText(source);
      if (key === 'template') {
        const value = node.initializer;
        const found = ts.isStringLiteralLike(value)
          ? templateStyleProblems(value.text, file)
          : ['plantilla que no es un literal: el control no la puede revisar'];
        problems.push(...found);
      } else if (key === 'host') {
        problems.push(...hostStyleProblems(node.initializer, source));
      }
    } else if (ts.isDecorator(node)) {
      problems.push(...hostBindingProblems(node, source));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return problems;
}

/**
 * Estilos en línea de todas las plantillas del renderer: los `template` y `host` de los componentes y los `.html`, sin
 * las pruebas.
 *
 * @returns Pares archivo relativo → problema.
 * Efectos: lee del disco cada `.ts` y `.html` de `src/frontend` que no sea de prueba. `index.html` es un documento, no
 * una plantilla, pero se revisa igual: la CSP también lo alcanza.
 * Complejidad: O(b) en tiempo y memoria; b = bytes leídos de src/frontend.
 */
export function frontendTemplateProblems(): [string, string][] {
  const problems: [string, string][] = [];
  for (const file of walkFiles(FRONTEND)) {
    if (SPEC.test(file)) {
      continue;
    }
    const relative = toPosixPath(REPO_ROOT, file);
    let found: string[] = [];
    if (TS_SOURCE.test(file)) {
      found = sourceStyleProblems(readFileSync(file, 'utf8'), file);
    } else if (HTML.test(file)) {
      found = templateStyleProblems(readFileSync(file, 'utf8'), file);
    }
    for (const problem of found) {
      problems.push([relative, problem]);
    }
  }
  return problems;
}
