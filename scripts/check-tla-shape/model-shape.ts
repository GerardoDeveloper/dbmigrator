// Forma de un modelo de tla-ts (015 T034, FR-043), leída con el parser de TypeScript (L-010) y como lista de lo
// permitido (L-020): un modelo autocontenido cuyas únicas exportaciones en tiempo de ejecución son funciones
// síncronas de las formas de export-kind.ts, con al menos una acción y al menos un invariante o una propiedad. Lo que
// tla-ts saltearía en silencio (un invariante con parámetros, una función async, un `export { … }`) se rechaza acá,
// antes de correr tla.
import ts from 'typescript';

import { classifyExport, type ExportKind, type ModelFunction } from './export-kind.ts';

/** Resultado de revisar un modelo. */
export interface ShapeReport {
  /** Problemas de forma, cada uno con cómo escribirlo; vacío si el modelo tiene la forma permitida. */
  readonly problems: readonly string[];
}

/** Lo que se acumula al recorrer las sentencias de un modelo. */
interface Tally {
  readonly problems: string[];
  readonly names: Set<string>;
  readonly kinds: Map<ExportKind, number>;
}

// Nombres que abren otra vía de exportación o de importación (CommonJS, el objeto global): un modelo no los usa.
const FOREIGN_NAMES: ReadonlySet<string> = new Set(['module', 'exports', 'require', 'globalThis']);
const FUNCTION_HELP = 'exportá solo funciones: `export const nombre = (): void => { … }` o `(): boolean => …`';

/**
 * Indica si una sentencia lleva un modificador.
 *
 * @param statement - Sentencia de nivel superior.
 * @param kind - Modificador buscado (`export`, `default`, `declare`).
 * @returns `true` si lo lleva.
 */
function hasModifier(statement: ts.Statement, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(statement) && (ts.getModifiers(statement) ?? []).some((m) => m.kind === kind);
}

/**
 * Registra una función exportada: nombre único y forma permitida.
 *
 * @param name - Nombre exportado.
 * @param fn - La función.
 * @param context - Sentencia que la exporta y acumulador.
 * @returns Nada. Efecto: suma su clase o sus problemas a `context.tally`.
 */
function addExport(name: string, fn: ModelFunction, context: { statement: ts.Statement; tally: Tally }): void {
  const { tally } = context;
  if (tally.names.has(name)) tally.problems.push(`${name}: se exporta dos veces`);
  tally.names.add(name);
  const verdict = classifyExport(name, fn, context.statement);
  tally.problems.push(...verdict.problems);
  if (verdict.kind !== undefined) tally.kinds.set(verdict.kind, (tally.kinds.get(verdict.kind) ?? 0) + 1);
}

/**
 * Revisa un `export const`: cada declarador tiene que ser una función con nombre.
 *
 * @param statement - La sentencia `export const …`.
 * @param tally - Acumulador.
 * @returns Nada. Efecto: suma clases o problemas a `tally`.
 */
function addVariables(statement: ts.VariableStatement, tally: Tally): void {
  if ((statement.declarationList.flags & ts.NodeFlags.Const) === 0) {
    tally.problems.push(`export let/var: ${FUNCTION_HELP}; el estado va en un \`let\` sin exportar`);
    return;
  }
  for (const declaration of statement.declarationList.declarations) {
    const init = declaration.initializer;
    const isFunction = init !== undefined && (ts.isArrowFunction(init) || ts.isFunctionExpression(init));
    if (!ts.isIdentifier(declaration.name) || !isFunction) {
      tally.problems.push(`${declaration.name.getText()}: ${FUNCTION_HELP}`);
      continue;
    }
    addExport(declaration.name.text, init, { statement, tally });
  }
}

/**
 * Revisa una sentencia con `export`: tipos, funciones y `const` con funciones; el resto es problema.
 *
 * @param statement - Sentencia exportada.
 * @param tally - Acumulador.
 * @returns Nada. Efecto: suma clases o problemas a `tally`.
 */
function addExported(statement: ts.Statement, tally: Tally): void {
  if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) return;
  if (hasModifier(statement, ts.SyntaxKind.DefaultKeyword) || hasModifier(statement, ts.SyntaxKind.DeclareKeyword)) {
    tally.problems.push(`export default o declare: ${FUNCTION_HELP}`);
  } else if (ts.isFunctionDeclaration(statement) && statement.name !== undefined) {
    addExport(statement.name.text, statement, { statement, tally });
  } else if (ts.isVariableStatement(statement)) {
    addVariables(statement, tally);
  } else {
    tally.problems.push(`export de ${ts.SyntaxKind[statement.kind]}: ${FUNCTION_HELP} y tipos`);
  }
}

/**
 * Revisa una sentencia de nivel superior.
 *
 * @param statement - La sentencia.
 * @param tally - Acumulador.
 * @returns Nada. Efecto: suma clases o problemas a `tally`.
 */
function addStatement(statement: ts.Statement, tally: Tally): void {
  if (ts.isImportDeclaration(statement) || ts.isImportEqualsDeclaration(statement)) {
    tally.problems.push('import: un modelo es autocontenido (FR-043); escribí adentro lo que necesite');
  } else if (ts.isExportDeclaration(statement) && !(statement.isTypeOnly && statement.moduleSpecifier === undefined)) {
    tally.problems.push(`export { … } o export * : ${FUNCTION_HELP}, cada una en su declaración`);
  } else if (ts.isExportAssignment(statement)) {
    tally.problems.push(`export default o export =: ${FUNCTION_HELP}`);
  } else if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
    addExported(statement, tally);
  }
}

/**
 * Indica si un identificador está en lugar de nombre de propiedad (`a.module`, `{ module: 1 }`), no de referencia.
 *
 * @param node - El identificador.
 * @returns `true` si es nombre de propiedad.
 */
function isPropertyName(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.name === node;
  const named = ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent);
  return (named || ts.isMethodDeclaration(parent) || ts.isMethodSignature(parent)) && parent.name === node;
}

/**
 * Busca referencias a `module`, `exports`, `require` o `globalThis` en todo el archivo.
 *
 * Complejidad: O(n) tiempo, O(p) memoria por la recursión; n = nodos del árbol, p = profundidad.
 *
 * @param file - El archivo parseado.
 * @param tally - Acumulador.
 * @returns Nada. Efecto: suma un problema por nombre encontrado.
 */
function addForeignNames(file: ts.SourceFile, tally: Tally): void {
  const found = new Set<string>();
  /**
   * Visita un nodo y sus descendientes.
   *
   * @param node - Nodo a revisar.
   * @returns Nada. Efecto: anota en `found` cada nombre ajeno usado como referencia.
   */
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && FOREIGN_NAMES.has(node.text) && !isPropertyName(node)) found.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  for (const name of found)
    tally.problems.push(`${name}: un modelo exporta con \`export\` y no usa CommonJS ni globalThis`);
}

/**
 * Devuelve los errores de sintaxis del texto.
 *
 * @param fileName - Nombre del archivo, para TypeScript.
 * @param text - Contenido.
 * @returns Un mensaje por error de sintaxis.
 */
function syntaxProblems(fileName: string, text: string): string[] {
  const { diagnostics = [] } = ts.transpileModule(text, { fileName, reportDiagnostics: true });
  return diagnostics.map((d) => `error de sintaxis: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
}

/**
 * Dice qué clase obligatoria falta: al menos una acción y al menos un invariante o una propiedad.
 *
 * @param kinds - Cantidad de exportaciones válidas por clase.
 * @returns Un problema por clase que falta.
 */
function missingKinds(kinds: ReadonlyMap<ExportKind, number>): string[] {
  const missing: string[] = [];
  if (!kinds.has('action')) missing.push('no exporta ninguna acción: `export const paso = (): void => { … }`');
  if (!kinds.has('check')) {
    missing.push('no exporta ningún invariante ni propiedad: `export const ok = (): boolean => …`');
  }
  return missing;
}

/**
 * Revisa la forma de un modelo de tla-ts.
 *
 * Complejidad: O(n) tiempo y memoria; n = largo del texto (parseo y un recorrido del árbol).
 *
 * @param fileName - Nombre del archivo, para los mensajes de TypeScript.
 * @param text - Contenido del modelo.
 * @returns Los problemas; vacío si tiene la forma permitida.
 */
export function checkModelShape(fileName: string, text: string): ShapeReport {
  const file = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const tally: Tally = { problems: syntaxProblems(fileName, text), names: new Set(), kinds: new Map() };
  for (const statement of file.statements) addStatement(statement, tally);
  addForeignNames(file, tally);
  // Sin otros problemas, faltar una clase es el problema; con otros, la exportación rechazada pudo ser esa clase.
  if (tally.problems.length === 0) tally.problems.push(...missingKinds(tally.kinds));
  return { problems: tally.problems };
}
