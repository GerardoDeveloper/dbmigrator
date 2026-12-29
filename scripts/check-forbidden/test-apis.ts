// Qué nombres de un archivo son una API de prueba de Vitest, para la regla de modificadores (code-rules.ts). Los
// globales de Vitest no están activados (vitest.config.ts no fija `globals`), así que en el código del producto la API
// solo llega por un import de 'vitest' (estático, dinámico o con require). En los archivos de prueba se cuentan además
// los nombres de siempre aunque no se importen: ahí `it`, `test` o `bench` son siempre la API.
import ts from 'typescript';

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
  /** Nombres locales que apuntan a una API de prueba de Vitest. */
  readonly testApis: ReadonlySet<string>;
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

const isVitestSpecifier = (node: ts.Node | undefined): boolean =>
  node !== undefined && ts.isStringLiteralLike(node) && node.text === VITEST_MODULE;

const loadsModule = (call: ts.CallExpression): boolean =>
  call.expression.kind === ts.SyntaxKind.ImportKeyword ||
  (ts.isIdentifier(call.expression) && call.expression.text === 'require');

function loadsVitestAtRuntime(file: ts.SourceFile): boolean {
  const pending: ts.Node[] = [file];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    if (ts.isCallExpression(node) && loadsModule(node) && isVitestSpecifier(node.arguments[0])) {
      return true;
    }
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  return false;
}

/**
 * Arma el contexto de las reglas de código de un archivo: los nombres locales de las APIs de prueba de Vitest.
 *
 * @param file - Árbol del archivo, ya parseado. Su `fileName` es la ruta relativa a la raíz, con «/».
 * @returns Un conjunto nuevo en cada llamada.
 *
 * Complejidad: O(s + i) en un archivo de prueba; O(c) en el resto, por la búsqueda de un import dinámico; n = s + i
 * o c, con s sentencias de primer nivel, i nombres importados de 'vitest' y c nodos del árbol.
 */
export function codeContextOf(file: ts.SourceFile): CodeContext {
  const testFile = file.fileName.startsWith('tests/') || TEST_FILE_SUFFIX.test(file.fileName);
  const apis = new Set(testFile ? TEST_FILE_APIS : []);
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement) && isVitestSpecifier(statement.moduleSpecifier)) {
      addVitestAliases(statement, apis);
    }
  }
  // Un import dinámico o un require de 'vitest' deja los nombres en variables propias («const { it } = await
  // import('vitest')»): ahí se cuentan los de siempre, como en un archivo de prueba.
  if (!testFile && loadsVitestAtRuntime(file)) {
    for (const name of TEST_FILE_APIS) {
      apis.add(name);
    }
  }
  return { testApis: apis };
}
