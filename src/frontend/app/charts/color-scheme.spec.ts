import { DOCUMENT, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { preferredColorScheme } from './color-scheme';

/** Consulta de medios falsa: guarda el oyente de `change` para dispararlo a mano. */
class FakeQuery {
  matches: boolean;
  listener: ((event: MediaQueryListEvent) => void) | undefined;
  readonly removeEventListener = vi.fn();

  constructor(matches: boolean) {
    this.matches = matches;
  }

  addEventListener(_type: string, listener: (event: MediaQueryListEvent) => void): void {
    this.listener = listener;
  }

  change(matches: boolean): void {
    this.listener?.({ matches } as MediaQueryListEvent);
  }
}

/**
 * Crea la señal en un inyector cuyo documento tiene la ventana dada.
 *
 * @param view - `defaultView` del documento.
 * @returns La señal y el inyector, para destruirlo.
 */
function create(view: unknown): {
  scheme: ReturnType<typeof preferredColorScheme>;
  injector: Injector & { destroy(): void };
} {
  const injector = Injector.create({
    providers: [{ provide: DOCUMENT, useValue: { defaultView: view } }],
    parent: TestBed.inject(Injector),
  }) as Injector & { destroy(): void };
  const scheme = runInInjectionContext(injector, preferredColorScheme);
  return { scheme, injector };
}

describe('preferredColorScheme', () => {
  it('arranca con el esquema del sistema y cambia en vivo', () => {
    const query = new FakeQuery(true);
    const { scheme } = create({ matchMedia: () => query });

    expect(scheme()).toBe('dark');
    query.change(false);
    expect(scheme()).toBe('light');
    query.change(true);
    expect(scheme()).toBe('dark');
  });

  it('pregunta por el esquema oscuro', () => {
    const matchMedia = vi.fn(() => new FakeQuery(false));
    create({ matchMedia });

    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
  });

  it('deja de escuchar al destruirse el contexto', () => {
    const query = new FakeQuery(false);
    const { injector } = create({ matchMedia: () => query });
    injector.destroy();

    expect(query.removeEventListener).toHaveBeenCalledWith('change', query.listener);
  });

  it('sin ventana (fuera del navegador) vale claro', () => {
    const { scheme } = create(null);

    expect(scheme()).toBe('light');
  });
});
