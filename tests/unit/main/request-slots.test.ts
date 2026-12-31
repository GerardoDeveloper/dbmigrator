// Pedidos en curso de core (012 FR-001, FR-008): `tryAdmit` arranca la tarea mientras haya lugar y, con el tope lleno,
// la rechaza sin esperar ni arrancarla, así quien llama nunca se bloquea; `settled` espera a todos los que siguen en curso.
import { describe, expect, it } from 'vitest';

import { RequestSlots } from '@main/request-slots';

async function turns(count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

function gate(): { task: () => Promise<void>; open: () => void; done: () => boolean } {
  let open = (): void => undefined;
  let finished = false;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    task: async () => {
      await opened;
      finished = true;
    },
    open: () => {
      open();
    },
    done: () => finished,
  };
}

describe('RequestSlots', () => {
  it('admits without waiting while there is room', async () => {
    const slots = new RequestSlots(3);
    const first = gate();
    const second = gate();
    expect(slots.tryAdmit(first.task)).toBe(true);
    expect(slots.tryAdmit(second.task)).toBe(true);

    expect(first.done() || second.done()).toBe(false);
    first.open();
    second.open();
    await slots.settled();
    expect(first.done() && second.done()).toBe(true);
  });

  it('refuses a task over the limit without starting it, and admits again once one ends', async () => {
    const slots = new RequestSlots(2);
    const first = gate();
    const second = gate();
    let extraStarted = false;
    expect(slots.tryAdmit(first.task)).toBe(true);
    expect(slots.tryAdmit(second.task)).toBe(true);

    expect(
      slots.tryAdmit(() => {
        extraStarted = true;
        return Promise.resolve();
      }),
    ).toBe(false);
    expect(extraStarted).toBe(false);
    first.open();
    await turns(5);
    const third = gate();
    expect(slots.tryAdmit(third.task)).toBe(true);
    second.open();
    third.open();
    await slots.settled();
    expect(third.done()).toBe(true);
  });

  it('settles at once when nothing is running', async () => {
    await expect(new RequestSlots(1).settled()).resolves.toBeUndefined();
  });

  it.each([[0], [-1], [1.5], [Number.NaN]])('rejects the limit %s', (limit) => {
    expect(() => new RequestSlots(limit)).toThrow(RangeError);
  });
});
