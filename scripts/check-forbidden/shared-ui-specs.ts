// Qué ejercita una prueba de shared-ui (015 FR-041, SC-011, T032(c)): las clases que renderiza con
// `TestBed.createComponent(X)` o en los `imports` de un anfitrión `@Component` del mismo archivo (si el archivo llama a
// `createComponent`), y las que instancia con `new X(…)` (lo que alcanza para un pipe). Es un control contra descuidos,
// no contra evasiones: sigue nombres importados, no flujo de datos. Se lee con el parser de TypeScript (L-010).
import { posix } from 'node:path';

import ts from 'typescript';

import { codeContextOf } from './test-apis.ts';
import { isTestCase, valueImportOf } from './test-cases.ts';

// Extensión opcional de un especificador («./button», «./button.ts» o «./button.js» apuntan al mismo archivo).
export const IMPORT_EXTENSION = /\.[cm]?[jt]s$/u;
// Alias del renderer en tsconfig.base.json («@renderer/*» → src/frontend/*).
const RENDERER_ALIAS = '@renderer/';
const FRONTEND_DIR = 'src/frontend/';
// Nombre de lo que importa o exporta un `default`.
export const DEFAULT_EXPORT = 'default';
const CREATE_COMPONENT = 'createComponent';
const HOST_DECORATOR = 'Component';
const HOST_IMPORTS = 'imports';

/** Lo que ejercita una prueba, como claves `<archivo sin extensión>#<nombre exportado>`. */
export interface Exercised {
  readonly rendered: ReadonlySet<string>;
  readonly instantiated: ReadonlySet<string>;
}

/** Nombres locales de una prueba: cada enlace con su clave y cada `* as m` con su archivo. */
interface Bindings {
  readonly names: Map<string, string>;
  readonly namespaces: Map<string, string>;
}

/** Expresiones candidatas que junta el recorrido; se resuelven al final, cuando ya se conocen todos los enlaces. */
interface Candidates {
  readonly apis: ReadonlySet<string>;
  readonly bindings: Bindings;
  readonly rendered: ts.Expression[];
  readonly hosted: ts.Expression[];
  readonly instantiated: ts.Expression[];
  hasCase: boolean;
  createsComponent: boolean;
}

/**
 * Archivo al que apunta un especificador, sin extensión, si es del renderer.
 *
 * @param specifier - Texto del especificador del import o de la reexportación.
 * @param fromPath - Ruta del archivo que lo escribe, relativa a la raíz y con «/».
 * @returns La ruta relativa a la raíz sin extensión, para una ruta relativa o el alias `@renderer/`; `undefined` para un
 * paquete u otro alias.
 */
export function importTarget(specifier: string, fromPath: string): string | undefined {
  if (specifier.startsWith('.')) {
    return posix.join(posix.dirname(fromPath), specifier).replace(IMPORT_EXTENSION, '');
  }
  return specifier.startsWith(RENDERER_ALIAS)
    ? `${FRONTEND_DIR}${specifier.slice(RENDERER_ALIAS.length)}`.replace(IMPORT_EXTENSION, '')
    : undefined;
}

/**
 * Archivo y cláusula de un import de valor de nivel superior, si es de un archivo del renderer.
 *
 * @param statement - Sentencia de nivel superior.
 * @param path - Ruta de la prueba, para resolver el especificador.
 * @returns El archivo sin extensión y la cláusula; `undefined` para un import sin nombres, de tipos o de un paquete.
 */
function importOf(statement: ts.Statement, path: string): { target: string; clause: ts.ImportClause } | undefined {
  const specifier = ts.isImportDeclaration(statement) ? valueImportOf(statement) : undefined;
  const target = specifier === undefined ? undefined : importTarget(specifier, path);
  const clause = ts.isImportDeclaration(statement) ? statement.importClause : undefined;
  return target === undefined || clause === undefined ? undefined : { target, clause };
}

/**
 * Suma a `bindings` los enlaces de valor de un import de nivel superior de la prueba.
 *
 * @param statement - Sentencia de nivel superior.
 * @param path - Ruta de la prueba, para resolver el especificador.
 * @param bindings - Destino: `default` y cada especificador sin `type` por su nombre local, y `* as m` aparte.
 */
function addImport(statement: ts.Statement, path: string, bindings: Bindings): void {
  const found = importOf(statement, path);
  if (found === undefined) {
    return;
  }
  const { target, clause } = found;
  if (clause.name !== undefined) {
    bindings.names.set(clause.name.text, `${target}#${DEFAULT_EXPORT}`);
  }
  const named = clause.namedBindings;
  if (named !== undefined && ts.isNamespaceImport(named)) {
    bindings.namespaces.set(named.name.text, target);
  } else if (named !== undefined) {
    for (const element of named.elements.filter((e) => !e.isTypeOnly)) {
      bindings.names.set(element.name.text, `${target}#${(element.propertyName ?? element.name).text}`);
    }
  }
}

/**
 * Suma los nombres de `const { A, B: C } = m`, si `m` es un `* as m` de la prueba.
 *
 * @param node - Declaración de variable.
 * @param bindings - Enlaces de la prueba; recibe cada nombre local con la clave `<archivo de m>#<propiedad>`.
 */
function addDestructuring(node: ts.VariableDeclaration, bindings: Bindings): void {
  const source = node.initializer !== undefined && ts.isIdentifier(node.initializer) ? node.initializer.text : '';
  const target = bindings.namespaces.get(source);
  if (target === undefined || !ts.isObjectBindingPattern(node.name)) {
    return;
  }
  for (const element of node.name.elements) {
    const property = element.propertyName ?? element.name;
    if (ts.isIdentifier(element.name) && ts.isIdentifier(property)) {
      bindings.names.set(element.name.text, `${target}#${property.text}`);
    }
  }
}

/**
 * Elementos de `imports: [...]` de un decorador `@Component({…})` escrito en la prueba (un anfitrión).
 *
 * @param node - Decorador.
 * @returns Las expresiones del arreglo; vacío si el decorador no es ese.
 */
function hostImports(node: ts.Decorator): readonly ts.Expression[] {
  const call = node.expression;
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.expression.text !== HOST_DECORATOR) {
    return [];
  }
  const options = call.arguments[0];
  const property = options !== undefined && ts.isObjectLiteralExpression(options) ? options.properties : [];
  const found = property.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === HOST_IMPORTS);
  const list = found !== undefined && ts.isPropertyAssignment(found) ? found.initializer : undefined;
  return list !== undefined && ts.isArrayLiteralExpression(list) ? list.elements : [];
}

/**
 * Anota en `found` lo que aporta un nodo: un caso, un `createComponent(X)`, un anfitrión, un `new X` o una
 * desestructuración de un `* as m`.
 *
 * @param node - Nodo del árbol de la prueba.
 * @param found - Candidatos acumulados, con las APIs de prueba (ver `codeContextOf`) y los enlaces, que pueden recibir
 * los de una desestructuración.
 */
function visit(node: ts.Node, found: Candidates): void {
  found.hasCase ||= isTestCase(node, found.apis);
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
    if (name === CREATE_COMPONENT && node.arguments[0] !== undefined) {
      found.createsComponent = true;
      found.rendered.push(node.arguments[0]);
    }
  } else if (ts.isDecorator(node)) {
    found.hosted.push(...hostImports(node));
  } else if (ts.isNewExpression(node)) {
    found.instantiated.push(node.expression);
  } else if (ts.isVariableDeclaration(node)) {
    addDestructuring(node, found.bindings);
  }
}

/**
 * Claves de las expresiones que nombran una clase importada: `X` o `m.X` de un `* as m`.
 *
 * @param expressions - Candidatos del recorrido.
 * @param bindings - Enlaces de la prueba.
 * @returns Las claves `<archivo sin extensión>#<nombre exportado>`; lo que no es un nombre importado no aporta.
 */
function keysOf(expressions: readonly ts.Expression[], bindings: Bindings): string[] {
  const keys: string[] = [];
  for (const expression of expressions) {
    let key: string | undefined;
    if (ts.isIdentifier(expression)) {
      key = bindings.names.get(expression.text);
    } else if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)) {
      const target = bindings.namespaces.get(expression.expression.text);
      key = target === undefined ? undefined : `${target}#${expression.name.text}`;
    }
    if (key !== undefined) {
      keys.push(key);
    }
  }
  return keys;
}

/**
 * Lo que una prueba renderiza o instancia de los archivos del renderer, si tiene al menos un caso.
 *
 * @param path - Ruta de la prueba, relativa a la raíz y con «/».
 * @param text - Contenido de la prueba.
 * @returns Las claves renderizadas (por `createComponent` o por los `imports` de un anfitrión, si el archivo llama a
 * `createComponent`) y las instanciadas con `new`; ambas vacías si la prueba no declara ningún caso.
 *
 * Complejidad: O(c), c = nodos del árbol; un solo recorrido con pila explícita, sin recursión.
 */
export function exercisedBy(path: string, text: string): Exercised {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const apis = codeContextOf(file).testApis;
  const bindings: Bindings = { names: new Map(), namespaces: new Map() };
  for (const statement of file.statements) {
    addImport(statement, path, bindings);
  }
  const found: Candidates = {
    apis,
    bindings,
    rendered: [],
    hosted: [],
    instantiated: [],
    hasCase: false,
    createsComponent: false,
  };
  const pending: ts.Node[] = [file];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    visit(node, found);
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  if (!found.hasCase) {
    return { rendered: new Set(), instantiated: new Set() };
  }
  const rendered = keysOf(found.createsComponent ? [...found.rendered, ...found.hosted] : found.rendered, bindings);
  return { rendered: new Set(rendered), instantiated: new Set(keysOf(found.instantiated, bindings)) };
}
