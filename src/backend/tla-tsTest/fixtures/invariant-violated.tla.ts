// Fixture negativo de make test-tla (015 T034 (d), FR-043, SC-013): exclusión mutua con un error de orden sembrado a
// propósito. Cada trabajador mira el candado y entra en dos pasos, así que los dos pueden verlo libre antes de que uno lo
// tome. tla-ts tiene que devolver 12 (invariante violado); si devuelve otra cosa, la herramienta o el corredor no detectan
// una violación y make verify falla. No modela ningún diseño del producto.
type Worker = 'a' | 'b';
type Step = 'idle' | 'checked' | 'critical';

let locked = false;
const step: Record<Worker, Step> = { a: 'idle', b: 'idle' };

export const check = (worker: Worker): void => {
  if (step[worker] !== 'idle' || locked) return;
  step[worker] = 'checked';
};

export const enter = (worker: Worker): void => {
  if (step[worker] !== 'checked') return;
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
