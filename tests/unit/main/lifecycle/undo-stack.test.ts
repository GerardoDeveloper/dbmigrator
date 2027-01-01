// Pila de deshacer del arranque de core (001 T043, §26.1, §26.6): deshace en orden inverso, una sola vez aunque el
// cierre se pida dos veces, sigue con los demás si un paso lanza o vence su tope, y no se corta si falla el aviso.
import { describe, expect, it } from 'vitest';

import { UndoStack, type UndoTrouble } from '@main/lifecycle/undo-stack';

function recording(): { stack: UndoStack; troubles: [string, UndoTrouble][] } {
  const troubles: [string, UndoTrouble][] = [];
  return {
    troubles,
    stack: new UndoStack((phase, trouble) => {
      troubles.push([phase, trouble]);
    }),
  };
}

describe('UndoStack', () => {
  it('undoes every step in reverse order, waiting for the async ones', async () => {
    const { stack, troubles } = recording();
    const order: string[] = [];
    stack.push({ phase: 'logs', undo: () => void order.push('logs') });
    stack.push({
      phase: 'instance-lock',
      undo: async () => {
        await Promise.resolve();
        order.push('instance-lock');
      },
    });
    stack.push({ phase: 'app-db', undo: () => void order.push('app-db') });

    await stack.unwind();

    expect(order).toEqual(['app-db', 'instance-lock', 'logs']);
    expect(troubles).toEqual([]);
  });

  it('undoes nothing twice when the close is requested twice, even at the same time', async () => {
    const { stack } = recording();
    let runs = 0;
    stack.push({ phase: 'app-db', undo: () => void (runs += 1) });

    const first = stack.unwind();
    const second = stack.unwind();
    await Promise.all([first, second, stack.unwind()]);

    expect(second).toBe(first);
    expect(runs).toBe(1);
  });

  it('keeps undoing the earlier steps when one throws or rejects, and reports each by phase only', async () => {
    const { stack, troubles } = recording();
    const order: string[] = [];
    stack.push({ phase: 'logs', undo: () => void order.push('logs') });
    stack.push({
      phase: 'app-db',
      undo: () => {
        throw new Error('SQLITE_BUSY at /home/user/secret/dbmigrator.db');
      },
    });
    stack.push({ phase: 'vault', undo: () => Promise.reject(new Error('password=hunter2')) });

    await stack.unwind();

    expect(order).toEqual(['logs']);
    expect(troubles).toEqual([
      ['vault', 'failed'],
      ['app-db', 'failed'],
    ]);
  });

  it('stops waiting for an async step at its deadline and goes on with the next one', async () => {
    const { stack, troubles } = recording();
    const order: string[] = [];
    stack.push({ phase: 'instance-lock', undo: () => void order.push('instance-lock') });
    stack.push({ phase: 'logs', undo: () => new Promise<void>(() => undefined), deadlineMs: 20 });

    await stack.unwind();

    expect(order).toEqual(['instance-lock']);
    expect(troubles).toEqual([['logs', 'timed-out']]);
  });

  it('does not report an async step that finishes within its deadline', async () => {
    const { stack, troubles } = recording();
    stack.push({ phase: 'logs', undo: () => Promise.resolve(), deadlineMs: 1000 });

    await stack.unwind();

    expect(troubles).toEqual([]);
  });

  it('finishes the close even if reporting a trouble throws', async () => {
    const order: string[] = [];
    const stack = new UndoStack(() => {
      throw new Error('stderr is gone');
    });
    stack.push({ phase: 'logs', undo: () => void order.push('logs') });
    stack.push({
      phase: 'app-db',
      undo: () => {
        throw new Error('boom');
      },
    });

    await expect(stack.unwind()).resolves.toBeUndefined();
    expect(order).toEqual(['logs']);
  });

  it('rejects a step pushed after the close started, instead of leaving it undone', async () => {
    const { stack } = recording();
    const closing = stack.unwind();

    expect(() => {
      stack.push({ phase: 'late', undo: () => undefined });
    }).toThrow('undo stack already unwound');
    await closing;
  });

  it('unwinds an empty stack', async () => {
    const { stack, troubles } = recording();

    await stack.unwind();

    expect(troubles).toEqual([]);
  });
});
