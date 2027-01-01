// Pila de deshacer del arranque de `core` (001 T043, §26.1, §26.6): cada paso que arranca bien apila cómo deshacerse,
// y el cierre (o un paso posterior que falla) los deshace en orden inverso. Patrón: ninguno; una lista de pasos con su
// deshacer alcanza, sin framework de ciclo de vida.
import { ABORTED, raceAbort } from '@lib/abort';

/** Cómo deshacer un paso del arranque. */
export interface UndoStep {
  /** Nombre fijo del paso, para el log (`logs`, `instance-lock`, `app-db`…). Nunca un dato recibido. */
  readonly phase: string;
  /** Deshace el paso. Si lanza o rechaza, el error se aísla y se sigue con el siguiente. */
  readonly undo: () => void | Promise<void>;
  /** Tope de espera de un deshacer asíncrono. Pasado, se deja de esperarlo y se sigue. Sin tope, se espera. */
  readonly deadlineMs?: number;
}

/** Qué le pasó a un deshacer: lanzó o rechazó, o no terminó dentro de su tope. */
export type UndoTrouble = 'failed' | 'timed-out';

/** Pasos arrancados, para deshacerlos una sola vez y en orden inverso. */
export class UndoStack {
  readonly #steps: UndoStep[] = [];
  readonly #onTrouble: (phase: string, trouble: UndoTrouble) => void;
  #unwinding: Promise<void> | undefined;

  /**
   * Crea la pila vacía.
   *
   * @param onTrouble - Avisa de un deshacer que falló o venció; si lanza, se ignora (el cierre no se corta por el log).
   */
  constructor(onTrouble: (phase: string, trouble: UndoTrouble) => void) {
    this.#onTrouble = onTrouble;
  }

  /**
   * Apila el deshacer de un paso que ya arrancó.
   *
   * @param step - Cómo deshacerlo.
   * @throws {Error} Si la pila ya se deshizo: un paso que arranca después del cierre es un defecto de quien llama.
   */
  push(step: UndoStep): void {
    if (this.#unwinding !== undefined) throw new Error('undo stack already unwound');
    this.#steps.push(step);
  }

  /**
   * Deshace los pasos en orden inverso, de a uno. Idempotente: la segunda llamada devuelve la misma promesa y no deshace
   * nada de nuevo (un cierre pedido dos veces).
   *
   * Complejidad: O(s) tiempo y O(1) memoria extra; s = pasos apilados.
   *
   * @returns Promesa que se cumple al terminar el último; nunca rechaza.
   */
  unwind(): Promise<void> {
    this.#unwinding ??= this.#unwindAll();
    return this.#unwinding;
  }

  /**
   * Saca los pasos del tope hacia abajo y los deshace.
   *
   * @returns Promesa que se cumple al vaciar la pila.
   */
  async #unwindAll(): Promise<void> {
    for (let step = this.#steps.pop(); step !== undefined; step = this.#steps.pop()) await this.#undo(step);
  }

  /**
   * Deshace un paso, con su tope si es asíncrono, y avisa si falló o venció.
   *
   * @param step - Paso a deshacer.
   * @returns Promesa que nunca rechaza.
   */
  async #undo(step: UndoStep): Promise<void> {
    let trouble: UndoTrouble | undefined;
    try {
      const pending = step.undo();
      if (pending !== undefined && step.deadlineMs === undefined) await pending;
      if (pending !== undefined && step.deadlineMs !== undefined) {
        // El tope no retiene al proceso: AbortSignal.timeout usa un temporizador `unref`.
        if ((await raceAbort(pending, AbortSignal.timeout(step.deadlineMs))) === ABORTED) trouble = 'timed-out';
      }
    } catch {
      trouble = 'failed';
    }
    if (trouble === undefined) return;
    try {
      this.#onTrouble(step.phase, trouble);
    } catch {
      // El aviso es diagnóstico: si el log falla, el cierre sigue igual (L-019).
    }
  }
}
