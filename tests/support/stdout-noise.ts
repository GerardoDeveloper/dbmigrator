// Precarga de prueba (012 T003, FR-005 (a)): apenas la guarda de stdout del sidecar redefine `process.stdout`, escribe
// en él una línea de ruido. Si la guarda funciona, el ruido sale por stderr y el canal del protocolo sigue sano; si no,
// el otro lado lee una marca inválida. Va por evento (la redefinición), no por tiempo. No entra en el producto.
const originalDefine = Object.defineProperty;

/** Texto del ruido; la prueba lo busca en stderr. */
export const STDOUT_NOISE = 'stdout-noise-from-a-dependency\n';

Object.defineProperty = function defineAndInject<T>(target: T, key: PropertyKey, descriptor: PropertyDescriptor): T {
  const result = originalDefine(target, key, descriptor);
  if (target === process && key === 'stdout') {
    Object.defineProperty = originalDefine;
    // Después del código síncrono del punto de entrada, cuando la guarda ya terminó de instalarse.
    queueMicrotask(() => {
      process.stdout.write(STDOUT_NOISE);
    });
  }
  return result;
};
