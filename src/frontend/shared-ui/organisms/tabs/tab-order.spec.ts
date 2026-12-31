// 010 FR-013: recorrido de dbm-tabs (WAI-ARIA Tabs) sobre listas sueltas, sin dibujar: vecinas habilitadas con vuelta,
// extremos, todo deshabilitado, lista vacía y escala lineal.
import { describe, expect, it } from 'vitest';

import { TAB_MOVES, moveTarget, nextEnabled, type Disableable } from './tab-order';

interface Fake extends Disableable {
  readonly name: string;
}

/**
 * Arma pestañas de prueba; las marcadas con `-` están deshabilitadas.
 *
 * @param spec - Nombres, por ejemplo `['a', '-b', 'c']`.
 * @returns Las pestañas.
 */
function tabs(spec: readonly string[]): Fake[] {
  return spec.map((name) => ({ name: name.replace('-', ''), disabled: () => name.startsWith('-') }));
}

describe('tab-order: nextEnabled', () => {
  it('saltea las deshabilitadas y da la vuelta en las dos direcciones', () => {
    const list = tabs(['a', '-b', 'c']);

    expect(nextEnabled(list, 0, 1)?.name).toBe('c');
    expect(nextEnabled(list, 2, 1)?.name).toBe('a');
    expect(nextEnabled(list, 0, -1)?.name).toBe('c');
  });

  it('con una sola habilitada vuelve a ella; sin ninguna o sin pestañas, undefined', () => {
    expect(nextEnabled(tabs(['-a', 'b', '-c']), 1, 1)?.name).toBe('b');
    expect(nextEnabled(tabs(['-a', '-b']), 0, 1)).toBeUndefined();
    expect(nextEnabled(tabs([]), 0, -1)).toBeUndefined();
  });

  it('pregunta por cada pestaña a lo sumo una vez (lineal: N y 10·N)', () => {
    for (const size of [50, 500]) {
      let asked = 0;
      const list = Array.from({ length: size }, () => ({
        disabled: () => {
          asked += 1;
          return true;
        },
      }));

      nextEnabled(list, 0, 1);

      expect(asked).toBe(size);
    }
  });
});

describe('tab-order: moveTarget y TAB_MOVES', () => {
  it('Inicio y Fin van a la primera y la última habilitada, sin importar desde dónde', () => {
    const list = tabs(['-a', 'b', 'c', '-d']);

    expect(moveTarget(list, 2, 'first')?.name).toBe('b');
    expect(moveTarget(list, 1, 'last')?.name).toBe('c');
    expect(moveTarget(list, 2, 'next')?.name).toBe('b');
    expect(moveTarget(list, 1, 'previous')?.name).toBe('c');
  });

  it('solo las flechas horizontales, Inicio y Fin mueven el foco', () => {
    expect([...TAB_MOVES]).toEqual([
      ['ArrowRight', 'next'],
      ['ArrowLeft', 'previous'],
      ['Home', 'first'],
      ['End', 'last'],
    ]);
    expect(TAB_MOVES.get('ArrowDown')).toBeUndefined();
  });
});
