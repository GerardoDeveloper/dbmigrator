// Espera cancelable (001 T059, NC-001.9): termina con el trabajo o con la cancelación, lo que pase primero, sin dejar
// listeners ni promesas rechazadas sueltas.
import { describe, expect, it } from 'vitest';

import { ABORTED, raceAbort } from '@application/policies/AbortRace';

const never = <T>(): Promise<T> => new Promise<T>(() => undefined);

describe('raceAbort', () => {
  it('resolves with the work when it finishes first', async () => {
    expect(await raceAbort(Promise.resolve('done'), new AbortController().signal)).toBe('done');
  });

  it('propagates a rejection of the work that comes first', async () => {
    await expect(raceAbort(Promise.reject(new Error('boom')), new AbortController().signal)).rejects.toThrow('boom');
  });

  it('gives up at once on hung work with an already aborted signal', async () => {
    expect(await raceAbort(never(), AbortSignal.abort())).toBe(ABORTED);
  });

  it('gives up on hung work when the signal aborts later', async () => {
    const controller = new AbortController();
    queueMicrotask(() => {
      controller.abort();
    });

    expect(await raceAbort(never(), controller.signal)).toBe(ABORTED);
  });

  it('handles a late rejection of abandoned work', async () => {
    let rejectLate: (reason: Error) => void = () => undefined;
    const late = new Promise<never>((_resolve, reject) => {
      rejectLate = reject;
    });

    expect(await raceAbort(late, AbortSignal.abort())).toBe(ABORTED);
    rejectLate(new Error('late'));
    await expect(late).rejects.toThrow('late');
  });

  it('removes its abort listener once the work answers', async () => {
    const controller = new AbortController();
    const signal = controller.signal;
    let listeners = 0;
    const add = signal.addEventListener.bind(signal);
    const remove = signal.removeEventListener.bind(signal);
    signal.addEventListener = (...args: Parameters<typeof add>): void => {
      listeners += 1;
      add(...args);
    };
    signal.removeEventListener = (...args: Parameters<typeof remove>): void => {
      listeners -= 1;
      remove(...args);
    };

    await raceAbort(Promise.resolve(1), signal);

    expect(listeners).toBe(0);
  });
});
