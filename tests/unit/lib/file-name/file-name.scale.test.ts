// Prueba de escala del saneamiento de nombres (001 T060, 015 FR-045, NC-015.7): con un nombre de N y de 10·N unidades,
// el trabajo crece en forma lineal. Cuenta, sin reloj, las unidades que recibe `normalize` (NFC recorre la entrada una
// vez) y las consultas a conjuntos (una por punto de código clasificado). Una versión que reconstruye o busca en lo ya
// armado por cada carácter contaría del orden de N² consultas.
import { describe, expect, it, vi } from 'vitest';

import { sanitizeFileName } from '@lib/file-name';

import { assertScale, MIN_SCALE_SIZE, type OperationCounter } from '../../../support/scale.ts';

// Un poco de cada regla: prohibido, bidi, par sustituto, acento combinable, punto y espacio.
const PATTERN = 'a<\u202e😀e\u0301. ';

function sanitizeLong(n: number, counter: OperationCounter): undefined {
  const input = PATTERN.repeat(Math.ceil(n / PATTERN.length)).slice(0, n);
  // Los espías dejan pasar cada llamada al método original y la registran.
  const normalize = vi.spyOn(String.prototype, 'normalize');
  const has = vi.spyOn(Set.prototype, 'has');
  const output = sanitizeFileName(input);
  for (const context of normalize.mock.contexts) counter.tick(Math.max(1, String(context).length));
  counter.tick(has.mock.calls.length);
  normalize.mockRestore();
  has.mockRestore();
  if (output.length === 0) throw new Error('el nombre saneado salió vacío');
  return undefined;
}

describe('sanitizeFileName scale', () => {
  it('does work linear in the length of the name', () => {
    const measurement = assertScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: sanitizeLong });

    expect(measurement.ratio).toBeLessThanOrEqual(measurement.limit);
  });
});
