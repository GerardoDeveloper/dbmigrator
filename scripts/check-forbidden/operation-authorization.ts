// Control de NC-001.9 (001 T059, Art. V): un caso de uso no puede escribir, borrar, truncar, renombrar ni alterar una
// base sin el permiso de OperationAuthorizer. Lo exige el compilador: cada miembro de un puerto que extiende
// `DatabaseMutationPort` recibe como último parámetro `permit: Permit<'acción'>`, y un `Permit` solo sale de
// `authorize`. Así quedan cubiertos el orden (sin mirar `ok` no hay permiso), los ayudantes de otros módulos (tienen
// que recibir el permiso) y el uso para otra acción (`Permit<'write'>` no es `Permit<'truncate'>`). Este control cuida
// lo que el compilador no ve:
// - todo miembro de una interfaz marcada declara el permiso (las lecturas van en otro puerto, sin la marca);
// - la marca se usa solo en el `extends` de una interfaz, donde el control ve sus miembros;
// - en src/backend/application/, salvo policies/, no hay ninguna aserción de tipo (`as const` sí): una aserción puede
//   lavar un pedido, fabricar un permiso por un genérico (`x as T`) o quitarle el tipo a un puerto;
// - en el resto de src/backend y en tests (salvo tests/support/), ninguna aserción fabrica un `Permit` (ni a `never` o
//   `any` en src/backend, que se asignan a cualquier permiso);
// - en src/backend, un puerto marcado no se asigna, pasa ni afirma como un tipo sin la marca: la bivarianza de los
//   métodos deja ver `truncate(t, permit: Permit<'truncate'>)` como `truncate(t, permit: unknown)` sin aserción.
// Límites (los cubre la revisión): un puerto que escribe sin extender la marca; fuera de application/, una aserción a
// un parámetro de tipo genérico (`x as T`) o un `declare` que promete un `Permit`; un adaptador que ignora el permiso.
import { join } from 'node:path';

import ts from 'typescript';

import { toPosixPath, walkFiles } from '../tooling/files.ts';
import {
  isMarked,
  mentionsPermit,
  PERMIT_PARAMETER,
  takesPermit,
  type TypeContext,
} from './operation-authorization-types.ts';
import type { Report } from './types.ts';

const PRODUCT_DIR = 'src/backend';
// Carpeta de los puertos, donde viven la marca y el permiso: sin puertos no hay nada que controlar.
const PORTS_DIR = 'src/backend/application/ports';
const TESTS_DIR = 'tests';
const CONFIG_FILE = 'tsconfig.node.json';
const MARKER = { file: 'src/backend/application/ports/DatabaseMutationPort.ts', name: 'DatabaseMutationPort' };
const PERMIT = { file: 'src/backend/application/ports/OperationAuthorizer.ts', name: 'Permit' };
// Donde se puede armar un permiso: la implementación del puerto y los dobles de prueba.
const MINTER_DIRS = ['src/backend/application/policies/', 'tests/support/'];
// Capa sin aserciones de tipo, salvo en policies/ (MINTER_DIRS).
const APPLICATION_DIR = 'src/backend/application/';
const SOURCE_EXTENSION = /(?<!\.d)\.[mc]?ts$/u;

/** Motivo de un hallazgo. */
type AuthorizationFinding =
  | 'mutation-member-without-permit'
  | 'mutation-marker-outside-interface'
  | 'application-type-assertion'
  | 'permit-forged'
  | 'mutation-port-widened';

const MESSAGES: Readonly<Record<AuthorizationFinding, string>> = {
  'mutation-member-without-permit':
    `miembro de un puerto que escribe en una base (extiende DatabaseMutationPort) sin \`${PERMIT_PARAMETER}: ` +
    "Permit<'acción'>` como último parámetro (NC-001.9, Art. V): declaralo, o pasá el miembro a un puerto de lectura",
  'mutation-marker-outside-interface':
    'DatabaseMutationPort se usa solo en el extends de una interfaz: en un alias, una intersección, una clase o una ' +
    'restricción el control no ve los miembros del puerto (NC-001.9)',
  'application-type-assertion':
    'aserción de tipo en application/ (solo `as const`): puede lavar un pedido, fabricar un Permit o quitarle el ' +
    'permiso a un puerto; validá con Zod o un type guard, y si arma un permiso va en application/policies/ (NC-001.9)',
  'permit-forged':
    'aserción de tipo que fabrica un Permit (o un never/any que vale por uno): el permiso solo sale de ' +
    'OperationAuthorizer.authorize; los dobles van en tests/support/ (NC-001.9)',
  'mutation-port-widened':
    'un puerto que escribe en una base se asigna, se pasa o se afirma como un tipo sin la marca DatabaseMutationPort: ' +
    'un método de ese tipo puede pedir el permiso como `unknown` (bivarianza); usá el tipo del puerto (NC-001.9)',
};

/** Un hallazgo, con la ruta absoluta del archivo y la línea desde 1. */
interface AuthorizationViolation {
  readonly file: string;
  readonly line: number;
  readonly finding: AuthorizationFinding;
}

/** Qué controles corren en un archivo, según dónde está. */
interface FileScope {
  readonly product: boolean;
  readonly minter: boolean;
  /** En application/ y fuera de policies/: ninguna aserción. */
  readonly application: boolean;
}

/** Contexto de un recorrido: los tipos, el archivo y a dónde va cada hallazgo. */
interface Scan {
  readonly types: TypeContext;
  readonly scope: FileScope;
  readonly report: (node: ts.Node, finding: AuthorizationFinding) => void;
}

/**
 * Busca el símbolo exportado `name` del archivo `file`; lanza si no está, para que el control nunca pase en vacío
 * porque se movió o renombró el puerto.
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

/** Nombre interno de la única propiedad de la marca; lanza si no tiene exactamente una, para no pasar en vacío. */
function brandOf(checker: ts.TypeChecker, marker: ts.Symbol): ts.__String {
  const [brand, ...rest] = checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(marker));
  if (brand === undefined || rest.length > 0) {
    throw new Error(`operation-authorization: ${MARKER.name} tiene que tener una sola propiedad, la de la marca`);
  }
  return brand.escapedName;
}

/** Arma el programa con las opciones de `tsconfig.node.json`, para el código del producto y el de las pruebas. */
function createProgram(root: string, files: readonly string[]): ts.Program {
  const configPath = join(root, CONFIG_FILE);
  const read = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  if (read.error !== undefined) {
    throw new Error(`operation-authorization: no se pudo leer ${CONFIG_FILE}`);
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, configPath);
  const rootNames = [...files, join(root, MARKER.file), join(root, PERMIT.file)];
  const options = { ...parsed.options, noEmit: true, allowImportingTsExtensions: true };
  return ts.createProgram({ rootNames, options });
}

/** Tipo declarado de la interfaz `node` si hereda de la marca (sin ser la marca), o `undefined`. */
function markedInterfaceType(types: TypeContext, node: ts.InterfaceDeclaration): ts.Type | undefined {
  const symbol = types.checker.getSymbolAtLocation(node.name);
  if (symbol === undefined || symbol === types.marker) {
    return undefined;
  }
  const type = types.checker.getDeclaredTypeOfSymbol(symbol);
  return isMarked(types, type) ? type : undefined;
}

/**
 * Revisa los miembros de una interfaz marcada. Un miembro heredado de otra interfaz marcada (o de otra declaración de
 * la misma) se informa en esa; uno heredado de un tipo sin la marca (un alias de intersección, por ejemplo), en el
 * nombre de esta.
 *
 * Complejidad: O(m), m = miembros de la interfaz, más su jerarquía una sola vez.
 */
function checkInterface(scan: Scan, node: ts.InterfaceDeclaration): void {
  const type = markedInterfaceType(scan.types, node);
  if (type === undefined) {
    return;
  }
  const { checker } = scan.types;
  const isMarkedOwner = (owner: ts.Node): boolean =>
    ts.isInterfaceDeclaration(owner) && isMarked(scan.types, checker.getTypeAtLocation(owner.name));
  for (const property of checker.getPropertiesOfType(type)) {
    const declarations = property.getDeclarations() ?? [];
    const own = declarations.find((declaration) => declaration.parent === node);
    const inherited = own === undefined && declarations.some((declaration) => isMarkedOwner(declaration.parent));
    if (!inherited && !takesPermit(scan.types, property, node)) {
      scan.report(own ?? node.name, 'mutation-member-without-permit');
    }
  }
}

/** Símbolo al que resuelve `name`, siguiendo un import renombrado. */
function resolvedSymbol(checker: ts.TypeChecker, name: ts.Node): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(ts.isQualifiedName(name) ? name.right : name);
  return symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0
    ? checker.getAliasedSymbol(symbol)
    : symbol;
}

/** Informa una referencia a la marca que no es el `extends` de una interfaz. */
function checkMarkerUse(scan: Scan, node: ts.TypeReferenceNode | ts.ExpressionWithTypeArguments): void {
  const name = ts.isTypeReferenceNode(node) ? node.typeName : node.expression;
  if (resolvedSymbol(scan.types.checker, name) !== scan.types.marker) {
    return;
  }
  const clause = node.parent;
  const extendsInterface =
    ts.isHeritageClause(clause) &&
    clause.token === ts.SyntaxKind.ExtendsKeyword &&
    ts.isInterfaceDeclaration(clause.parent);
  if (!extendsInterface) {
    scan.report(node, 'mutation-marker-outside-interface');
  }
}

/** Informa una aserción en application/ (fuera de policies/), o una que fabrica un permiso en otro lugar. */
function checkAssertion(scan: Scan, node: ts.AsExpression | ts.TypeAssertion): void {
  if (ts.isConstTypeReference(node.type)) {
    return;
  }
  if (scan.scope.application) {
    scan.report(node, 'application-type-assertion');
    return;
  }
  const target = scan.types.checker.getTypeFromTypeNode(node.type);
  const wildcard = (target.flags & (ts.TypeFlags.Never | ts.TypeFlags.Any)) !== 0;
  if (mentionsPermit(scan.types, target) || (scan.scope.product && wildcard)) {
    scan.report(node, 'permit-forged');
  }
}

/**
 * Informa una expresión de un puerto marcado cuyo tipo esperado (el de la variable, el parámetro, el retorno o la
 * aserción que la recibe) no lleva la marca. Un paréntesis se salta: lo informa la expresión de adentro.
 *
 * Complejidad: O(p) por expresión la primera vez por tipo, p = propiedades del tipo (ver `isMarked`).
 */
function checkWidening(scan: Scan, node: ts.Expression): void {
  const { checker } = scan.types;
  const expected = ts.isParenthesizedExpression(node) ? undefined : checker.getContextualType(node);
  if (expected === undefined || !isMarked(scan.types, checker.getTypeAtLocation(node))) {
    return;
  }
  if (!isMarked(scan.types, checker.getNonNullableType(expected))) {
    scan.report(node, 'mutation-port-widened');
  }
}

/** Corre sobre `node`, de src/backend, los controles de los puertos: sus miembros, la marca y su uso como valor. */
function inspectProduct(scan: Scan, node: ts.Node): void {
  if (ts.isInterfaceDeclaration(node)) {
    checkInterface(scan, node);
  } else if (ts.isTypeReferenceNode(node) || ts.isExpressionWithTypeArguments(node)) {
    checkMarkerUse(scan, node);
  }
  if (ts.isExpression(node)) {
    checkWidening(scan, node);
  }
}

/** Corre sobre `node` los controles que le tocan según su clase y el lugar del archivo. */
function inspect(scan: Scan, node: ts.Node): void {
  if (scan.scope.product) {
    inspectProduct(scan, node);
  }
  if (!scan.scope.minter && (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node))) {
    checkAssertion(scan, node);
  }
}

/**
 * Recorre un archivo y devuelve sus hallazgos.
 *
 * Complejidad: O(n) nodos del archivo, más los tipos que consulta cada control.
 */
function analyzeFile(
  types: TypeContext,
  file: { readonly path: string; readonly relative: string },
): AuthorizationViolation[] {
  const source = types.program.getSourceFile(file.path);
  if (source === undefined) {
    return [];
  }
  const found: AuthorizationViolation[] = [];
  const minter = MINTER_DIRS.some((dir) => file.relative.startsWith(dir));
  const scope: FileScope = {
    product: file.relative.startsWith(`${PRODUCT_DIR}/`),
    minter,
    application: !minter && file.relative.startsWith(APPLICATION_DIR),
  };
  const report = (node: ts.Node, finding: AuthorizationFinding): void => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    found.push({ file: file.path, line, finding });
  };
  const scan: Scan = { types, scope, report };
  const visit = (node: ts.Node): void => {
    inspect(scan, node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * Control de `check:forbidden`: revisa src/backend y tests e informa cada hallazgo. Sin archivos en
 * src/backend/application/ports no arma ningún programa; con puertos, lanza si falta la marca o el permiso.
 *
 * Complejidad: O(n), n = nodos de los archivos revisados (más el costo del compilador de armar el programa).
 */
export function checkOperationAuthorization(root: string, report: Report): void {
  const files = [PRODUCT_DIR, TESTS_DIR]
    .flatMap((dir) => [...walkFiles(join(root, dir))])
    .filter((file) => SOURCE_EXTENSION.test(file));
  if (!files.some((file) => toPosixPath(root, file).startsWith(`${PORTS_DIR}/`))) {
    return;
  }
  const program = createProgram(root, files);
  const marker = exportedSymbol(program, root, MARKER);
  const types: TypeContext = {
    program,
    checker: program.getTypeChecker(),
    marker,
    brand: brandOf(program.getTypeChecker(), marker),
    permit: exportedSymbol(program, root, PERMIT),
    marked: new Map(),
  };
  for (const path of files) {
    for (const violation of analyzeFile(types, { path, relative: toPosixPath(root, path) })) {
      const file = toPosixPath(root, violation.file);
      report({ file, line: violation.line, rule: violation.finding, message: MESSAGES[violation.finding] });
    }
  }
}
