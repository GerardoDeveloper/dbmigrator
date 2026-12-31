// Dobles del canal de mensajes y del temporizador para las pruebas de core y engine (012 T002): la prueba entrega
// mensajes, cierra o rompe el canal y avanza el latido a mano, sin tuberías, sin reloj y sin dormir. No entra en el
// producto.
import type { FrameWriteError } from '@lib/framing';
import type { ChannelFailureCode, ListenStep, JsonMessageChannel } from '@infrastructure/system/FramedJsonChannel';
import type { Result } from '@shared/result';

type Inbox<In> =
  | { readonly kind: 'message'; readonly message: In }
  | { readonly kind: 'end' }
  | { readonly kind: 'fail'; readonly code: ChannelFailureCode };

const OK: Result<void, never> = { ok: true, value: undefined };

// Canal en memoria: `deliver`, `end` y `fail` encolan lo que verá `listen`; `sent` guarda lo enviado.
export class FakeChannel<In, Out> implements JsonMessageChannel<In, Out> {
  readonly sent: Out[] = [];
  sendResult: Result<void, FrameWriteError> = OK;
  readonly #inbox: Inbox<In>[] = [];
  #next = 0;
  #wake: (() => void) | undefined;
  readonly #sendWaiters: { readonly count: number; readonly resolve: () => void }[] = [];

  deliver(message: In): void {
    this.#push({ kind: 'message', message });
  }

  end(): void {
    this.#push({ kind: 'end' });
  }

  fail(code: ChannelFailureCode): void {
    this.#push({ kind: 'fail', code });
  }

  // Se cumple cuando el canal lleva enviados al menos `count` mensajes.
  sentCount(count: number): Promise<void> {
    if (this.sent.length >= count) return Promise.resolve();
    return new Promise((resolve) => this.#sendWaiters.push({ count, resolve }));
  }

  async listen(
    onMessage: (message: In) => ListenStep | Promise<ListenStep>,
    signal: AbortSignal,
  ): Promise<Result<void, { readonly code: ChannelFailureCode }>> {
    for (;;) {
      const item = await this.#take(signal);
      if (item === undefined) return { ok: false, error: { code: 'FRAME_ABORTED' } };
      if (item.kind === 'end') return OK;
      if (item.kind === 'fail') return { ok: false, error: { code: item.code } };
      if ((await onMessage(item.message)) === 'stop') return OK;
    }
  }

  send(message: Out): Promise<Result<void, FrameWriteError>> {
    this.sent.push(message);
    for (const waiter of this.#sendWaiters) if (this.sent.length >= waiter.count) waiter.resolve();
    return Promise.resolve(this.sendResult);
  }

  #push(item: Inbox<In>): void {
    this.#inbox.push(item);
    this.#wake?.();
  }

  async #take(signal: AbortSignal): Promise<Inbox<In> | undefined> {
    while (this.#next >= this.#inbox.length) {
      if (signal.aborted) return undefined;
      await new Promise<void>((resolve) => {
        this.#wake = resolve;
        signal.addEventListener('abort', () => {
          resolve();
        });
      });
    }
    const item = this.#inbox[this.#next];
    this.#next += 1;
    return item;
  }
}

// Temporizador manual: guarda el período y el callback; `tick` lo dispara como si hubiera pasado un período.
export class ManualTimer {
  period: number | undefined;
  cancelled = false;
  #tick: (() => void) | undefined;

  readonly timer = (periodMs: number, tick: () => void): { cancel(): void } => {
    this.period = periodMs;
    this.#tick = tick;
    return {
      cancel: () => {
        this.cancelled = true;
      },
    };
  };

  tick(): void {
    if (!this.cancelled) this.#tick?.();
  }
}
