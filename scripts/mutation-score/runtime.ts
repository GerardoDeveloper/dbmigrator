// Decide con el compilador de TypeScript si un archivo tiene código de ejecución: se transpila como lo haría el
// runner y se mira si quedó algo más que el «export {}» que TypeScript deja en un módulo de solo tipos. Así un puerto
// (interfaces, `export type`, declaraciones `declare`) no cuenta como código que Stryker debió mutar.
import ts from 'typescript';

const TRANSPILE_OPTIONS: ts.CompilerOptions = {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ESNext,
  removeComments: true,
  // Sin verbatimModuleSyntax: las importaciones que solo traen tipos se borran, como en el código que corre.
  verbatimModuleSyntax: false,
};

// Indica si una sentencia del JS transpilado es el «export {}» vacío que marca el archivo como módulo.
function isEmptyModuleMarker(statement: ts.Statement): boolean {
  if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier !== undefined) {
    return false;
  }
  const clause = statement.exportClause;
  return clause !== undefined && ts.isNamedExports(clause) && clause.elements.length === 0;
}

// Indica si un archivo TS tiene código de ejecución (cualquier sentencia que sobreviva a la transpilación).
// Complejidad: O(c), c = caracteres del archivo (una transpilación y un parseo de su salida).
export function hasRuntimeCode(fileName: string, text: string): boolean {
  const output = ts.transpileModule(text, { fileName, compilerOptions: TRANSPILE_OPTIONS }).outputText;
  const emitted = ts.createSourceFile(`${fileName}.js`, output, ts.ScriptTarget.ESNext);
  return !emitted.statements.every(isEmptyModuleMarker);
}
