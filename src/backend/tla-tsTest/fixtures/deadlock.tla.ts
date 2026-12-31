// Fixture negativo de make test-tla (015 T034, FR-043, SC-013): dos procesos toman dos candados en orden opuesto, así
// que cada uno puede quedar con uno y esperando el del otro. En ese estado ninguna acción cambia nada y el modelo no
// llama a process.exit(): tla-ts tiene que devolver 11 (deadlock). Sin -checkDeadlock, tla-ts no busca deadlock en un
// módulo y devolvería 0; si devuelve otra cosa que 11, el corredor dejó de detectar bloqueos y make verify falla. No
// modela ningún diseño del producto.
type Process = 'a' | 'b';
type Lock = 'first' | 'second';
type Step = 'idle' | 'holdingOne' | 'holdingBoth';

const owner: Record<Lock, Process | null> = { first: null, second: null };
const step: Record<Process, Step> = { a: 'idle', b: 'idle' };
// Orden en que cada proceso toma los candados: el de b es el inverso del de a.
const order: Record<Process, readonly [Lock, Lock]> = { a: ['first', 'second'], b: ['second', 'first'] };

// Toma el primer candado de su orden; si no está libre, el paso no ocurre (vuelve sin cambiar nada).
export const takeOne = (process: Process): void => {
  const lock = order[process][0];
  if (step[process] !== 'idle' || owner[lock] !== null) return;
  owner[lock] = process;
  step[process] = 'holdingOne';
};

// Toma el segundo candado: mientras lo tenga el otro proceso, el paso no ocurre.
export const takeBoth = (process: Process): void => {
  const lock = order[process][1];
  if (step[process] !== 'holdingOne' || owner[lock] !== null) return;
  owner[lock] = process;
  step[process] = 'holdingBoth';
};

export const release = (process: Process): void => {
  if (step[process] !== 'holdingBoth') return;
  owner.first = null;
  owner.second = null;
  step[process] = 'idle';
};

// Invariante que se cumple siempre: el fixture falla por el bloqueo, no por un invariante.
export const ownerIsBusy = (): boolean => owner.first === null || step[owner.first] !== 'idle';
