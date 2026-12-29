// Prueba de escala (015 T036a (b), FR-045, NC-015.7): corre un caso con N y con 10·N y compara cuántas operaciones
// contó en cada corrida. Las cuentan dobles instrumentados (un comparador, un puerto o un iterador falso que llaman a
// `tick`), nunca el reloj, así el resultado no depende de la máquina. La usan las pruebas de cualquier capa; no entra
// en el producto.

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

export interface ScaleCase {
  // N de la corrida chica; la grande usa 10·N.
  readonly size: number;
  // Crecimiento que declara la documentación de la función (`Complejidad: O(n)…`).
  readonly growth: Growth;
  // Arma una entrada de tamaño `n` y corre la función con dobles que cuentan en `counter`.
  readonly run: (n: number, counter: OperationCounter) => void;
}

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

function countOperations(scaleCase: ScaleCase, n: number): number {
  const counter = new OperationCounter();
  scaleCase.run(n, counter);
  if (counter.total === 0) {
    throw new Error(`La prueba de escala no contó ninguna operación con n = ${String(n)}: no midió nada.`);
  }
  return counter.total;
}

// Mide el caso con N y 10·N. Falla si N es chico o si una corrida no contó nada, porque así no prueba la complejidad.
export function measureScale(scaleCase: ScaleCase): ScaleMeasurement {
  const { size, growth } = scaleCase;
  if (!Number.isSafeInteger(size) || !Number.isSafeInteger(size * SCALE_FACTOR) || size < MIN_SCALE_SIZE) {
    throw new RangeError(`N tiene que ser un entero de al menos ${String(MIN_SCALE_SIZE)}: ${String(size)}`);
  }
  const small = countOperations(scaleCase, size);
  const large = countOperations(scaleCase, size * SCALE_FACTOR);
  return { small, large, ratio: large / small, limit: GROWTH_LIMITS[growth] };
}

// Falla con el detalle de la medición si el crecimiento supera el tope de lo declarado.
export function assertScale(scaleCase: ScaleCase): ScaleMeasurement {
  const measurement = measureScale(scaleCase);
  if (measurement.ratio > measurement.limit) {
    const { small, large, ratio, limit } = measurement;
    throw new Error(
      `Crece más que ${scaleCase.growth}: ${String(small)} operaciones con N y ${String(large)} con 10·N ` +
        `(×${ratio.toFixed(1)}, tope ×${String(limit)}).`,
    );
  }
  return measurement;
}
