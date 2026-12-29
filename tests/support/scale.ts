// Prueba de escala (015 T036a (b), FR-045, NC-015.7): corre un caso con N y con 10·N y compara cuántas operaciones
// contó en cada corrida. Las cuentan dobles instrumentados (un comparador, un puerto o un iterador falso que llaman a
// `tick`), nunca el reloj, así el resultado no depende de la máquina. La usan las pruebas de cualquier capa; no entra
// en el producto.
import { promiseHooks } from 'node:v8';

export type Growth = 'linear' | 'linearithmic';

// Cociente máximo entre las operaciones con 10·N y con N. Uno lineal da 10; uno O(n log n) con N = 1.000 da unos 13,3;
// uno cuadrático, 100.
export const GROWTH_LIMITS: Readonly<Record<Growth, number>> = { linear: 12, linearithmic: 15 };
export const MIN_SCALE_SIZE = 1000;
const SCALE_FACTOR = 10;

// Cuenta operaciones. Un doble instrumentado llama a `tick` por cada operación que hace sobre N.
export class OperationCounter {
  #total = 0;

  get total(): number {
    return this.#total;
  }

  tick(count = 1): void {
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RangeError(`count tiene que ser un entero no negativo: ${String(count)}`);
    }
    this.#total += count;
  }
}

// Corrida sincrónica: devuelve `undefined`, así TypeScript no acepta una función async en su lugar.
export type ScaleRun = (n: number, counter: OperationCounter) => undefined;
// Corrida asincrónica (un pipeline o un iterador async): la prueba de escala espera su promesa antes de contar.
export type AsyncScaleRun = (n: number, counter: OperationCounter) => Promise<void>;

interface ScaleCaseBase {
  // N de la corrida chica; la grande usa 10·N.
  readonly size: number;
  // Crecimiento que declara la documentación de la función (`Complejidad: O(n)…`).
  readonly growth: Growth;
}

export interface ScaleCase extends ScaleCaseBase {
  // Arma una entrada de tamaño `n` y corre la función con dobles que cuentan en `counter`.
  readonly run: ScaleRun;
}

export interface AsyncScaleCase extends ScaleCaseBase {
  // Igual que en ScaleCase, pero la cuenta se lee cuando la promesa se cumple.
  readonly run: AsyncScaleRun;
}

type AnyScaleCase = ScaleCase | AsyncScaleCase;

export interface ScaleMeasurement {
  readonly small: number;
  readonly large: number;
  readonly ratio: number;
  readonly limit: number;
}

// Envuelve una función para que cuente una operación por llamada: el doble instrumentado más común.
export function countCalls<A extends unknown[], R>(
  fn: (...args: A) => R,
  counter: OperationCounter,
): (...args: A) => R {
  return (...args) => {
    counter.tick();
    return fn(...args);
  };
}

// Encadena `next` sobre un valor que puede llegar ya o en una promesa: el camino sincrónico no se vuelve async.
function andThen<T, U>(value: T | Promise<T>, next: (resolved: T) => U | Promise<U>): U | Promise<U> {
  return value instanceof Promise ? value.then(next) : next(value);
}

// Corre una corrida y vigila las promesas que crea. Si la corrida es sincrónica y deja una promesa sin cumplir, el
// trabajo que sigue después del await contaría fuera de la medición: una O(n²) pasaría por O(n) y una lineal que
// cuenta después de un await no contaría nada. Por eso falla y pide devolver la promesa (AsyncScaleRun).
function runWatched(scaleCase: AnyScaleCase, n: number, counter: OperationCounter): undefined | Promise<void> {
  const pending = new Set<Promise<unknown>>();
  const stop = promiseHooks.createHook({
    init: (promise) => pending.add(promise),
    settled: (promise) => pending.delete(promise),
  });
  let result: undefined | Promise<void>;
  try {
    result = scaleCase.run(n, counter);
  } finally {
    // @types/node tipa el cierre del gancho como `Function`: se llama con Reflect.apply, que acepta ese tipo.
    Reflect.apply(stop, undefined, []);
  }
  if (!(result instanceof Promise) && pending.size > 0) {
    throw new Error(
      `La prueba de escala con n = ${String(n)} dejó trabajo asincrónico sin esperar: lo que cuente después de un ` +
        'await queda fuera de la medición. Devolvé la promesa desde run (AsyncScaleRun) para que la prueba la espere.',
    );
  }
  return result;
}

function countedTotal(counter: OperationCounter, n: number): number {
  if (counter.total === 0) {
    throw new Error(`La prueba de escala no contó ninguna operación con n = ${String(n)}: no midió nada.`);
  }
  return counter.total;
}

function countOperations(scaleCase: AnyScaleCase, n: number): number | Promise<number> {
  const counter = new OperationCounter();
  return andThen(runWatched(scaleCase, n, counter), () => countedTotal(counter, n));
}

function measure(scaleCase: AnyScaleCase): ScaleMeasurement | Promise<ScaleMeasurement> {
  const { size, growth } = scaleCase;
  if (!Number.isSafeInteger(size) || !Number.isSafeInteger(size * SCALE_FACTOR) || size < MIN_SCALE_SIZE) {
    throw new RangeError(`N tiene que ser un entero de al menos ${String(MIN_SCALE_SIZE)}: ${String(size)}`);
  }
  // La corrida grande arranca cuando la chica terminó: cada una cuenta en su propio contador.
  return andThen(countOperations(scaleCase, size), (small) =>
    andThen(countOperations(scaleCase, size * SCALE_FACTOR), (large) => ({
      small,
      large,
      ratio: large / small,
      limit: GROWTH_LIMITS[growth],
    })),
  );
}

function checkLimit(growth: Growth, measurement: ScaleMeasurement): ScaleMeasurement {
  if (measurement.ratio > measurement.limit) {
    const { small, large, ratio, limit } = measurement;
    throw new Error(
      `Crece más que ${growth}: ${String(small)} operaciones con N y ${String(large)} con 10·N ` +
        `(×${ratio.toFixed(1)}, tope ×${String(limit)}).`,
    );
  }
  return measurement;
}

// Mide el caso con N y 10·N. Falla si N es chico o si una corrida no contó nada, porque así no prueba la complejidad.
// Con una corrida async devuelve una promesa, que la prueba tiene que esperar.
// La firma sincrónica va primero: así una flecha sin return toma `undefined` como tipo de retorno.
export function measureScale(scaleCase: ScaleCase): ScaleMeasurement;
export function measureScale(scaleCase: AsyncScaleCase): Promise<ScaleMeasurement>;
export function measureScale(scaleCase: AnyScaleCase): ScaleMeasurement | Promise<ScaleMeasurement> {
  return measure(scaleCase);
}

// Falla con el detalle de la medición si el crecimiento supera el tope de lo declarado. Con una corrida async
// devuelve una promesa, que la prueba tiene que esperar.
export function assertScale(scaleCase: ScaleCase): ScaleMeasurement;
export function assertScale(scaleCase: AsyncScaleCase): Promise<ScaleMeasurement>;
export function assertScale(scaleCase: AnyScaleCase): ScaleMeasurement | Promise<ScaleMeasurement> {
  return andThen(measure(scaleCase), (measurement) => checkLimit(scaleCase.growth, measurement));
}
