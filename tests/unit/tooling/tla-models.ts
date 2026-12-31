// Modelos de prueba de scripts/dev/test-tla.sh (015 T034, FR-043), compartidos por las pruebas con el tla falso y por
// test-tla.real.test.ts, que los corre con tla-ts: así el falso y el de verdad reciben el mismo texto. Todos llevan la
// cabecera que exige el corredor.

const HEADER = '// Modelo de prueba adversarial (FR-043).\n';

// Contador que llega a 2 y ahí ninguna acción cambia nada: sin una acción de fin es un deadlock (11).
export const COUNTER_MODEL =
  '// Modelo de prueba (FR-043).\nlet n = 0;\nexport const inc = (): void => {\n  if (n >= 2) return;\n  n += 1;\n};\nexport const bounded = (): boolean => n <= 2;\n';
// El mismo contador con su estado terminal legítimo: una acción que, al llegar a 2, solo llama a process.exit().
export const TERMINATING_MODEL = `${COUNTER_MODEL}export const finish = (): void => {\n  if (n < 2) return;\n  process.exit();\n};\n`;
// Modelo cuya acción lanza en un estado alcanzable y vuelve al inicio con reset: sin deadlock, -strictThrows da 14.
export const THROWING_MODEL =
  "// Modelo de prueba (FR-043).\nlet n = 0;\nexport const inc = (): void => {\n  if (n === 1) throw new Error('unplanned');\n  n += 1;\n};\nexport const reset = (): void => {\n  if (n === 0) return;\n  n = 0;\n};\n";

// Invariante por trabajador, con un parámetro de tipo literal: tla-ts no lo trata como invariante y no lo evalúa
// nunca, sin ningún aviso. El invariante es falso en el estado inicial.
const PARAM_INVARIANT = `${HEADER}type W = 'a' | 'b';
const step: Record<W, 0 | 1> = { a: 0, b: 0 };
export const flip = (w: W): void => {
  step[w] = step[w] === 0 ? 1 : 0;
};
export const neverHolds = (w: W): boolean => step[w] === 2;
`;
// Único invariante escrito como async: tla-ts avisa «tla-ts calls no zero: it is async» y no lo evalúa.
const ASYNC_INVARIANT = `${HEADER}let n: 0 | 1 = 0;
export const flip = (): void => {
  n = n === 0 ? 1 : 0;
};
export const zero = async (): Promise<boolean> => n === 0;
`;
// Un process.exit() de nivel superior con una guarda que, por error, descarta el único estado inicial: tla-ts explora
// 0 estados («0 distinct states found») y devuelve 0 sin haber evaluado nada.
const NO_INITIAL_STATE = `${HEADER}let n: 0 | 1 = 0;
if (n === 0) process.exit();
export const flip = (): void => {
  n = 1;
};
export const zero = (): boolean => n === 0;
`;
// Se olvidó export en todo: tla-ts no tiene acciones ni invariantes que llamar y devuelve 0.
const NO_EXPORTS = `${HEADER}let n: 0 | 1 = 0;
const flip = (): void => {
  n = 1;
};
const zero = (): boolean => n === 0;
void flip;
void zero;
`;

const MODELS = 'src/backend/tla-tsTest';
/** Modelos que tla-ts 0.0.22 da por buenos (código 0) sin haberlos verificado: ruta -> [texto, por qué fallan]. */
export const HIDING_MODELS: Readonly<Record<string, readonly [string, string]>> = {
  [`${MODELS}/param-invariant.tla.ts`]: [PARAM_INVARIANT, 'invariant with a parameter is never evaluated'],
  [`${MODELS}/async-invariant.tla.ts`]: [ASYNC_INVARIANT, 'async invariant is skipped («tla-ts calls no»)'],
  [`${MODELS}/no-initial-state.tla.ts`]: [NO_INITIAL_STATE, 'zero states explored'],
  [`${MODELS}/no-exports.tla.ts`]: [NO_EXPORTS, 'nothing exported, nothing checked'],
};

// Tres contadores de 0 a 199 con acciones distintas (sin simetría que los reduzca): ocho millones de estados para
// tla-ts. Con el falso es una corrida que no termina hasta la señal (SAMPLES.running).
export const LONG_MODEL = `${HEADER}let a = 0;
let b = 0;
let c = 0;
export const incA = (): void => {
  if (a < 199) a += 1;
};
export const incB = (): void => {
  if (b < 199) b += 1;
};
export const incC = (): void => {
  if (c < 199) c += 1;
};
export const ok = (): boolean => a >= 0;
`;
