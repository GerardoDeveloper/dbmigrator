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
// designado. La regla base también exime `@virtual`, porque para JSDoc es sinónimo de `@abstract`, y eso sigue así en
// las funciones sincrónicas, que revisa ella. La parte async no lo exime: en TSDoc significa «se puede sobrescribir»,
// no «abstracto».
const SKIP_TAGS = ['throws', 'exception', 'abstract', 'type'];
const RULE_NAME = 'require-throws';
const MESSAGE = 'Missing JSDoc @throws declaration.';

/**
 * Indica si un valor es un nodo del AST: un objeto no nulo con una propiedad `type` de texto.
 *
 * Por qué: `throwEscapes` recorre hijos que pueden ser `undefined`, arreglos o valores sin tipo. La guarda deja que
 * TypeScript estreche el valor sin usar `as`.
 *
 * @param value - Valor a revisar. Puede ser de cualquier tipo.
 * @returns `true` si `value` es un nodo; `false` en cualquier otro caso.
 */
function isAstNode(value: unknown): value is AstNode {
  return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}

/**
 * Lista los hijos de un nodo que pueden contener un `throw`, según las claves de visita del lenguaje.
 *
 * Por qué: un `try` con `catch` atrapa lo que lanza su bloque. Si el `try` tiene `catch`, solo siguen el `catch` y el
 * `finally`, y el bloque se descarta.
 *
 * @param node - Nodo del AST cuyos hijos se listan.
 * @param visitorKeys - Claves de visita de ESLint, que dicen qué propiedades de cada tipo de nodo son hijos.
 * @returns Los hijos, con los arreglos aplanados. Puede incluir `undefined` y valores que no son nodos.
 */
function childrenOf(node: AstNode, visitorKeys: SourceCode.VisitorKeys): unknown[] {
  // Un try con catch atrapa lo que lanza su bloque: solo el catch y el finally pueden dejar salir un error.
  const caught = node.type === 'TryStatement' && isAstNode(Reflect.get(node, 'handler'));
  const keys = caught ? ['handler', 'finalizer'] : (visitorKeys[node.type] ?? []);
  return keys.flatMap((key): unknown[] => {
    const child: unknown = Reflect.get(node, key);
    return Array.isArray(child) ? Array.from<unknown>(child) : [child];
  });
}

/**
 * Indica si un `throw` del cuerpo puede salir de la función, sin contar los de funciones o clases anidadas.
 *
 * Por qué: la regla de la librería exime a las funciones async, porque su error sale como rechazo de la promesa. Esta
 * búsqueda dice si ese rechazo existe, para pedir `@throws` solo cuando hace falta.
 *
 * @param body - Cuerpo de la función, tal como lo deja ESLint en `node.body`. Puede ser cualquier valor.
 * @param visitorKeys - Claves de visita de ESLint, para bajar por los hijos de cada nodo (ver `childrenOf`).
 * @returns `true` si algún `throw` alcanzable sale de la función; `false` si no hay ninguno.
 *
 * Complejidad: O(n) tiempo y memoria; n = nodos del cuerpo. Usa una pila explícita, así un cuerpo muy anidado no
 * desborda la pila de llamadas.
 */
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

/**
 * Reporta una función async que lanza y no declara `@throws`.
 *
 * Por qué: la regla base no mira las funciones async. Este visitante usa las mismas exenciones que ella, sin la de los
 * métodos especiales, y salta las etiquetas que ya documentan el error (`SKIP_TAGS`).
 *
 * @param context - Visitante de `iterateJsdoc`: nodo, informe, código fuente y utilidades de la función.
 *
 * Efectos: informa `MESSAGE` con `report` una vez por función. No modifica el AST ni el código.
 */
const checkAsyncThrows: JsdocVisitor = ({ node, report, sourceCode, utils }) => {
  // avoidDocs(false): las mismas exenciones que la regla de la librería, sin la de los métodos especiales.
  if (node === null || !utils.isAsync() || utils.hasATag(SKIP_TAGS) || utils.avoidDocs(false)) {
    return;
  }
  if (throwEscapes(Reflect.get(node, 'body'), sourceCode.visitorKeys)) {
    report(MESSAGE);
  }
};

/**
 * Combina dos mapas de listeners de ESLint: si los dos escuchan el mismo selector, corren los dos, en ese orden.
 *
 * Por qué: ESLint toma un solo listener por selector. Sin esta combinación, el de la parte async pisaría al de la regla
 * base y sus avisos se perderían.
 *
 * @param first - Listeners que corren primero. No se modifican.
 * @param second - Listeners que corren después, con los mismos argumentos.
 * @returns Un objeto nuevo con los selectores de los dos. Ante un selector repetido, un listener que llama al de
 * `first` y después al de `second`.
 */
function mergeListeners(first: Rule.RuleListener, second: Rule.RuleListener): Rule.RuleListener {
  const merged: Rule.RuleListener = { ...first };
  for (const [selector, listener] of Object.entries(second)) {
    const previous = merged[selector];
    if (listener === undefined) {
      continue;
    }
    /**
     * Llama al listener anterior y después al nuevo, con los mismos argumentos y `this` en `undefined`.
     *
     * @param args - Argumentos que ESLint pasa al selector; se reenvían tal cual.
     */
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

/**
 * Devuelve el plugin con la regla `require-throws` extendida a las funciones async.
 *
 * Patrón: Decorator, porque extiende la regla a las funciones async sin copiar la librería ni cambiar el nombre que
 * muestran los avisos.
 *
 * @param plugin - Plugin de `eslint-plugin-jsdoc` que trae `require-throws` como objeto de regla de ESLint.
 * @returns Un plugin nuevo: el resto de sus reglas no cambia y `require-throws` queda decorada. No modifica el plugin
 * recibido.
 * @throws {TypeError} Si el plugin no trae `require-throws`, o la trae como función (formato antiguo de ESLint).
 */
export function withAsyncThrows(plugin: ESLint.Plugin): ESLint.Plugin {
  const base = plugin.rules?.[RULE_NAME];
  if (base === undefined || typeof base === 'function') {
    throw new TypeError(`El plugin no trae la regla ${RULE_NAME} en el formato actual de ESLint.`);
  }
  // La parte async comparte el esquema de opciones de la base: las dos leen las mismas opciones del bloque.
  const asyncThrows = iterateJsdoc(checkAsyncThrows, { contextDefaults: true, meta: { ...base.meta } });
  const decorated: Rule.RuleModule = {
    /**
     * Combina los listeners de la regla base con los de la parte async, para un mismo contexto de ESLint.
     *
     * @param context - Contexto de ESLint que recibe la regla. Lo usan las dos partes.
     * @returns Los listeners de `mergeListeners`: primero los de la base y después los de la parte async.
     */
    create: (context) => mergeListeners(base.create(context), asyncThrows.create(context)),
  };
  if (base.meta !== undefined) {
    decorated.meta = base.meta;
  }
  return { ...plugin, rules: { ...plugin.rules, [RULE_NAME]: decorated } };
}
