// jsdoc/require-throws para funciones async, en check:docs (011 T010, documentation-standard.md punto 3). La regla de
// eslint-plugin-jsdoc exime a las funciones async, porque lo que lanzan sale como rechazo de la promesa; el estándar
// pide documentar ese error igual, con @throws, y un pipeline es async. Este módulo decora la regla de la librería:
// mismo nombre, mismas opciones y mismo mensaje, y además revisa las funciones async.
import type { ESLint, Rule, SourceCode } from 'eslint';
import iterateJsdoc, { type JsdocVisitor } from 'eslint-plugin-jsdoc/iterateJsdoc.js';

interface AstNode {
  readonly type: string;
}

// Lo que se lanza adentro de estos nodos no sale de la función que se revisa: otra función o el cuerpo de una clase.
const BOUNDARIES: ReadonlySet<string> = new Set([
  'ArrowFunctionExpression',
  'FunctionDeclaration',
  'FunctionExpression',
  'ClassBody',
]);
// Etiquetas que ya documentan el error, o que eximen como en la regla de la librería: un método abstracto o un tipo
// designado. `@virtual` no exime: en TSDoc significa «se puede sobrescribir», no «abstracto».
const SKIP_TAGS = ['throws', 'exception', 'abstract', 'type'];
const RULE_NAME = 'require-throws';
const MESSAGE = 'Missing JSDoc @throws declaration.';

function isAstNode(value: unknown): value is AstNode {
  return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}

function childrenOf(node: AstNode, visitorKeys: SourceCode.VisitorKeys): unknown[] {
  // Un try con catch atrapa lo que lanza su bloque: solo el catch y el finally pueden dejar salir un error.
  const caught = node.type === 'TryStatement' && isAstNode(Reflect.get(node, 'handler'));
  const keys = caught ? ['handler', 'finalizer'] : (visitorKeys[node.type] ?? []);
  return keys.flatMap((key): unknown[] => {
    const child: unknown = Reflect.get(node, key);
    return Array.isArray(child) ? Array.from<unknown>(child) : [child];
  });
}

function throwEscapes(body: unknown, visitorKeys: SourceCode.VisitorKeys): boolean {
  const pending: unknown[] = [body];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!isAstNode(node) || BOUNDARIES.has(node.type)) {
      continue;
    }
    if (node.type === 'ThrowStatement') {
      return true;
    }
    pending.push(...childrenOf(node, visitorKeys));
  }
  return false;
}

const checkAsyncThrows: JsdocVisitor = ({ node, report, sourceCode, utils }) => {
  // avoidDocs(false): las mismas exenciones que la regla de la librería, sin la de los métodos especiales.
  if (node === null || !utils.isAsync() || utils.hasATag(SKIP_TAGS) || utils.avoidDocs(false)) {
    return;
  }
  if (throwEscapes(Reflect.get(node, 'body'), sourceCode.visitorKeys)) {
    report(MESSAGE);
  }
};

function mergeListeners(first: Rule.RuleListener, second: Rule.RuleListener): Rule.RuleListener {
  const merged: Rule.RuleListener = { ...first };
  for (const [selector, listener] of Object.entries(second)) {
    const previous = merged[selector];
    if (listener === undefined) {
      continue;
    }
    merged[selector] =
      previous === undefined
        ? listener
        : (...args: unknown[]): void => {
            Reflect.apply(previous, undefined, args);
            Reflect.apply(listener, undefined, args);
          };
  }
  return merged;
}

// Patrón: Decorator, porque extiende jsdoc/require-throws a las funciones async sin copiar la librería ni cambiar el
// nombre de la regla que muestran los avisos.
export function withAsyncThrows(plugin: ESLint.Plugin): ESLint.Plugin {
  const base = plugin.rules?.[RULE_NAME];
  if (base === undefined || typeof base === 'function') {
    throw new TypeError(`El plugin no trae la regla ${RULE_NAME} en el formato actual de ESLint.`);
  }
  // La parte async comparte el esquema de opciones de la base: las dos leen las mismas opciones del bloque.
  const asyncThrows = iterateJsdoc(checkAsyncThrows, { contextDefaults: true, meta: { ...base.meta } });
  const decorated: Rule.RuleModule = {
    create: (context) => mergeListeners(base.create(context), asyncThrows.create(context)),
  };
  if (base.meta !== undefined) {
    decorated.meta = base.meta;
  }
  return { ...plugin, rules: { ...plugin.rules, [RULE_NAME]: decorated } };
}
