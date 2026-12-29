// Selectores de `no-restricted-syntax` (015 FR-005 y T036a (a), FR-045): identificadores fuera de ASCII, spread o concat
// acumulativos en un bucle o en reduce, y shift() en un bucle. Los arma eslint.config.js en un solo bloque, porque en la
// configuración plana el último bloque que nombra la regla reemplaza sus opciones y no las suma.

interface RestrictedSyntax {
  readonly selector: string;
  readonly message: string;
}

// FR-005: el código va en inglés. Que sea inglés lo juzga la revisión; acá solo se rechaza lo que no es ASCII. Los
// comentarios y los textos quedan libres, porque no son Identifier.
const NON_ASCII = String.raw`/[^\x00-\x7F]/u`;
const IDENTIFIERS: readonly RestrictedSyntax[] = ['Identifier', 'PrivateIdentifier'].map((type) => ({
  selector: `${type}[name=${NON_ASCII}]`,
  message: 'Los identificadores van en inglés y en ASCII (015 FR-005).',
}));

// Código que corre una vez por elemento: los bucles y los callbacks de los métodos de arreglo que recorren todo.
const LOOPS = 'ForStatement, ForInStatement, ForOfStatement, WhileStatement, DoWhileStatement';
const ITERATING_CALLBACK = String.raw`CallExpression[callee.property.name=/^(forEach|map|flatMap|reduce|reduceRight)$/] > :function`;
const REPEATED = `:matches(${LOOPS}, ${ITERATING_CALLBACK})`;
// El valor que devuelve el callback de reduce: el cuerpo de una flecha concisa o lo que sigue a un return.
const REDUCER = String.raw`CallExpression[callee.property.name=/^reduce(Right)?$/] > :function:first-child`;
const REDUCER_VALUES = [`${REDUCER} >`, `${REDUCER} ReturnStatement >`];
// Lugares donde el valor nuevo reemplaza al acumulado: una asignación dentro de un bucle o lo que devuelve reduce.
const ACCUMULATORS = [`${REPEATED} AssignmentExpression[operator='='] >`, ...REDUCER_VALUES];
// Un `as` o un `satisfies` de TypeScript no cambia el valor: se mira también a través de ellos.
const WRAPPERS = ['', ':matches(TSAsExpression, TSSatisfiesExpression) >'];
const COPIES = [
  ':matches(ArrayExpression, ObjectExpression) > SpreadElement',
  String.raw`CallExpression[callee.property.name='concat']`,
];

const ACCUMULATED_COPY =
  'Spread o concat acumulativo en un bucle o en reduce: copia todo lo acumulado en cada vuelta y';
const ACCUMULATING: readonly RestrictedSyntax[] = ACCUMULATORS.flatMap((accumulator) =>
  WRAPPERS.flatMap((wrapper) =>
    COPIES.map((copy) => ({
      selector: `${accumulator} ${wrapper} ${copy}`,
      message: `${ACCUMULATED_COPY} queda O(n²) (015 FR-045). Usá push, Map.set o una mutación local.`,
    })),
  ),
);

// Array.prototype.shift no recibe argumentos: un shift(n) propio con argumentos no se marca. Uno sin argumentos no se
// distingue sin tipos, así que una cola propia nombra su método de otra forma (dequeue, next).
const SHIFT: RestrictedSyntax = {
  selector: `${REPEATED} CallExpression[callee.property.name='shift'][arguments.length=0]`,
  message: 'shift() en un bucle mueve todo el arreglo en cada vuelta (015 FR-045): usá un índice o una cola circular.',
};

/**
 * Selectores de `no-restricted-syntax` que `eslint.config.js` aplica a todo el código del repositorio.
 *
 * Por qué: FR-005 pide identificadores en inglés y en ASCII, y FR-045 (Art. XIII) prohíbe copiar lo acumulado en cada
 * vuelta de un bucle. La lista va en un solo bloque, porque en la configuración plana un bloque posterior que nombre la
 * misma regla reemplaza sus opciones.
 *
 * Límites: sin tipos no se sabe qué es un arreglo. Un spread o un `concat` se marca solo si su valor se asigna con `=`
 * dentro de un bucle o de un callback de `forEach`, `map`, `flatMap`, `reduce` o `reduceRight`, o si es lo que
 * devuelve el callback de `reduce`. Con `+=`, o en una función que el bucle llama, no se marca. `shift()` se marca
 * solo sin argumentos, dentro de un bucle o de un callback de iteración.
 */
export const RESTRICTED_SYNTAX: readonly RestrictedSyntax[] = [...IDENTIFIERS, ...ACCUMULATING, SHIFT];
