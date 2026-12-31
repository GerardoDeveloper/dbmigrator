// Singletons globales en TS (015 T029, FR-037): un `getInstance`, un campo estático mutable o estado mutable de módulo
// (`let` o `var` de módulo, o una colección o un acumulador vacío de módulo sin tipo de solo lectura). La instancia única
// se crea en el composition root y se inyecta, así que los archivos `composition-root.ts` quedan fuera de las reglas de
// estado (no de `getInstance`). Se permite lo que no es estado compartido: constantes, `InjectionToken`, inyectables de
// Angular con `providedIn: 'root'` (los crea el inyector), mapas `const` con tipo `ReadonlyMap` o `as const` y cachés
// locales a una función. Es un control contra descuidos: no sigue alias ni mutaciones de objetos.
import ts from 'typescript';

// Solo el código de producto: las pruebas usan estado de módulo para sus `beforeAll`, y los modelos de tla-ts lo exigen.
const PRODUCT_ROOT = 'src/';
const EXCLUDED_ROOTS: readonly string[] = ['src/backend/tla-tsTest/'];
const TEST_FILE = /\.(?:spec|test)\.[cm]?[jt]sx?$|\.d\.ts$/u;
const COMPOSITION_ROOT = /(?:^|\/)composition-root\.[cm]?[jt]s$/u;
// Accesos de un Singleton clásico, en cualquier grafía.
const INSTANCE_ACCESSOR = /^get_?instance$/iu;
// Colecciones y fuentes de estado que, a nivel de módulo, son un caché, un registro o un estado global.
const MUTABLE_CONSTRUCTORS: ReadonlySet<string> = new Set([
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'Array',
  'Subject',
  'BehaviorSubject',
  'ReplaySubject',
  'EventEmitter',
]);
// Funciones que crean estado mutable: una señal de Angular de módulo es estado global, fuera del inyector.
const MUTABLE_FACTORIES: ReadonlySet<string> = new Set(['signal', 'linkedSignal']);
// Tipos de solo lectura que permiten un mapa o una lista de módulo.
const READONLY_TYPES: ReadonlySet<string> = new Set(['ReadonlyMap', 'ReadonlySet', 'ReadonlyArray', 'Readonly']);

/**
 * Alcance de la regla para un archivo.
 */
export interface SingletonScope {
  /** `true` si se buscan `getInstance` (todo el código de producto). */
  readonly accessors: boolean;
  /** `true` si además se busca estado mutable de módulo y estático (todo salvo el composition root). */
  readonly state: boolean;
}

/**
 * Decide qué reglas de singleton valen para un archivo.
 *
 * @param path - Ruta con `/`, relativa a la raíz del repositorio.
 * @returns `undefined` fuera del código de producto (pruebas, scripts, modelos de tla-ts); si no, el alcance.
 */
export function singletonScope(path: string): SingletonScope | undefined {
  const product = path.startsWith(PRODUCT_ROOT) && !EXCLUDED_ROOTS.some((root) => path.startsWith(root));
  if (!product || TEST_FILE.test(path)) {
    return undefined;
  }
  return { accessors: true, state: !COMPOSITION_ROOT.test(path) };
}

/**
 * Indica si un nodo tiene un modificador.
 *
 * @param node - Declaración a revisar.
 * @param kind - Modificador buscado (`static`, `readonly`, `declare`).
 * @returns `true` si el modificador está.
 */
const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some((modifier) => modifier.kind === kind) ?? false);

/**
 * Indica si un tipo declarado es de solo lectura: `ReadonlyMap`, `Readonly<…>`, `readonly T[]` y similares.
 *
 * @param type - Tipo anotado o de una aserción, o `undefined` si no hay.
 * @returns `true` si el tipo no deja mutar el valor desde el tipo.
 */
function isReadonlyType(type: ts.TypeNode | undefined): boolean {
  if (type === undefined) {
    return false;
  }
  if (ts.isTypeOperatorNode(type)) {
    return type.operator === ts.SyntaxKind.ReadonlyKeyword;
  }
  return ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && READONLY_TYPES.has(type.typeName.text);
}

/**
 * Quita los paréntesis, `as` y `satisfies` de un valor inicial.
 *
 * @param initializer - Valor inicial.
 * @returns La expresión de adentro, o `undefined` si una aserción la declara de solo lectura (`as const`,
 * `as ReadonlyMap<…>`).
 */
function unwrapValue(initializer: ts.Expression): ts.Expression | undefined {
  let value = initializer;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) {
    if (ts.isAsExpression(value) && (ts.isConstTypeReference(value.type) || isReadonlyType(value.type))) {
      return undefined;
    }
    value = value.expression;
  }
  return value;
}

/**
 * Indica si una expresión crea estado mutable: una colección, una fuente de eventos, una señal o un acumulador vacío.
 *
 * @param value - Expresión ya sin envoltorios.
 * @returns `true` para `new Map()`, `new Set(…)`, `new BehaviorSubject(…)`, `signal(…)`, `[]` o `{}`. Una lista o un
 * objeto con elementos son datos constantes, no un acumulador.
 */
function createsState(value: ts.Expression): boolean {
  if (ts.isNewExpression(value) || ts.isCallExpression(value)) {
    const names = ts.isNewExpression(value) ? MUTABLE_CONSTRUCTORS : MUTABLE_FACTORIES;
    return ts.isIdentifier(value.expression) && names.has(value.expression.text);
  }
  if (ts.isArrayLiteralExpression(value)) {
    return value.elements.length === 0;
  }
  return ts.isObjectLiteralExpression(value) && value.properties.length === 0;
}

/**
 * Indica si un valor inicial es estado mutable sin tipo de solo lectura.
 *
 * @param initializer - Valor inicial de la constante o del campo.
 * @param declared - Tipo anotado en la declaración, si hay.
 * @returns `true` si `createsState` lo acepta y ni la anotación ni una aserción lo declaran de solo lectura
 * (`ReadonlyMap`, `readonly T[]`, `Readonly<…>`, `as const`).
 */
function isMutableValue(initializer: ts.Expression | undefined, declared: ts.TypeNode | undefined): boolean {
  if (initializer === undefined || isReadonlyType(declared)) {
    return false;
  }
  const value = unwrapValue(initializer);
  return value !== undefined && createsState(value);
}

/**
 * Indica si una sentencia de variables declara estado mutable de módulo.
 *
 * @param statement - Sentencia de variables.
 * @returns `true` si está en el nivel del módulo (o de un `namespace`), no es `declare`, y es `let`/`var` o una
 * constante con una colección o un acumulador mutable.
 */
function isModuleState(statement: ts.VariableStatement): boolean {
  const atModule = ts.isSourceFile(statement.parent) || ts.isModuleBlock(statement.parent);
  if (!atModule || hasModifier(statement, ts.SyntaxKind.DeclareKeyword)) {
    return false;
  }
  const list = statement.declarationList;
  if ((list.flags & ts.NodeFlags.BlockScoped) === 0 || (list.flags & ts.NodeFlags.Let) !== 0) {
    return true;
  }
  return list.declarations.some((declaration) => isMutableValue(declaration.initializer, declaration.type));
}

/**
 * Indica si un campo de clase es estático y mutable: sin `readonly`, o `readonly` con una colección mutable.
 *
 * @param property - Campo de clase.
 * @returns `true` para «static instance?: X», «static count = 0» o «static readonly cache = new Map()».
 */
function isStaticState(property: ts.PropertyDeclaration): boolean {
  if (!hasModifier(property, ts.SyntaxKind.StaticKeyword) || hasModifier(property, ts.SyntaxKind.DeclareKeyword)) {
    return false;
  }
  return !hasModifier(property, ts.SyntaxKind.ReadonlyKeyword) || isMutableValue(property.initializer, property.type);
}

/**
 * Lee el nombre declarado por una función, un método, un campo o una variable.
 *
 * @param node - Nodo del árbol.
 * @returns El nombre, o `undefined` si el nodo no declara un nombre legible.
 */
function declaredName(node: ts.Node): string | undefined {
  const named =
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isVariableDeclaration(node);
  const name = named ? node.name : undefined;
  return name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;
}

/**
 * Indica si un nodo declara un singleton global según el alcance del archivo.
 *
 * @param node - Nodo del árbol, con `parent` armado.
 * @param scope - Alcance que devolvió `singletonScope` para el archivo.
 * @returns `true` si hay que informar `global-singleton`.
 *
 * Complejidad: O(d) por nodo; d = declaraciones de la sentencia o modificadores del campo.
 */
export function singletonRule(node: ts.Node, scope: SingletonScope): boolean {
  if (scope.accessors && INSTANCE_ACCESSOR.test(declaredName(node) ?? '')) {
    return true;
  }
  if (!scope.state) {
    return false;
  }
  if (ts.isVariableStatement(node)) {
    return isModuleState(node);
  }
  return ts.isPropertyDeclaration(node) && isStaticState(node);
}
