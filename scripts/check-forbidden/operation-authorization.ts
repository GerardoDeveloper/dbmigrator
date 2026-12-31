// Prueba de arquitectura de NC-001.9 (001 T059, Art. V): todo caso de uso que escribe, borra, trunca, renombra o altera
// una base llama a OperationAuthorizer y usa su resultado. Usa el compilador de TypeScript con su verificador de tipos,
// no expresiones regulares (L-010): reconoce un método por su declaración, así que un alias, una desestructuración o
// un acceso con corchetes no lo esconden.
//
// Qué cuenta como caso de uso: todo .ts, .mts o .cts bajo src/backend/application/use-cases/ (sin .d.ts).
// Qué cuenta como escribir: llamar o leer un método declarado en una interfaz o clase que extiende, directa o
// indirectamente, `DatabaseMutationPort` (application/ports/DatabaseMutationPort.ts), o que la implementa.
// Qué cuenta como llamar al puerto: una llamada que resuelve a `OperationAuthorizer.authorize` y cuyo resultado no se
// descarta (ni como sentencia suelta, con o sin `await`, ni con `void`).
// Límites (los cubre la revisión): el análisis es por archivo, no sigue funciones de otros módulos; no verifica el orden
// entre la autorización y la escritura ni que se mire `ok`; un puerto que escribe sin extender la marca, o declarado
// como alias de tipo o intersección en lugar de interfaz, no se reconoce; `Function.prototype.bind` o pasar el puerto
// entero a un ayudante tampoco.
import { join } from 'node:path';

import ts from 'typescript';

import { toPosixPath, walkFiles } from '../tooling/files.ts';
import type { Report } from './types.ts';

const USE_CASES_DIR = 'src/backend/application/use-cases';
const CONFIG_FILE = 'tsconfig.node.json';
const MARKER = { file: 'src/backend/application/ports/DatabaseMutationPort.ts', name: 'DatabaseMutationPort' };
const AUTHORIZER = { file: 'src/backend/application/ports/OperationAuthorizer.ts', name: 'OperationAuthorizer' };
const AUTHORIZE_METHOD = 'authorize';
const USE_CASE_EXTENSION = /(?<!\.d)\.[mc]?ts$/u;

/** Motivo de un hallazgo. */
type AuthorizationFinding = 'write-without-authorization' | 'use-case-does-not-compile';

/** Un caso de uso que incumple NC-001.9, o que no se puede analizar. */
interface UnauthorizedWrite {
  /** Ruta absoluta del archivo. */
  readonly file: string;
  /** Línea desde 1: la primera escritura, o el primer error de compilación. */
  readonly line: number;
  readonly finding: AuthorizationFinding;
}

const MESSAGES: Readonly<Record<AuthorizationFinding, string>> = {
  'write-without-authorization':
    'caso de uso que escribe en una base sin llamar a OperationAuthorizer.authorize ni usar su resultado (NC-001.9, ' +
    'Art. V): pedí el permiso antes del efecto',
  'use-case-does-not-compile':
    'caso de uso que no compila: sin tipos no se puede saber si escribe en una base (NC-001.9); corregí el error',
};

/** Lo que el análisis necesita del programa: el verificador y las dos declaraciones de referencia. */
interface Context {
  readonly checker: ts.TypeChecker;
  readonly marker: ts.Symbol;
  readonly authorize: ReadonlySet<ts.Declaration>;
  readonly mutationOwners: Map<ts.Node, boolean>;
}

/**
 * Busca el símbolo exportado `name` del archivo `file` del programa; lanza si no está, para que el control nunca pase
 * en vacío porque se movió el puerto.
 */
function exportedSymbol(program: ts.Program, root: string, ref: { file: string; name: string }): ts.Symbol {
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(join(root, ref.file));
  const module = source === undefined ? undefined : checker.getSymbolAtLocation(source);
  const symbol = module === undefined ? undefined : checker.getExportsOfModule(module).find((s) => s.name === ref.name);
  if (symbol === undefined) {
    throw new Error(`operation-authorization: no se encontró ${ref.name} en ${ref.file}`);
  }
  return symbol;
}

/** Arma el programa de TypeScript con las opciones de `tsconfig.node.json` y los casos de uso como raíces. */
function createProgram(root: string, files: readonly string[]): ts.Program {
  const configPath = join(root, CONFIG_FILE);
  const read = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  if (read.error !== undefined) {
    throw new Error(`operation-authorization: no se pudo leer ${CONFIG_FILE}`);
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, configPath);
  const rootNames = [...files, join(root, MARKER.file), join(root, AUTHORIZER.file)];
  return ts.createProgram({ rootNames, options: { ...parsed.options, noEmit: true } });
}

/** Interfaz, clase o literal de tipo que declara el miembro `declaration`, o `undefined` si no es un miembro. */
function memberOwner(declaration: ts.Node): ts.Node | undefined {
  const member = ts.isFunctionTypeNode(declaration) ? declaration.parent : declaration;
  const isMember =
    ts.isMethodSignature(member) ||
    ts.isMethodDeclaration(member) ||
    ts.isPropertySignature(member) ||
    ts.isPropertyDeclaration(member);
  return isMember ? member.parent : undefined;
}

/** Tipos que una clase declara en `implements`; vacío si `declaration` no es una clase. */
function implementedTypes(checker: ts.TypeChecker, declaration: ts.Declaration): ts.Type[] {
  if (!ts.isClassDeclaration(declaration)) {
    return [];
  }
  const clauses = (declaration.heritageClauses ?? []).filter((c) => c.token === ts.SyntaxKind.ImplementsKeyword);
  return clauses.flatMap((clause) => clause.types.map((node) => checker.getTypeAtLocation(node)));
}

/** Tipos de los que hereda o que implementa `type`: `extends` de interfaces y clases, e `implements` de clases. */
function parentTypes(checker: ts.TypeChecker, type: ts.Type): ts.Type[] {
  const bases: readonly ts.Type[] = type.isClassOrInterface() ? checker.getBaseTypes(type) : [];
  const implemented = (type.symbol.getDeclarations() ?? []).flatMap((d) => implementedTypes(checker, d));
  return [...bases, ...implemented];
}

/**
 * Indica si `owner` (interfaz o clase) es la marca o desciende de ella. Memoriza por nodo.
 *
 * Complejidad: O(h) la primera vez por dueño, h = tipos de su jerarquía; O(1) después.
 */
function isMutationOwner(context: Context, owner: ts.Node): boolean {
  const cached = context.mutationOwners.get(owner);
  if (cached !== undefined) {
    return cached;
  }
  let result = false;
  if ((ts.isInterfaceDeclaration(owner) || ts.isClassDeclaration(owner)) && owner.name !== undefined) {
    const symbol = context.checker.getSymbolAtLocation(owner.name);
    const pending = symbol === undefined ? [] : [context.checker.getDeclaredTypeOfSymbol(symbol)];
    const visited = new Set<ts.Type>();
    for (let type = pending.pop(); type !== undefined && !result; type = pending.pop()) {
      if (!visited.has(type)) {
        visited.add(type);
        result = type.symbol === context.marker;
        pending.push(...parentTypes(context.checker, type));
      }
    }
  }
  context.mutationOwners.set(owner, result);
  return result;
}

/** Indica si alguna declaración es un miembro de un puerto que escribe. */
function isMutationMember(context: Context, declarations: readonly ts.Node[] | undefined): boolean {
  return (declarations ?? []).some((declaration) => {
    const owner = memberOwner(declaration);
    return owner !== undefined && isMutationOwner(context, owner);
  });
}

/** Indica si el valor de la llamada se usa: no es una sentencia suelta (con o sin `await`) ni va con `void`. */
function isUsed(call: ts.CallExpression): boolean {
  let node: ts.Node = call;
  while (
    ts.isAwaitExpression(node.parent) ||
    ts.isParenthesizedExpression(node.parent) ||
    ts.isNonNullExpression(node.parent)
  ) {
    node = node.parent;
  }
  return !ts.isExpressionStatement(node.parent) && !ts.isVoidExpression(node.parent);
}

/** Lo que encontró el recorrido de un archivo. */
interface FileScan {
  firstWrite: ts.Node | undefined;
  authorized: boolean;
}

/** Registra en `scan` lo que aporta una llamada: una autorización usada o una escritura. */
function inspectCall(context: Context, call: ts.CallExpression, scan: FileScan): void {
  const declaration = context.checker.getResolvedSignature(call)?.getDeclaration();
  if (declaration === undefined) {
    return;
  }
  const member = ts.isFunctionTypeNode(declaration) ? declaration.parent : declaration;
  scan.authorized ||= context.authorize.has(member as ts.Declaration) && isUsed(call);
  if (isMutationMember(context, [declaration])) {
    scan.firstWrite ??= call;
  }
}

/** Nombre del miembro que lee un acceso `a.b` o `a['b']`, o `undefined` si `node` no es un acceso. */
function accessedName(node: ts.Node): ts.Node | undefined {
  if (ts.isPropertyAccessExpression(node)) {
    return node.name;
  }
  return ts.isElementAccessExpression(node) ? node.argumentExpression : undefined;
}

/** Registra en `scan` lo que aporta `node`: una escritura, o una autorización usada. */
function inspect(context: Context, node: ts.Node, scan: FileScan): void {
  if (ts.isCallExpression(node)) {
    inspectCall(context, node, scan);
  }
  const name = accessedName(node);
  if (name !== undefined && isMutationMember(context, context.checker.getSymbolAtLocation(name)?.declarations)) {
    scan.firstWrite ??= node;
  }
}

/**
 * Analiza un caso de uso ya compilado.
 *
 * Complejidad: O(n) nodos del archivo, más la jerarquía de cada dueño de método una sola vez.
 */
function analyzeFile(context: Context, program: ts.Program, file: string): UnauthorizedWrite | undefined {
  const source = program.getSourceFile(file);
  if (source === undefined) {
    return { file, line: 1, finding: 'use-case-does-not-compile' };
  }
  const errors = [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)];
  const firstError = errors.find((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
  if (firstError !== undefined) {
    const line = source.getLineAndCharacterOfPosition(firstError.start ?? 0).line + 1;
    return { file, line, finding: 'use-case-does-not-compile' };
  }
  const scan: FileScan = { firstWrite: undefined, authorized: false };
  const visit = (node: ts.Node): void => {
    inspect(context, node, scan);
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (scan.firstWrite === undefined || scan.authorized) {
    return undefined;
  }
  const line = source.getLineAndCharacterOfPosition(scan.firstWrite.getStart(source)).line + 1;
  return { file, line, finding: 'write-without-authorization' };
}

/**
 * Busca los casos de uso de `files` que escriben sin autorización o que no compilan.
 *
 * Complejidad: O(n), n = nodos de los archivos analizados (más el costo del compilador de armar el programa).
 */
function findUnauthorizedWrites(input: {
  readonly root: string;
  readonly files: readonly string[];
}): UnauthorizedWrite[] {
  if (input.files.length === 0) {
    return [];
  }
  const program = createProgram(input.root, input.files);
  const checker = program.getTypeChecker();
  const authorizer = checker.getDeclaredTypeOfSymbol(exportedSymbol(program, input.root, AUTHORIZER));
  const context: Context = {
    checker,
    marker: exportedSymbol(program, input.root, MARKER),
    authorize: new Set(authorizer.getProperty(AUTHORIZE_METHOD)?.getDeclarations() ?? []),
    mutationOwners: new Map(),
  };
  if (context.authorize.size === 0) {
    throw new Error(`operation-authorization: ${AUTHORIZER.name} no declara ${AUTHORIZE_METHOD}`);
  }
  const findings: UnauthorizedWrite[] = [];
  for (const file of input.files) {
    const finding = analyzeFile(context, program, file);
    if (finding !== undefined) {
      findings.push(finding);
    }
  }
  return findings;
}

/**
 * Control de `check:forbidden`: analiza los casos de uso del repositorio e informa cada hallazgo.
 *
 * Complejidad: O(n), n = nodos de los casos de uso. Sin casos de uso no arma ningún programa.
 */
export function checkOperationAuthorization(root: string, report: Report): void {
  const files = [...walkFiles(join(root, USE_CASES_DIR))].filter((file) => USE_CASE_EXTENSION.test(file));
  for (const finding of findUnauthorizedWrites({ root, files })) {
    const file = toPosixPath(root, finding.file);
    report({ file, line: finding.line, rule: finding.finding, message: MESSAGES[finding.finding] });
  }
}
