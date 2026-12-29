// Selectores de `no-restricted-syntax` (015 FR-005 y T036a (a), FR-045): identificadores fuera de ASCII, copias
// acumulativas en un bucle o en reduce, y shift(), unshift() o splice(0, …) en un bucle. Los arma eslint.config.js en un solo bloque, porque en la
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

// Código que corre una vez por elemento: los bucles, los callbacks de los métodos de arreglo que recorren todo y los
// manejadores de eventos (un stream emite un 'data' por fila: es un bucle aunque no lo parezca).
const LOOPS = 'ForStatement, ForInStatement, ForOfStatement, WhileStatement, DoWhileStatement';
const ITERATING_CALLBACK = String.raw`CallExpression[callee.property.name=/^(forEach|map|flatMap|reduce|reduceRight)$/] > :function`;
const EVENT_HANDLER = String.raw`CallExpression[callee.property.name=/^(on|addListener|addEventListener|subscribe)$/] > :function`;
const REPEATED = `:matches(${LOOPS}, ${ITERATING_CALLBACK}, ${EVENT_HANDLER})`;

// Callbacks cuyo valor de retorno reemplaza al acumulado: el de reduce, y el de `update` de una señal dentro de código
// repetido. De un callback se mira el cuerpo de una flecha concisa o lo que sigue a un return.
const REDUCER = String.raw`CallExpression[callee.property.name=/^reduce(Right)?$/] > :function:first-child`;
const UPDATER = `${REPEATED} CallExpression[callee.property.name='update'] > :function:first-child`;
/**
 * Arma los selectores que alcanzan el valor que devuelve un callback: el cuerpo de una flecha concisa y lo que
 * entrega cada `return`.
 *
 * Por qué: en `reduce` y en el `update` de una señal, el valor de retorno reemplaza al acumulado. Sin estos
 * selectores, la copia que se devuelve no se marcaría.
 *
 * @param callback - Selector del callback que se revisa, por ejemplo el de `reduce`.
 * @returns Dos selectores: uno para el cuerpo de una flecha concisa y otro para el argumento de cada `return` del
 * callback. Un `return` de una función anidada también lo alcanza: el selector no mira el alcance.
 */
const returnedBy = (callback: string): string[] => [`${callback} >`, `${callback} ReturnStatement >`];
// Lugares donde el valor nuevo reemplaza al acumulado: una asignación o el `set` de una señal (un solo argumento, no
// el de un Map) en código repetido, y lo que devuelven esos callbacks.
const ACCUMULATORS = [
  `${REPEATED} AssignmentExpression[operator='='] >`,
  `${REPEATED} CallExpression[callee.property.name='set'][arguments.length=1] >`,
  ...returnedBy(REDUCER),
  ...returnedBy(UPDATER),
];
// Lo que no cambia de qué valor se trata: un `as` o un `satisfies`, y las ramas de un ternario o de un `??`/`||`. Se
// mira a través de hasta dos de ellos, como `(cond ? [...acc, x] : acc) as T[]`.
const PASS_THROUGH =
  ':matches(TSAsExpression, TSSatisfiesExpression, TSNonNullExpression, ConditionalExpression, LogicalExpression) >';
const WRAPPERS = ['', PASS_THROUGH, `${PASS_THROUGH} ${PASS_THROUGH}`];
// El valor es una copia de todo lo anterior: un literal con spread, una colección nueva armada con un spread, un
// concat o un Object.assign sobre un objeto nuevo. Se marca el valor, no cada spread, así cada copia avisa una vez.
const SPREAD_LITERAL = ':matches(ArrayExpression, ObjectExpression):has(> SpreadElement)';
const COPY = `:matches(${[
  SPREAD_LITERAL,
  `NewExpression:has(> ${SPREAD_LITERAL})`,
  String.raw`CallExpression[callee.property.name='concat']`,
  String.raw`CallExpression[callee.object.name='Object'][callee.property.name='assign'][arguments.0.type='ObjectExpression']`,
].join(', ')})`;

const ACCUMULATED_COPY =
  'Spread o concat acumulativo en un bucle o en reduce: copia todo lo acumulado en cada vuelta y';
const ACCUMULATING: readonly RestrictedSyntax[] = ACCUMULATORS.flatMap((accumulator) =>
  WRAPPERS.map((wrapper) => ({
    selector: `${accumulator} ${wrapper} ${COPY}`,
    message: `${ACCUMULATED_COPY} queda O(n²) (015 FR-045). Usá push, Map.set o una mutación local.`,
  })),
);

// Sacar o meter por adelante mueve todo el arreglo: shift(), unshift() y splice(0, …). Array.prototype.shift no recibe
// argumentos, así que un shift(n) propio no se marca; uno sin argumentos no se distingue sin tipos, y una cola propia
// nombra su método de otra forma (dequeue, next). splice(0) solo, que vacía el arreglo, tampoco se marca.
const FRONT_MOVES = [
  "CallExpression[callee.property.name='shift'][arguments.length=0]",
  "CallExpression[callee.property.name='unshift']",
  "CallExpression[callee.property.name='splice'][arguments.0.value=0][arguments.length>1]",
];
const SHIFT: RestrictedSyntax = {
  selector: `${REPEATED} :matches(${FRONT_MOVES.join(', ')})`,
  message:
    'shift() en un bucle (o unshift, o splice desde el índice 0) mueve todo el arreglo en cada vuelta (015 FR-045): ' +
    'usá un índice o una cola circular.',
};

/**
 * Selectores de `no-restricted-syntax` que `eslint.config.js` aplica a todo el código del repositorio.
 *
 * Por qué: FR-005 pide identificadores en inglés y en ASCII, y FR-045 (Art. XIII) prohíbe copiar lo acumulado en cada
 * vuelta de un bucle. La lista va en un solo bloque, porque en la configuración plana un bloque posterior que nombre la
 * misma regla reemplaza sus opciones.
 *
 * Límites: sin tipos no se sabe qué es un arreglo. Una copia (literal con spread, `new Set`/`new Map` de un spread,
 * `concat` u `Object.assign` sobre un objeto nuevo) se marca solo si es el valor que reemplaza al acumulado: lo que se
 * asigna con `=` o se pasa al `set` de un argumento dentro de un bucle, de un callback de `forEach`, `map`, `flatMap`,
 * `reduce` o `reduceRight` o de un manejador de `on`, `addListener`, `addEventListener` o `subscribe`, lo que devuelve
 * el callback de `reduce` o el de `update` en ese código, y a través de hasta dos `as`, `satisfies`, `!`, ternarios o
 * `??`/`||`. Con `+=`, o en una función que el bucle llama, no se marca. `shift()` sin argumentos, `unshift()` y
 * `splice(0, n)` se marcan dentro de ese mismo código repetido.
 */
export const RESTRICTED_SYNTAX: readonly RestrictedSyntax[] = [...IDENTIFIERS, ...ACCUMULATING, SHIFT];
