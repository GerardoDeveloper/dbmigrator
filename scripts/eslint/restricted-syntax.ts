// Selectores de `no-restricted-syntax` (015 FR-005 y T036a (a), FR-045): identificadores fuera de ASCII, copias
// acumulativas en código repetido (bucles, callbacks de iteración, manejadores y streams), y shift(), unshift() o
// splice(0, …) en código repetido. Los arma eslint.config.js en
// un solo bloque, porque en la configuración plana el último bloque que nombra la regla reemplaza sus opciones y no las
// suma.

/** Una entrada de `no-restricted-syntax`: el selector de ESQuery que se rechaza y el mensaje que ve quien lo escribe. */
export interface RestrictedSyntax {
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

// Código que corre una vez por elemento: los bucles, los callbacks de los métodos de arreglo que recorren todo, los
// manejadores de eventos (un stream emite un 'data' por fila: es un bucle aunque no lo parezca) y los métodos de un
// stream que reciben o entregan un trozo. Estos últimos se acotan a las opciones de `new Transform({…})` y sus
// hermanos y a los métodos de una clase que extiende uno de ellos: `read` y `write` son nombres comunes de métodos
// propios que corren una vez. `flush` y `final` corren una sola vez por stream y no cuentan.
const LOOPS = 'ForStatement, ForInStatement, ForOfStatement, WhileStatement, DoWhileStatement';
const ITERATING_CALLBACK = String.raw`CallExpression[callee.property.name=/^(forEach|map|flatMap|reduce|reduceRight)$/] > :function`;
const EVENT_HANDLER = String.raw`CallExpression[callee.property.name=/^(on|addListener|addEventListener|subscribe)$/] > :function`;
const STREAM = String.raw`/^(Transform|Writable|Readable|Duplex|PassThrough|TransformStream|WritableStream)$/`;
const PER_CHUNK = String.raw`/^_?(transform|write|writev|read)$/`;
const STREAM_OPTIONS = `:matches(NewExpression[callee.name=${STREAM}], NewExpression[callee.property.name=${STREAM}]) > ObjectExpression > Property[key.name=${PER_CHUNK}] > :function`;
const STREAM_SUBCLASS = `:matches(ClassDeclaration, ClassExpression):matches([superClass.name=${STREAM}], [superClass.property.name=${STREAM}]) > ClassBody > :matches(MethodDefinition, PropertyDefinition)[key.name=${PER_CHUNK}] > :function`;
const REPEATED = `:matches(${LOOPS}, ${ITERATING_CALLBACK}, ${EVENT_HANDLER}, ${STREAM_OPTIONS}, ${STREAM_SUBCLASS})`;

// Callbacks cuyo valor de retorno reemplaza al acumulado: el de reduce, y el de `update` de una señal dentro de código
// repetido. De un callback se mira el cuerpo de una flecha concisa o lo que sigue a un return propio.
const REDUCE_CALLBACK = String.raw`CallExpression[callee.property.name=/^reduce(Right)?$/] > :function:first-child`;
const UPDATE_CALLBACK = `CallExpression[callee.property.name='update'] > :function:first-child`;
/**
 * Arma los selectores que alcanzan el valor que devuelve un callback: el cuerpo de una flecha concisa y lo que
 * entrega cada `return` propio.
 *
 * Por qué: en `reduce` y en el `update` de una señal, el valor de retorno reemplaza al acumulado. Sin estos
 * selectores, la copia que se devuelve no se marcaría. Un `return` de una función anidada (el `map` de cada ítem)
 * devuelve otra cosa, así que no cuenta.
 *
 * Límite: un `reduce` dentro de una función común, a su vez dentro de otro `reduce`, no se ve por sus `return`; sí por
 * su flecha concisa.
 *
 * @param callback - Selector del callback que se revisa, por ejemplo el de `reduce` dentro de código repetido.
 * @param kind - Selector de la clase de callback (`reduce` o `update`) a la que pertenece `callback`, sin el código
 * repetido que lo rodea.
 * @returns Dos selectores: el cuerpo de una flecha concisa, y el argumento de cada `return` que no queda dentro de una
 * función común anidada en un callback de la clase.
 */
const returnedBy = (callback: string, kind: string): string[] => [
  `${callback} >`,
  `${callback} ReturnStatement:not(${kind} :function:not(${kind}) ReturnStatement) >`,
];
// Lugares donde el valor nuevo reemplaza al acumulado: una asignación o el `set` de una señal (un solo argumento, no
// el de un Map) en código repetido, y lo que devuelven esos callbacks.
const ACCUMULATORS = [
  `${REPEATED} AssignmentExpression[operator='='] >`,
  `${REPEATED} CallExpression[callee.property.name='set'][arguments.length=1] >`,
  ...returnedBy(REDUCE_CALLBACK, REDUCE_CALLBACK),
  ...returnedBy(`${REPEATED} ${UPDATE_CALLBACK}`, UPDATE_CALLBACK),
];
// Lo que no cambia de qué valor se trata: un `as`, un `satisfies` o un `!`, y las ramas de un ternario o de un
// `??`/`||`, como `(cond ? [...acc, x] : acc) as T[]`.
const PASS_THROUGH =
  ':matches(TSAsExpression, TSSatisfiesExpression, TSNonNullExpression, ConditionalExpression, LogicalExpression) >';
// El valor de una propiedad de un objeto con spread: `{ ...state, items: [...state.items, x] }` reemplaza al acumulado
// y copia, en la propiedad, todo lo acumulado en ella.
const IN_SPREAD_OBJECT = 'ObjectExpression:has(> SpreadElement) > Property >';
// Se mira a través de hasta dos pasos, en cualquier combinación. Cada selector fija la cadena de padres completa, así
// que un mismo nodo solo lo alcanza uno de ellos y cada copia avisa una vez.
const STEPS = [PASS_THROUGH, IN_SPREAD_OBJECT];
const WRAPPERS = ['', ...STEPS, ...STEPS.flatMap((outer) => STEPS.map((inner) => `${outer} ${inner}`))];
// El valor es una copia de todo lo anterior: un arreglo literal con spread; un objeto literal con spread que puede
// crecer (una clave computada o más de un spread: `{ ...s, campo: v }` con claves fijas no crece y no se marca); una
// colección nueva armada con uno de ellos; un Map o un Set copiado y extendido (`new Map(m).set(…)`); `concat` y los
// métodos de ES2023 que devuelven el arreglo entero copiado (`toSpliced`, `toSorted`, `toReversed`, y `with` de un
// índice y un valor, no el de Temporal, que recibe un objeto); o un Object.assign sobre un objeto nuevo. Se marca el
// valor, no cada spread, así cada copia avisa una vez.
const GROWING_OBJECT =
  'ObjectExpression:has(> SpreadElement):matches(:has(> Property[computed=true]), :has(> SpreadElement ~ SpreadElement))';
const SPREAD_LITERAL = `:matches(ArrayExpression:has(> SpreadElement), ${GROWING_OBJECT})`;
const COPY = `:matches(${[
  SPREAD_LITERAL,
  `NewExpression:has(> ${SPREAD_LITERAL})`,
  String.raw`CallExpression[callee.property.name=/^(set|add)$/][callee.object.type='NewExpression'][callee.object.callee.name=/^(Map|Set)$/][callee.object.arguments.length>0]`,
  String.raw`CallExpression[callee.property.name=/^(concat|toSpliced|toSorted|toReversed)$/]`,
  String.raw`CallExpression[callee.property.name='with'][arguments.length=2][arguments.0.type!='ObjectExpression']`,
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
 * Qué se marca: una copia (literal de arreglo con spread; literal de objeto con spread que puede crecer, es decir con
 * una clave computada o más de un spread; `new Set`/`new Map` de uno de ellos; `new Map(m).set(…)` o
 * `new Set(s).add(…)`; `concat`, `toSpliced`, `toSorted`, `toReversed`; `with(i, v)`; u `Object.assign` sobre un
 * objeto nuevo) cuando es el valor que reemplaza al acumulado. Ese valor es lo que se asigna con `=` o se pasa al `set`
 * de un argumento dentro de código repetido (un bucle; un callback de `forEach`, `map`, `flatMap`, `reduce` o
 * `reduceRight`; un manejador de `on`, `addListener`, `addEventListener` o `subscribe`; o un método por trozo de un
 * stream: `transform`, `write`, `writev` o `read`, con o sin `_`, en las opciones de `new Transform({…})` y sus
 * hermanos o en una clase que extiende uno), y lo que devuelve el callback de `reduce` o el de `update` en ese código,
 * sin contar los `return` de funciones anidadas. Se lo busca a través de hasta dos pasos, combinados como sea: un `as`,
 * un `satisfies`, un `!`, una rama de un ternario o de `??`/`||`, o el valor de una propiedad de un objeto con spread
 * (`{ ...s, items: [...s.items, x] }`). Cada copia avisa una sola vez. `shift()` sin argumentos, `unshift()` y
 * `splice(0, n)` se marcan dentro del mismo código repetido.
 *
 * Límites: sin tipos no se sabe qué es un arreglo, así que se juzga por la forma. No se marcan: un objeto de claves
 * fijas con un solo spread (`{ ...s, campo: v }`, que no crece); la copia que se acumula con `+=`, en una función que
 * el bucle llama o detrás de más de dos pasos; un `new Map(m).set(a, b).set(c, d)` encadenado, porque solo se mira la
 * llamada que recibe la colección nueva; y el `with` que recibe un objeto literal (el de Temporal), que es el único
 * `with` exento.
 */
export const RESTRICTED_SYNTAX: readonly RestrictedSyntax[] = [...IDENTIFIERS, ...ACCUMULATING, SHIFT];
