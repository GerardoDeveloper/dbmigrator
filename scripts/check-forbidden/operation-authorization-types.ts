// Preguntas de tipos del control operation-authorization (001 T059, NC-001.9): si un tipo es un puerto marcado con
// `DatabaseMutationPort`, si un miembro recibe el permiso de una acción y si un tipo contiene un `Permit`. Usan el
// verificador de TypeScript, no el texto (L-010): un alias, una intersección o un import renombrado no las engañan.
import ts from 'typescript';

/** Nombre que tiene que tener el parámetro del permiso: así el compilador lo nombra cuando falta. */
export const PERMIT_PARAMETER = 'permit';

/** Lo que las preguntas necesitan del programa. */
export interface TypeContext {
  readonly program: ts.Program;
  readonly checker: ts.TypeChecker;
  /** Símbolo de la interfaz `DatabaseMutationPort`. */
  readonly marker: ts.Symbol;
  /** Símbolo de la interfaz `Permit`. */
  readonly permit: ts.Symbol;
  /** Memoria de `isMarked` por tipo. */
  readonly marked: Map<ts.Type, boolean>;
}

/**
 * Indica si `type` es una instancia de un tipo genérico, como `Permit<'write'>`.
 *
 * Complejidad: O(1).
 */
function isReference(type: ts.Type): type is ts.TypeReference {
  const object = (type.flags & ts.TypeFlags.Object) !== 0 ? (type as ts.ObjectType) : undefined;
  return object !== undefined && (object.objectFlags & ts.ObjectFlags.Reference) !== 0;
}

/**
 * Tipos de los que `type` hereda: las bases de una interfaz o clase, o las partes de una unión o intersección.
 *
 * Complejidad: O(b), b = bases directas.
 */
function parentsOf(checker: ts.TypeChecker, type: ts.Type): readonly ts.Type[] {
  if (type.isUnionOrIntersection()) {
    return type.types;
  }
  const target = isReference(type) ? type.target : type;
  return target.isClassOrInterface() ? checker.getBaseTypes(target) : [];
}

/**
 * Indica si `root` es la marca o hereda de ella por cualquier camino, también a través de un alias de intersección.
 *
 * Complejidad: O(h) la primera vez por tipo, h = tipos de su jerarquía; O(1) después.
 */
export function isMarked(context: TypeContext, root: ts.Type): boolean {
  const cached = context.marked.get(root);
  if (cached !== undefined) {
    return cached;
  }
  const pending = [root];
  const visited = new Set<ts.Type>();
  let found = false;
  for (let type = pending.pop(); type !== undefined && !found; type = pending.pop()) {
    if (!visited.has(type)) {
      visited.add(type);
      found = type.getSymbol() === context.marker;
      pending.push(...parentsOf(context.checker, type));
    }
  }
  context.marked.set(root, found);
  return found;
}

/**
 * Indica si `type` es `Permit<'acción'>` con una sola acción literal.
 *
 * Complejidad: O(1).
 */
function isPermitOfOneAction(context: TypeContext, type: ts.Type): boolean {
  if (type.getSymbol() !== context.permit || !isReference(type)) {
    return false;
  }
  const actions = context.checker.getTypeArguments(type);
  return actions.length === 1 && actions[0]?.isStringLiteral() === true;
}

/**
 * Indica si el último parámetro de `signature` es `permit: Permit<'acción'>`, obligatorio y sin valor por omisión.
 *
 * Complejidad: O(1).
 */
function endsWithPermit(context: TypeContext, signature: ts.Signature): boolean {
  const last = signature.getParameters().at(-1);
  const declaration = last?.valueDeclaration;
  if (last === undefined || declaration === undefined || !ts.isParameter(declaration)) {
    return false;
  }
  const plain = declaration.questionToken === undefined && declaration.dotDotDotToken === undefined;
  const required = plain && declaration.initializer === undefined;
  return (
    last.name === PERMIT_PARAMETER && required && isPermitOfOneAction(context, context.checker.getTypeOfSymbol(last))
  );
}

/**
 * Indica si el miembro `property` de un puerto, visto desde `location`, es invocable y toda firma suya termina en el
 * permiso de una acción. Un miembro que no es una función (un dato, una lectura) no lo cumple.
 *
 * Complejidad: O(s), s = firmas del miembro.
 */
export function takesPermit(context: TypeContext, property: ts.Symbol, location: ts.Node): boolean {
  const signatures = context.checker.getTypeOfSymbolAtLocation(property, location).getCallSignatures();
  return signatures.length > 0 && signatures.every((signature) => endsWithPermit(context, signature));
}

/**
 * Indica si `type` está declarado en el código del repositorio y no en una dependencia ni en la librería estándar.
 *
 * Complejidad: O(1).
 */
function isProjectType(program: ts.Program, type: ts.Type): boolean {
  const source = type.getSymbol()?.getDeclarations()?.[0]?.getSourceFile();
  if (source === undefined) {
    return false;
  }
  return !program.isSourceFileFromExternalLibrary(source) && !program.isSourceFileDefaultLibrary(source);
}

/**
 * Tipos que contiene `type`: partes de una unión o intersección, argumentos de tipo y, si es del repositorio, los
 * tipos de sus propiedades y lo que devuelven sus firmas.
 *
 * Complejidad: O(p + s), p = propiedades y s = firmas de `type`.
 */
function innerTypes(context: TypeContext, type: ts.Type): ts.Type[] {
  const { checker } = context;
  const inner: ts.Type[] = [...(type.isUnionOrIntersection() ? type.types : []), ...(type.aliasTypeArguments ?? [])];
  if (isReference(type)) {
    inner.push(...checker.getTypeArguments(type));
  }
  if (isProjectType(context.program, type)) {
    inner.push(...type.getProperties().map((property) => checker.getTypeOfSymbol(property)));
    inner.push(...type.getCallSignatures().map((signature) => signature.getReturnType()));
  }
  return inner;
}

/**
 * Indica si `root` es un `Permit` o lo contiene (`Result<Permit<'write'>, E>`, un alias, un objeto con un permiso).
 *
 * Complejidad: O(t), t = tipos alcanzables desde `root` sin entrar en dependencias ni en la librería estándar.
 */
export function mentionsPermit(context: TypeContext, root: ts.Type): boolean {
  const pending = [root];
  const visited = new Set<ts.Type>();
  for (let type = pending.pop(); type !== undefined; type = pending.pop()) {
    if (type.getSymbol() === context.permit || type.aliasSymbol === context.permit) {
      return true;
    }
    if (!visited.has(type)) {
      visited.add(type);
      pending.push(...innerTypes(context, type));
    }
  }
  return false;
}
