// Forma de una función exportada de un modelo de tla-ts 0.0.22 (015 T034, FR-043). Lista de lo permitido (L-020):
// tla-ts decide qué es cada exportación por su tipo de retorno, sus parámetros y sus etiquetas JSDoc
// (src/typescript/spec/frame.ts del paquete), y lo que no encaja lo saltea sin fallar. Por eso acá cada exportación
// tiene que ser una de las formas de abajo, escrita de modo que se lea sin el verificador de tipos.
import ts from 'typescript';

/** Qué es una exportación válida: una acción, una comprobación (invariante o propiedad) o una restricción del espacio. */
export type ExportKind = 'action' | 'check' | 'constraint';

/** Una función que un modelo puede exportar. */
export type ModelFunction = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;

/** Resultado de clasificar una exportación: su clase si es válida y, si no, por qué. */
export interface ExportVerdict {
  readonly kind: ExportKind | undefined;
  readonly problems: readonly string[];
}

/** Etiquetas de tla-ts de una exportación. */
interface TlaTags {
  readonly value: readonly string[];
  readonly fairness: readonly string[];
}

// Propiedades de vivacidad: tla-ts las cuantifica sobre el dominio de sus parámetros (∀ p: <>f(p)), así que pueden
// recibirlos.
const LIVENESS_TAGS: ReadonlySet<string> = new Set(['eventually', 'alwaysEventually', 'eventuallyAlways', 'leadsTo']);
// Propiedad de paso: recibe un único parámetro, el estado antes del paso.
const STEP_TAG = 'always';
// Restricción del espacio de estados (FR-043: dominios finitos): sin parámetros y no cuenta como comprobación.
const CONSTRAINT_TAG = 'constraint';
const VALUE_TAGS: ReadonlySet<string> = new Set([...LIVENESS_TAGS, STEP_TAG, CONSTRAINT_TAG]);
const FAIRNESS_TAGS: ReadonlySet<string> = new Set(['fair', 'strongFair']);

const RETURN_HELP =
  'escribí el tipo de retorno en la función: `(): void` para una acción o `(): boolean` para un invariante o una propiedad';
const PER_WORKER_HELP =
  'un invariante no recibe parámetros (tla-ts nunca evalúa uno que los recibe); para un invariante por trabajador, recorré los trabajadores adentro: `export const ok = (): boolean => WORKERS.every((w) => …)`';

/**
 * Lee las etiquetas JSDoc que interpreta tla-ts en la declaración de una exportación.
 *
 * @param statement - Sentencia de nivel superior que exporta la función (tla-ts lee las etiquetas ahí).
 * @returns Las etiquetas de valor (`@eventually`, `@always`, `@constraint`…) y las de equidad (`@fair`, `@strongFair`).
 */
function tlaTags(statement: ts.Statement): TlaTags {
  const names = ts.getJSDocTags(statement).map((tag) => tag.tagName.text);
  return { value: names.filter((n) => VALUE_TAGS.has(n)), fairness: names.filter((n) => FAIRNESS_TAGS.has(n)) };
}

/**
 * Revisa lo que no depende de la clase: que sea síncrona, que tenga cuerpo y que cada parámetro tenga nombre y tipo.
 *
 * @param name - Nombre exportado, para el mensaje.
 * @param fn - La función.
 * @returns Los problemas encontrados, vacío si no hay.
 *
 * Por qué: tla-ts saltea en silencio una exportación async, generadora o con un parámetro sin tipo (no sabe su dominio).
 */
function signatureProblems(name: string, fn: ModelFunction): string[] {
  const problems: string[] = [];
  if (ts.getCombinedModifierFlags(fn) & ts.ModifierFlags.Async) problems.push(`${name}: es async; escribila síncrona`);
  if (fn.asteriskToken !== undefined) problems.push(`${name}: es generadora (function*); escribila como función común`);
  if (fn.body === undefined)
    problems.push(`${name}: no tiene cuerpo (¿sobrecarga?); exportá una sola función con cuerpo`);
  for (const parameter of fn.parameters) {
    const plain = ts.isIdentifier(parameter.name) && parameter.dotDotDotToken === undefined;
    const bare = parameter.questionToken === undefined && parameter.initializer === undefined;
    if (!plain || !bare || parameter.type === undefined) {
      problems.push(
        `${name}: cada parámetro es \`nombre: Tipo\` (sin \`?\`, sin valor por defecto, sin \`...\` ni desestructurar)`,
      );
    }
  }
  return problems;
}

/**
 * Lee el tipo de retorno escrito.
 *
 * @param fn - La función.
 * @returns `'void'`, `'boolean'` o `undefined` si falta o es otro.
 */
function writtenReturn(fn: ModelFunction): 'void' | 'boolean' | undefined {
  if (fn.type?.kind === ts.SyntaxKind.VoidKeyword) return 'void';
  if (fn.type?.kind === ts.SyntaxKind.BooleanKeyword) return 'boolean';
  return undefined;
}

/**
 * Clasifica una función que devuelve boolean según su etiqueta de valor.
 *
 * @param name - Nombre exportado, para el mensaje.
 * @param tag - Etiqueta de valor, o `undefined` si no tiene (invariante).
 * @param arity - Cantidad de parámetros.
 * @returns La clase y los problemas.
 */
function classifyBoolean(name: string, tag: string | undefined, arity: number): ExportVerdict {
  if (tag === undefined) {
    return arity === 0
      ? { kind: 'check', problems: [] }
      : { kind: undefined, problems: [`${name}: ${PER_WORKER_HELP}`] };
  }
  if (LIVENESS_TAGS.has(tag)) return { kind: 'check', problems: [] };
  if (tag === STEP_TAG) {
    return arity === 1
      ? { kind: 'check', problems: [] }
      : { kind: undefined, problems: [`${name}: @always recibe exactamente un parámetro, el estado antes del paso`] };
  }
  return arity === 0
    ? { kind: 'constraint', problems: [] }
    : { kind: undefined, problems: [`${name}: @constraint no recibe parámetros`] };
}

/**
 * Revisa que las etiquetas encajen con el tipo de retorno: las de propiedad van en un boolean, las de equidad en una
 * acción, y como mucho una de cada grupo.
 *
 * @param name - Nombre exportado, para el mensaje.
 * @param returns - Tipo de retorno escrito, o `undefined` si falta o no vale.
 * @param tags - Etiquetas de la exportación.
 * @returns Los problemas encontrados, vacío si no hay.
 */
function tagProblems(name: string, returns: 'void' | 'boolean' | undefined, tags: TlaTags): string[] {
  const problems: string[] = [];
  if (tags.value.length > 1) problems.push(`${name}: lleva más de una etiqueta de propiedad; usá una sola`);
  if (tags.fairness.length > 1) problems.push(`${name}: elegí @fair o @strongFair, no las dos`);
  if (returns === 'void' && tags.value.length > 0) {
    problems.push(`${name}: @${tags.value.join(', @')} va en una función que devuelve boolean`);
  }
  if (returns === 'boolean' && tags.fairness.length > 0) {
    problems.push(`${name}: @fair y @strongFair van en una acción (void)`);
  }
  return problems;
}

/**
 * Decide qué es una función exportada de un modelo, o por qué no es ninguna forma permitida.
 *
 * Formas permitidas: acción (`void`, con parámetros tipados o sin ellos, opcionalmente `@fair` o `@strongFair`);
 * invariante (`boolean`, sin parámetros, sin etiqueta); propiedad de vivacidad (`boolean` con `@eventually`,
 * `@alwaysEventually`, `@eventuallyAlways` o `@leadsTo`, con o sin parámetros); propiedad de paso (`boolean` con
 * `@always` y un parámetro); restricción (`boolean` con `@constraint`, sin parámetros).
 *
 * @param name - Nombre exportado, para los mensajes.
 * @param fn - La función.
 * @param statement - Sentencia que la exporta, de donde se leen las etiquetas.
 * @returns La clase (`undefined` si hay algún problema) y los problemas, cada uno con cómo escribirlo.
 */
export function classifyExport(name: string, fn: ModelFunction, statement: ts.Statement): ExportVerdict {
  const tags = tlaTags(statement);
  const returns = writtenReturn(fn);
  const problems = [...signatureProblems(name, fn), ...tagProblems(name, returns, tags)];
  if (returns === undefined) problems.push(`${name}: ${RETURN_HELP}`);
  if (problems.length > 0 || returns === undefined) return { kind: undefined, problems };
  if (returns === 'void') return { kind: 'action', problems };
  return classifyBoolean(name, tags.value[0], fn.parameters.length);
}
