// Qué nombres de un archivo son una API de prueba de Vitest, para la regla de modificadores (code-rules.ts). Los
// globales de Vitest no están activados (vitest.config.ts no fija `globals`), así que en el código del producto la API
// solo llega por un import de 'vitest' (estático, dinámico o con require). En los archivos de prueba se cuentan además
// los nombres de siempre aunque no se importen: ahí `it`, `test` o `bench` son siempre la API.
import ts from 'typescript';

import { chainReads, memberName, rootIdentifier, withoutParentheses } from './member-chain.ts';

// APIs de prueba que exporta 'vitest' en la versión 5: un import de cualquiera de ellas, con o sin alias, cuenta.
const VITEST_EXPORTS: ReadonlySet<string> = new Set(['it', 'test', 'describe', 'suite']);
// Nombres que cuentan sin import en un archivo de prueba: los exportados más `bench`, que Vitest 5 pasa por el contexto
// de la prueba («({ bench }) => …») y Vitest 4 exportaba.
const TEST_FILE_APIS: ReadonlySet<string> = new Set([...VITEST_EXPORTS, 'bench']);
const VITEST_MODULE = 'vitest';
// Archivos de prueba: todo tests/ y los que Vitest o Angular reconocen por su sufijo en cualquier carpeta.
const TEST_FILE_SUFFIX = /\.(?:test|spec|bench)\.[cm]?[jt]sx?$/u;

/**
 * Lo que las reglas de código necesitan saber del archivo entero. Lo arma `codeContextOf` una vez por archivo.
 *
 * Por qué: un `describe.skip` sobre un objeto propio no es una prueba salteada. Para distinguirlo hay que saber
 * qué nombres locales vienen de Vitest, y eso solo se sabe al leer los imports del archivo.
 */
export interface CodeContext {
  /**
   * Nombres locales que apuntan a una API de prueba de Vitest: los importados, los de siempre en un archivo de prueba,
   * los armados con `.extend(...)` sobre otra API y el contexto que recibe el callback de una prueba
   * (`(ctx) => …`).
   */
  readonly testApis: ReadonlySet<string>;
  /** Nombres locales de la `skip` desestructurada del contexto de una prueba (`({ skip }) => …`). */
  readonly contextSkips: ReadonlySet<string>;
}

/**
 * Agrega a `apis` los nombres locales con los que el archivo usa las APIs de prueba de Vitest.
 *
 * @param statement - Declaración de importación desde 'vitest'.
 * @param apis - Conjunto a completar. Se modifica en el lugar: es el mismo que arma `codeContextOf`.
 *
 * Efectos: agrega nombres a `apis`. Con un namespace agrega el nombre del namespace, porque «v.it.skip» empieza en
 * «v». Con imports nombrados agrega el nombre local solo si el nombre original es una API de prueba: «it as spec»
 * agrega «spec», y «expect» no agrega nada.
 *
 * Por qué: sin los alias, un `spec.skip(...)` no se reconocería como prueba salteada.
 * Complejidad: O(i); n = i, nombres importados de 'vitest'.
 */
function addVitestAliases(statement: ts.ImportDeclaration, apis: Set<string>): void {
  const bindings = statement.importClause?.namedBindings;
  if (bindings === undefined) {
    return;
  }
  if (ts.isNamespaceImport(bindings)) {
    apis.add(bindings.name.text);
    return;
  }
  for (const element of bindings.elements) {
    if (VITEST_EXPORTS.has((element.propertyName ?? element.name).text)) {
      apis.add(element.name.text);
    }
  }
}

/**
 * Indica si un nodo es el texto del módulo 'vitest', como el argumento de un import o de un `require`.
 *
 * @param node - Nodo a evaluar, o `undefined` si la llamada no trae argumento.
 * @returns `true` solo para un literal de texto igual a 'vitest', con o sin sustituciones de plantilla. `false` para
 * cualquier otra expresión.
 *
 * Por qué: una expresión calculada no se puede asociar a Vitest sin ejecutar el código, así que no cuenta.
 */
const isVitestSpecifier = (node: ts.Node | undefined): boolean =>
  node !== undefined && ts.isStringLiteralLike(node) && node.text === VITEST_MODULE;

/**
 * Indica si una llamada carga un módulo en tiempo de ejecución: un import dinámico o una llamada a `require`.
 *
 * @param call - Llamada a evaluar.
 * @returns `true` para `import(...)` y para cualquier llamada a un identificador llamado `require`.
 *
 * Efectos: ninguno.
 *
 * Por qué: un import dinámico o un `require` pueden traer 'vitest' sin una sentencia `import`. El nombre `require` no
 * se resuelve por alcance: un `require` propio también cuenta. Es la opción conservadora, porque un falso positivo
 * solo agrega nombres de prueba.
 * Complejidad: O(1).
 */
const loadsModule = (call: ts.CallExpression): boolean =>
  call.expression.kind === ts.SyntaxKind.ImportKeyword ||
  (ts.isIdentifier(call.expression) && call.expression.text === 'require');

// Miembro de una API de prueba que devuelve otra API completa, con only y skip («test.extend({ … })»).
const EXTEND = 'extend';
// Función del contexto de una prueba que la saltea al ejecutar («ctx.skip()»).
const CONTEXT_SKIP = 'skip';
// Variantes por filas: su callback recibe primero la fila de datos, no el contexto.
const DATA_ROWS: ReadonlySet<string> = new Set(['each', 'for']);

/**
 * Una declaración «const name = root….extend(...)»: `name` es API si `root` lo es.
 *
 * Por qué: la API derivada solo se reconoce si su raíz ya es una API. Se guarda la raíz para resolverla al final,
 * cuando se conocen todas las APIs del archivo.
 */
interface Extension {
  /** Nombre local de la variable que recibe la API extendida. */
  readonly name: string;
  /** Identificador con el que empieza la cadena de `extend`. Puede ser otra API derivada. */
  readonly root: string;
}

/**
 * El primer parámetro del callback de una llamada que empieza en `root`: es el contexto si `root` es una API.
 *
 * Por qué: el contexto de una prueba trae su `skip`, que se puede llamar como función suelta. Para reconocerla hay
 * que leer el patrón del parámetro.
 */
interface Callback {
  /** Identificador con el que empieza la llamada, por ejemplo «test» en «test.skip(…)». */
  readonly root: string;
  /** Patrón del primer parámetro: un identificador («ctx») o una desestructuración (`{ skip }`). */
  readonly context: ts.BindingName;
}

/**
 * Lo que junta el recorrido del archivo, en orden de aparición, para resolverlo cuando se conocen todas las APIs.
 *
 * Por qué: una carga dinámica de 'vitest' puede aparecer después de la llamada que la usa. Por eso nada se resuelve
 * hasta terminar el recorrido.
 */
interface Findings {
  /** `true` si el archivo carga 'vitest' con `import()` o `require`, en cualquier lugar. */
  runtimeVitest: boolean;
  /** Declaraciones «const name = root….extend(...)», en orden de aparición. */
  readonly extensions: Extension[];
  /** Llamadas con un callback que tiene parámetros y no es una variante por filas, en orden de aparición. */
  readonly callbacks: Callback[];
}

/**
 * Reconoce una declaración «const name = root.extend(...)» y devuelve el nombre nuevo y la API de la que sale.
 *
 * @param declaration - Declaración de variable del archivo.
 * @returns `{ name, root }` si el nombre es un identificador y el inicializador es una llamada a `extend`, con punto
 * o con corchetes, sobre una cadena que empieza en un identificador. `undefined` en cualquier otro caso.
 *
 * Efectos: ninguno.
 *
 * Por qué: `test.extend({…})` crea otra API de prueba, con sus `only` y `skip`. Si la variable no se reconoce, sus
 * modificadores quedan sin marcar.
 * Complejidad: O(k); n = k, largo de la cadena del inicializador.
 */
function extensionOf(declaration: ts.VariableDeclaration): Extension | undefined {
  const init = declaration.initializer === undefined ? undefined : withoutParentheses(declaration.initializer);
  if (init === undefined || !ts.isIdentifier(declaration.name) || !ts.isCallExpression(init)) {
    return undefined;
  }
  const callee = withoutParentheses(init.expression);
  if (!ts.isPropertyAccessExpression(callee) && !ts.isElementAccessExpression(callee)) {
    return undefined;
  }
  const root = memberName(callee) === EXTEND ? rootIdentifier(callee.expression) : undefined;
  return root === undefined ? undefined : { name: declaration.name.text, root };
}

/**
 * Devuelve el primer callback de una llamada, con su primer parámetro y la API con la que empieza la cadena.
 *
 * @param call - Llamada a revisar.
 * @returns `{ root, context }` si la llamada trae una función (flecha o `function`) con al menos un parámetro y su
 * cadena empieza en un identificador. `undefined` en cualquier otro caso, también en una variante por filas (`each`
 * o `for`), donde el primer parámetro es la fila y no el contexto.
 *
 * Efectos: ninguno.
 *
 * Por qué: en `test(…, (ctx) => …)` el primer parámetro es el contexto de la prueba. Si la fila de
 * `test.each(rows)(…, (row) => …)` se tomara como contexto, `row` se marcaría como API.
 * Complejidad: O(a + k); n = a, argumentos de la llamada, y k, largo de la cadena.
 */
function callbackOf(call: ts.CallExpression): Callback | undefined {
  const callback = call.arguments.find(
    (argument): argument is ts.ArrowFunction | ts.FunctionExpression =>
      ts.isArrowFunction(argument) || ts.isFunctionExpression(argument),
  );
  const context = callback?.parameters[0]?.name;
  if (context === undefined || chainReads(call.expression, DATA_ROWS)) {
    return undefined;
  }
  const root = rootIdentifier(call.expression);
  return root === undefined ? undefined : { root, context };
}

/**
 * Junta en `findings` lo que aporta un nodo: una declaración con `extend`, una carga de 'vitest' o un callback.
 *
 * @param node - Nodo del árbol, en orden de aparición.
 * @param findings - Acumulador de `collect`. Se modifica en el lugar.
 *
 * Efectos: agrega a `findings.extensions` o a `findings.callbacks`, o marca `findings.runtimeVitest`. No recorre los
 * hijos: eso lo hace `collect`.
 *
 * Por qué: no resuelve nada. La resolución se hace en `addDerived`, cuando ya se leyó todo el archivo.
 * Complejidad: O(a + k) por nodo; n = a, argumentos de la llamada, y k, largo de la cadena.
 */
function visit(node: ts.Node, findings: Findings): void {
  if (ts.isVariableDeclaration(node)) {
    const extension = extensionOf(node);
    if (extension !== undefined) {
      findings.extensions.push(extension);
    }
    return;
  }
  if (!ts.isCallExpression(node)) {
    return;
  }
  if (loadsModule(node) && isVitestSpecifier(node.arguments[0])) {
    findings.runtimeVitest = true;
  }
  const callback = callbackOf(node);
  if (callback !== undefined) {
    findings.callbacks.push(callback);
  }
}

/**
 * Recorre el árbol del archivo y reúne lo que aporta cada nodo, en orden de aparición.
 *
 * @param file - Árbol del archivo, ya parseado. El recorrido empieza en su raíz.
 * @returns Los hallazgos del archivo, en un objeto nuevo.
 *
 * Efectos: ninguno fuera del objeto que devuelve. El recorrido usa una pila explícita, no recursión.
 *
 * Por qué: el orden de aparición importa para `addDerived`. En «const t2 = t1.extend()», `t1` tiene que estar antes
 * que `t2`. Por eso los hijos se apilan al revés, para salir en orden.
 * Complejidad: O(c); n = c, nodos del árbol.
 */
function collect(file: ts.SourceFile): Findings {
  const findings: Findings = { runtimeVitest: false, extensions: [], callbacks: [] };
  const pending: ts.Node[] = [file];
  const children: ts.Node[] = [];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    visit(node, findings);
    ts.forEachChild(node, (child) => {
      children.push(child);
    });
    // Los hijos se apilan al revés para recorrer en orden de aparición: «const t2 = t1.extend()» va después de t1.
    for (let child = children.pop(); child !== undefined; child = children.pop()) {
      pending.push(child);
    }
  }
  return findings;
}

/**
 * Agrega a `apis` o a `skips` los nombres locales que un parámetro de callback trae del contexto de una prueba.
 *
 * @param binding - Parámetro del callback: un identificador («ctx») o un patrón de objeto (`{ skip: omitir }`).
 * @param apis - Conjunto de APIs del archivo. Se modifica en el lugar.
 * @param skips - Conjunto de `skip` del contexto. Se modifica en el lugar.
 *
 * Efectos: un identificador se agrega a `apis`. Un patrón de objeto solo aporta a `skips` el nombre local de su
 * `skip`; los demás campos se ignoran, y un patrón de array no aporta nada.
 *
 * Por qué: un identificador de contexto es una API, porque «ctx.skip()» tiene que contar. La `skip` desestructurada
 * se llama como función suelta, así que se guarda aparte.
 * Complejidad: O(e); n = e, elementos del patrón.
 */
function addContext(binding: ts.BindingName, apis: Set<string>, skips: Set<string>): void {
  if (ts.isIdentifier(binding)) {
    apis.add(binding.text);
    return;
  }
  if (!ts.isObjectBindingPattern(binding)) {
    return;
  }
  for (const element of binding.elements) {
    const key = element.propertyName ?? element.name;
    if (ts.isIdentifier(key) && key.text === CONTEXT_SKIP && ts.isIdentifier(element.name)) {
      skips.add(element.name.text);
    }
  }
}

/**
 * Arma el contexto de las reglas de código de un archivo: los nombres locales de las APIs de prueba de Vitest y de la
 * `skip` tomada del contexto de una prueba.
 *
 * @param file - Árbol del archivo, ya parseado. Su `fileName` es la ruta relativa a la raíz, con «/».
 * @returns Conjuntos nuevos en cada llamada.
 *
 * Efectos: ninguno; el árbol no se modifica.
 *
 * Por qué: en un archivo de prueba (bajo `tests/` o con sufijo `.test`, `.spec` o `.bench`) los nombres de siempre
 * valen aunque no haya import. En el resto solo cuentan los importados de 'vitest' y los de una carga dinámica de
 * 'vitest'. Sobre esos se suman las APIs armadas con `.extend(...)`, en orden de aparición, y el primer parámetro del
 * callback de una llamada que empieza en una API (salvo `each` y `for`, que reciben la fila). No se resuelven alcances:
 * una API extendida que se importa de otro archivo no se reconoce. Así un `plan.skip` de dominio no se marca.
 *
 * Complejidad: O(c · k); n = c, nodos del árbol, y k, largo de las cadenas de llamadas (en la práctica, constante).
 */
export function codeContextOf(file: ts.SourceFile): CodeContext {
  const testFile = file.fileName.startsWith('tests/') || TEST_FILE_SUFFIX.test(file.fileName);
  const apis = new Set(testFile ? TEST_FILE_APIS : []);
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement) && isVitestSpecifier(statement.moduleSpecifier)) {
      addVitestAliases(statement, apis);
    }
  }
  const findings = collect(file);
  // Un import dinámico o un require de 'vitest' deja los nombres en variables propias («const { it } = await
  // import('vitest')»): ahí se cuentan los de siempre, como en un archivo de prueba.
  for (const name of findings.runtimeVitest ? TEST_FILE_APIS : []) {
    apis.add(name);
  }
  return { testApis: apis, contextSkips: addDerived(findings, apis) };
}

/**
 * Resuelve las APIs que dependen de otras: las armadas con `extend` y los contextos de los callbacks.
 *
 * @param findings - Lo que reunió `collect`, en orden de aparición.
 * @param apis - Conjunto de APIs del archivo. Se completa en el lugar.
 * @returns Los nombres locales de las `skip` tomadas del contexto de una prueba, en un conjunto nuevo.
 *
 * Efectos: agrega a `apis`. Los contextos se resuelven contra una copia de `apis` tomada antes de agregarlos.
 *
 * Por qué: un contexto no arma otra API ni otro contexto. Con la copia, un parámetro nunca sirve de raíz a otro
 * callback del mismo archivo.
 * Complejidad: O(e + a + p); n = e + a, hallazgos del archivo, y p, APIs del archivo.
 */
function addDerived(findings: Findings, apis: Set<string>): ReadonlySet<string> {
  for (const { name, root } of findings.extensions) {
    if (apis.has(root)) {
      apis.add(name);
    }
  }
  // Los contextos se resuelven al final: no son una API desde la que se arme otra API ni otro contexto.
  const roots = new Set(apis);
  const contextSkips = new Set<string>();
  for (const { root, context } of findings.callbacks) {
    if (roots.has(root)) {
      addContext(context, apis, contextSkips);
    }
  }
  return contextSkips;
}
