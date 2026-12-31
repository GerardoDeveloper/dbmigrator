// Regla `dbm/no-literal-text` (010 FR-003, NC-001.6, 010 T001): todo texto que ve el usuario sale del catálogo de i18n.
// Falla si una plantilla de Angular (en línea en `@Component` o en un `.html`) o los metadatos `host` de un componente o
// una directiva escriben un texto con letras. Qué cuenta como texto visible lo decide template-text.ts; la lista blanca
// es la de símbolos y números (un texto sin letras pasa).
//
// Límites (la revisión los cubre): no sigue un texto que llega por una propiedad de la clase (`label = 'Hola'` y
// `{{ label }}`), ni los argumentos de una llamada (`{{ format('Hola') }}`), ni lo que escribe un manejador de eventos;
// de `@HostBinding` mira solo un inicializador literal, no un getter.
import type { Rule } from 'eslint';

import { bindingTexts, hasLetters, isTextName, templateTexts, type TemplateTexts } from './template-text.ts';

// Un nodo del AST de ESTree sin el enlace al padre: lo que reciben las funciones de abajo y `context.report`.
type Node = Rule.Node extends infer T ? (T extends unknown ? Omit<T, 'parent'> : never) : never;

const MESSAGES = {
  literal:
    'Texto visible fuera del catálogo: «{{text}}». Movelo a es-AR.json y mostralo con el pipe transloco ' +
    '(010 FR-003, NC-001.6).',
  unreadable: '{{what}}: la regla dbm/no-literal-text no lo puede revisar. Escribilo como literal (NC-001.6).',
  parse: 'La plantilla no se pudo leer: {{error}}',
} as const;
// Largo máximo del texto citado en el mensaje.
const QUOTE_MAX = 60;
// Decoradores de Angular cuyos metadatos se revisan: `template` solo en Component; `host` en los dos.
const METADATA =
  'Decorator > CallExpression[callee.name=/^(Component|Directive)$/] > ObjectExpression > :matches(Property, SpreadElement)';
const HOST_BINDING = "Decorator > CallExpression[callee.name='HostBinding']";

/**
 * Nombre de la clave de una propiedad de objeto, si está escrita (identificador o literal).
 *
 * @param node - Propiedad.
 * @returns El nombre, o `undefined` si la clave es computada con una expresión.
 */
function keyName(node: Node): string | undefined {
  if (node.type !== 'Property') {
    return undefined;
  }
  return node.computed ? literalValue(node.key) : (identifierName(node.key) ?? literalValue(node.key));
}

/**
 * Texto de una cadena literal sin expresiones, y dónde empieza su contenido en el archivo si se puede mapear.
 *
 * Porqué el inicio puede faltar: si el código fuente tiene escapes (`\n`, `\'`), el texto no coincide carácter a
 * carácter con la fuente y el aviso va al principio del literal.
 *
 * @param node - Valor a leer.
 * @param source - Código fuente del archivo.
 * @returns El texto y su inicio, o `undefined` si el valor no es una cadena literal.
 */
function literalString(
  node: Node,
  source: Rule.RuleContext['sourceCode'],
): { text: string; start?: number | undefined } | undefined {
  let text: string | undefined;
  if (node.type === 'Literal' && typeof node.value === 'string') {
    text = node.value;
  } else if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    text = node.quasis[0]?.value.cooked ?? undefined;
  }
  if (text === undefined) {
    return undefined;
  }
  const exact = source.getText(node).slice(1, -1) === text;
  return exact ? { text, start: node.range === undefined ? undefined : node.range[0] + 1 } : { text };
}

/**
 * Informa los textos y errores de una plantilla o expresión leída.
 *
 * @param context - Contexto de la regla.
 * @param node - Nodo donde va el aviso si la posición no se puede mapear.
 * @param found - Lo que devolvió la lectura, con el inicio de su texto en el archivo (si se conoce).
 */
function reportTexts(
  context: Rule.RuleContext,
  node: Node,
  found: TemplateTexts & { start?: number | undefined },
): void {
  for (const error of found.errors) {
    context.report({ node, messageId: 'parse', data: { error } });
  }
  for (const { offset, text } of found.texts) {
    const quoted = text.trim().replace(/\s+/gu, ' ').slice(0, QUOTE_MAX);
    const data = { text: quoted };
    if (found.start === undefined) {
      context.report({ node, messageId: 'literal', data });
    } else {
      context.report({ loc: context.sourceCode.getLocFromIndex(found.start + offset), messageId: 'literal', data });
    }
  }
}

/**
 * Revisa la plantilla en línea de un `@Component`.
 *
 * @param context - Contexto de la regla.
 * @param value - Valor de `template`.
 */
function checkTemplate(context: Rule.RuleContext, value: Node): void {
  const literal = literalString(value, context.sourceCode);
  if (literal === undefined) {
    context.report({ node: value, messageId: 'unreadable', data: { what: 'Una plantilla que no es un literal' } });
    return;
  }
  reportTexts(context, value, { ...templateTexts(literal.text, context.filename), start: literal.start });
}

/**
 * Revisa una entrada de `host`: un atributo fijo de texto o un enlace a un destino de texto.
 *
 * @param context - Contexto de la regla.
 * @param key - Clave de la entrada (`aria-label`, `[attr.title]`, `(click)`).
 * @param value - Valor de la entrada.
 */
function checkHostEntry(context: Rule.RuleContext, key: string, value: Node): void {
  const bound = /^\[(?<target>.+)\]$/u.exec(key)?.groups?.['target'];
  if (!isTextName(bound ?? key) || key.startsWith('(')) {
    return;
  }
  const literal = literalString(value, context.sourceCode);
  if (literal === undefined) {
    context.report({ node: value, messageId: 'unreadable', data: { what: `El valor de host «${key}»` } });
  } else if (bound === undefined) {
    if (hasLetters(literal.text)) {
      reportTexts(context, value, { texts: [{ offset: 0, text: literal.text }], errors: [], start: literal.start });
    }
  } else {
    reportTexts(context, value, { ...bindingTexts(literal.text, context.filename), start: literal.start });
  }
}

/**
 * Revisa el objeto `host` de un decorador.
 *
 * @param context - Contexto de la regla.
 * @param host - Valor de `host`.
 */
function checkHost(context: Rule.RuleContext, host: Node): void {
  if (host.type !== 'ObjectExpression') {
    context.report({ node: host, messageId: 'unreadable', data: { what: 'Un host que no es un objeto literal' } });
    return;
  }
  for (const property of host.properties) {
    const key = keyName(property);
    if (key === undefined || property.type !== 'Property') {
      context.report({
        node: property,
        messageId: 'unreadable',
        data: { what: 'Una entrada de host sin clave escrita' },
      });
    } else {
      checkHostEntry(context, key, property.value);
    }
  }
}

/**
 * Revisa una propiedad o un spread de los metadatos de `@Component` o `@Directive`.
 *
 * @param context - Contexto de la regla.
 * @param node - Propiedad o spread del objeto del decorador.
 */
function checkMetadata(context: Rule.RuleContext, node: Rule.Node): void {
  if (node.type === 'SpreadElement') {
    context.report({ node, messageId: 'unreadable', data: { what: 'Metadatos con «...» (spread)' } });
    return;
  }
  if (node.type !== 'Property') {
    return;
  }
  const key = keyName(node);
  const call = node.parent.parent;
  const isComponent =
    call?.type === 'CallExpression' && call.callee.type === 'Identifier' && call.callee.name === 'Component';
  if (key === 'template' && isComponent) {
    checkTemplate(context, node.value);
  } else if (key === 'host') {
    checkHost(context, node.value);
  }
}

/**
 * Destino y valor inicial de un miembro con `@HostBinding(…)`. Sin argumento, Angular enlaza el nombre del miembro.
 *
 * @param call - Llamada `HostBinding(…)` del decorador.
 * @returns El destino y el inicializador, o `undefined` si el miembro no es una propiedad con valor o el destino no está
 * escrito como literal o identificador.
 */
function hostBindingMember(call: Rule.Node): { target: string; value: Node } | undefined {
  const member = call.parent?.parent;
  if (call.type !== 'CallExpression' || member?.type !== 'PropertyDefinition' || !member.value) {
    return undefined;
  }
  const [argument] = call.arguments;
  const target = argument === undefined ? identifierName(member.key) : literalValue(argument);
  return target === undefined ? undefined : { target, value: member.value };
}

/**
 * Nombre de un identificador.
 *
 * @param node - Nodo.
 * @returns El nombre, o `undefined` si el nodo no es un identificador.
 */
function identifierName(node: Node): string | undefined {
  return node.type === 'Identifier' ? node.name : undefined;
}

/**
 * Valor de una cadena literal simple (entre comillas).
 *
 * @param node - Nodo.
 * @returns El texto, o `undefined` si el nodo no es una cadena literal.
 */
function literalValue(node: Node): string | undefined {
  return node.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined;
}

/**
 * Revisa un `@HostBinding('attr.aria-label')` cuyo miembro arranca con un texto literal.
 *
 * @param context - Contexto de la regla.
 * @param call - Llamada `HostBinding(…)` del decorador.
 */
function checkHostBinding(context: Rule.RuleContext, call: Rule.Node): void {
  const binding = hostBindingMember(call);
  if (binding === undefined || !isTextName(binding.target)) {
    return;
  }
  const literal = literalString(binding.value, context.sourceCode);
  if (literal !== undefined && hasLetters(literal.text)) {
    const texts = [{ offset: 0, text: literal.text }];
    reportTexts(context, binding.value, { texts, errors: [], start: literal.start });
  }
}

/**
 * Regla `dbm/no-literal-text`.
 *
 * En un `.html` (parseado con `TEMPLATE_PARSER`) revisa el archivo entero como plantilla; en TypeScript, los metadatos de
 * `@Component` y `@Directive` y los `@HostBinding`.
 */
const NO_LITERAL_TEXT: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Todo texto visible de una plantilla o un componente sale del catálogo de i18n.' },
    schema: [],
    messages: MESSAGES,
  },
  create(context) {
    if (context.filename.endsWith('.html')) {
      return {
        Program(node) {
          reportTexts(context, node, { ...templateTexts(context.sourceCode.text, context.filename), start: 0 });
        },
      };
    }
    return {
      [METADATA]: (node: Rule.Node) => {
        checkMetadata(context, node);
      },
      [HOST_BINDING]: (node: Rule.Node) => {
        checkHostBinding(context, node);
      },
    };
  },
};

/** Complemento `dbm` de ESLint con las reglas propias del repositorio. */
export const DBM_PLUGIN = { meta: { name: 'dbm' }, rules: { 'no-literal-text': NO_LITERAL_TEXT } };
