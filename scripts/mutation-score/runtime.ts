// Decide con el compilador de TypeScript si un archivo tiene código de ejecución: se transpila como lo haría el
// runner y se mira si quedó algo más que el «export {}» que TypeScript deja en un módulo de solo tipos o el «"use
// strict";» que deja en un archivo que no es módulo. Así un puerto
// (interfaces, `export type`, declaraciones `declare`) no cuenta como código que Stryker debió mutar.
import ts from 'typescript';

const TRANSPILE_OPTIONS: ts.CompilerOptions = {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ESNext,
  removeComments: true,
  // Sin verbatimModuleSyntax: las importaciones que solo traen tipos se borran, como en el código que corre.
  verbatimModuleSyntax: false,
};

/**
 * Indica si una sentencia del JS transpilado es el «export {}» vacío que TypeScript deja en un módulo.
 *
 * @param statement - Sentencia de primer nivel de la salida transpilada.
 * @returns `true` si es una exportación sin origen y sin nombres. `false` en cualquier otro caso.
 *
 * Por qué: TypeScript agrega esa sentencia para marcar el archivo como módulo, aunque no quede código. Si no se
 * descarta, un archivo de solo tipos pasaría por tener código de ejecución.
 */
function isEmptyModuleMarker(statement: ts.Statement): boolean {
  if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier !== undefined) {
    return false;
  }
  const clause = statement.exportClause;
  return clause !== undefined && ts.isNamedExports(clause) && clause.elements.length === 0;
}

// Un archivo que no es módulo (sin import ni export) sale con la directiva «"use strict";» aunque no tenga código: una
// sentencia que es solo un string no hace nada al ejecutarse.
/**
 * Indica si una sentencia es un texto suelto, como la directiva «"use strict";» que TypeScript deja al transpilar.
 *
 * @param statement - Sentencia de primer nivel de la salida transpilada.
 * @returns `true` si la sentencia es una expresión formada solo por un literal de texto.
 *
 * Por qué: un texto suelto no hace nada al ejecutarse, así que no es código de ejecución. Se acepta cualquier texto y
 * no solo «use strict», porque el efecto en ejecución es el mismo.
 * Complejidad: O(1).
 */
const isDirective = (statement: ts.Statement): boolean =>
  ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression);

/**
 * Indica si una sentencia transpilada no deja código de ejecución: el marcador de módulo vacío o una directiva.
 *
 * @param statement - Sentencia de primer nivel de la salida transpilada.
 * @returns `true` si `isEmptyModuleMarker` o `isDirective` la aceptan. `false` en cualquier otro caso.
 *
 * Por qué: `hasRuntimeCode` tiene que descartar las dos sentencias que TypeScript agrega sin código. Si no se
 * descartan, un archivo de solo tipos pasaría por tener código.
 * Complejidad: O(1).
 */
const emitsNothing = (statement: ts.Statement): boolean => isEmptyModuleMarker(statement) || isDirective(statement);

/**
 * Indica si un archivo TS tiene código de ejecución: alguna sentencia que sobreviva a la transpilación.
 *
 * @param fileName - Nombre del archivo, con su extensión. La transpilación lo usa para elegir cómo leer el texto.
 * @param text - Contenido completo del archivo.
 * @returns `true` si queda al menos una sentencia además del «export {}» de módulo y de las directivas. `false`
 * para un archivo de solo tipos, como un puerto.
 *
 * Efectos: ninguno; la transpilación corre en memoria. No lanza por errores de tipos, así que un archivo con
 * errores de tipos se evalúa igual.
 *
 * Por qué: se transpila con las mismas opciones que el runner, sin `verbatimModuleSyntax`, para que las importaciones
 * de solo tipos se borren como en el código que corre. Así el resultado coincide con lo que se ejecuta.
 * Complejidad: O(c); n = c, caracteres del archivo (una transpilación y un parseo de su salida).
 */
export function hasRuntimeCode(fileName: string, text: string): boolean {
  const output = ts.transpileModule(text, { fileName, compilerOptions: TRANSPILE_OPTIONS }).outputText;
  const emitted = ts.createSourceFile(`${fileName}.js`, output, ts.ScriptTarget.ESNext);
  return !emitted.statements.every(emitsNothing);
}
