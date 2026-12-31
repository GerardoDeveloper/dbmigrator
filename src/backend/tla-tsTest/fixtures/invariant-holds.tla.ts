// Fixture positivo de make test-tla (015 T034 (d), FR-043, SC-013): la misma exclusión mutua que
// invariant-violated.tla.ts, pero mirar y tomar el candado es un solo paso atómico. tla-ts tiene que devolver 0. No
// modela ningún diseño del producto.
type Worker = 'a' | 'b';
type Step = 'idle' | 'critical';

let locked = false;
const step: Record<Worker, Step> = { a: 'idle', b: 'idle' };

export const enter = (worker: Worker): void => {
  if (step[worker] !== 'idle' || locked) return;
  locked = true;
  step[worker] = 'critical';
};

export const leave = (worker: Worker): void => {
  if (step[worker] !== 'critical') return;
  locked = false;
  step[worker] = 'idle';
};

// Invariante: nunca hay dos trabajadores en la sección crítica (lo que el fixture comprueba, no un FR del producto).
export const mutualExclusion = (): boolean => !(step.a === 'critical' && step.b === 'critical');
