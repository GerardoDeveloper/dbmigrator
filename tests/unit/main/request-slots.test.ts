// Pedidos en curso de core (012 FR-001, FR-008): `admit` vuelve enseguida mientras haya lugar y, con el tope lleno,
// espera a que termine uno (contrapresión); `settled` espera a todos los que siguen en curso.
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
    await slots.admit(first.task);
    await slots.admit(second.task);

    expect(first.done() || second.done()).toBe(false);
    first.open();
    second.open();
    await slots.settled();
    expect(first.done() && second.done()).toBe(true);
  });

  it('holds the admission that fills the limit until one task ends', async () => {
    const slots = new RequestSlots(2);
    const first = gate();
    const second = gate();
    await slots.admit(first.task);
    let admitted = false;
    void slots.admit(second.task).then(() => {
      admitted = true;
    });
    await turns(5);
    expect(admitted).toBe(false);

    first.open();
    await turns(5);
    expect(admitted).toBe(true);
    second.open();
    await slots.settled();
  });

  it('settles at once when nothing is running', async () => {
    await expect(new RequestSlots(1).settled()).resolves.toBeUndefined();
  });

  it.each([[0], [-1], [1.5], [Number.NaN]])('rejects the limit %s', (limit) => {
    expect(() => new RequestSlots(limit)).toThrow(RangeError);
  });
});
