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
  /** Nombre interno de la propiedad de la marca, la única de `DatabaseMutationPort`. */
  readonly brand: ts.__String;
  /** Símbolo de la interfaz `Permit`. */
  readonly permit: ts.Symbol;
  /** Memoria de `isMarked` por tipo. */
  readonly marked: Map<ts.Type, boolean>;
}

/**
 * Indica si `type` es una instancia de un tipo genérico, como `Permit<'write'>`.
 *
 * Por qué: los argumentos de tipo solo se leen de una referencia; sin esta guarda, `getTypeArguments` no aplica.
 *
 * @param type - Tipo a revisar.
 * @returns `true` si `type` es una referencia a un tipo genérico; `false` en cualquier otro caso.
 *
 * Complejidad: O(1).
 */
function isReference(type: ts.Type): type is ts.TypeReference {
  const object = (type.flags & ts.TypeFlags.Object) !== 0 ? (type as ts.ObjectType) : undefined;
  return object !== undefined && (object.objectFlags & ts.ObjectFlags.Reference) !== 0;
}

/**
 * Indica si `root` lleva la marca: si el compilador le ve la propiedad de `DatabaseMutationPort`. Así la marca se ve
 * por herencia, por un alias de intersección y por un tipo mapeado (`Omit`, `Pick`), sin recorrer la jerarquía a mano.
 *
 * Efectos: guarda el resultado en `context.marked`, así la segunda pregunta por el mismo tipo no vuelve a recorrerlo.
 * Por qué: la marca es una propiedad con nombre interno; si `root` la lleva por herencia, por intersección o por un
 * tipo mapeado, el compilador la ve igual.
 *
 * @param context - Programa, verificador y memoria del recorrido.
 * @param root - Tipo a revisar.
 * @returns `true` si `root` tiene la propiedad de la marca; `false` en cualquier otro caso.
 *
 * Complejidad: O(p) la primera vez por tipo, p = propiedades de `root`; O(1) después.
 */
export function isMarked(context: TypeContext, root: ts.Type): boolean {
  const cached = context.marked.get(root);
  if (cached !== undefined) {
    return cached;
  }
  // `getPropertyOfType` no sirve: escapa el nombre interno de una clave `unique symbol` y no la encuentra.
  const found = context.checker.getPropertiesOfType(root).some((property) => property.escapedName === context.brand);
  context.marked.set(root, found);
  return found;
}

/**
 * Indica si `type` es `Permit<'acción'>` con una sola acción literal.
 *
 * Por qué: `Permit<'write' | 'truncate'>` o `Permit<string>` darían permiso para más de una acción; el control solo
 * acepta un literal, para que el permiso quede atado a una acción.
 *
 * @param context - Programa, verificador y símbolo de `Permit`.
 * @param type - Tipo a revisar.
 * @returns `true` si `type` es `Permit` con exactamente un argumento que es un literal de texto.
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
 * Por qué: un parámetro opcional, un `...rest` o uno con valor por omisión dejarían una llamada sin permiso. El nombre
 * `permit` es el que el compilador muestra cuando falta, así que también se exige.
 *
 * @param context - Programa, verificador y símbolo de `Permit`.
 * @param signature - Firma del miembro a revisar.
 * @returns `true` si el último parámetro cumple todo lo anterior; `false` si no hay parámetros o no lo cumple.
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
 * Por qué: `location` se usa para que el tipo del miembro salga del puerto que se revisa, no de una declaración
 * heredada que pudiera tener otra firma.
 *
 * @param context - Programa, verificador y símbolo de `Permit`.
 * @param property - Miembro de la interfaz a revisar.
 * @param location - Nodo desde el que se resuelve el tipo del miembro.
 * @returns `true` si el miembro tiene firmas y todas terminan en `permit: Permit<'acción'>`; `false` en otro caso.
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
 * Por qué: el control no busca permisos dentro de `node_modules` ni de `lib.d.ts`. Recorrerlos sería lento y no aporta
 * nada, porque el código del proyecto no puede fabricar un permiso dentro de una dependencia.
 *
 * @param program - Programa de TypeScript que se revisa.
 * @param type - Tipo a clasificar.
 * @returns `true` si la declaración de `type` es un archivo del proyecto; `false` si no tiene declaración o es externa.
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
 * Por qué: un permiso puede esconderse dentro de un objeto, de un `Result` o de un alias. Para encontrarlo hay que
 * bajar por estas partes. Las dependencias no se bajan, por el mismo motivo que en `isProjectType`.
 *
 * @param context - Programa, verificador y símbolo de `Permit`.
 * @param type - Tipo cuyas partes se listan.
 * @returns Los tipos hijos de `type`, sin orden garantizado y sin quitar repetidos.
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
 * Por qué: una aserción `x as Result<Permit<'write'>, E>` fabricaría un permiso igual que `x as Permit<'write'>`. El
 * control tiene que mirar adentro del tipo, no solo el nombre de la cabeza.
 *
 * @param context - Programa, verificador y símbolo de `Permit`.
 * @param root - Tipo al que se le pregunta si contiene un permiso.
 * @returns `true` si `Permit` aparece en `root` o en algún tipo alcanzable desde él; `false` en otro caso.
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
