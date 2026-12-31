// Pruebas adversariales de AppErrorHandler (001 T014): todo error muestra un aviso, aunque el valor lanzado sea hostil
// o la salida de diagnóstico falle; nunca lanza ni recursiona; un solo aviso aunque haya miles.
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppErrorHandler, ERROR_DIAGNOSTICS } from './app-error-handler';
import { BOOT_FAILURE_CLASS, showBootFailure } from './boot-failure';
import { UnexpectedErrorNotice } from './unexpected-error-notice';

const SECRET = 'password=hunter2';

interface Setup {
  readonly handler: AppErrorHandler;
  readonly notice: UnexpectedErrorNotice;
  readonly lines: string[];
}

/**
 * Arma el manejador con una salida de diagnóstico que acumula (o la que se pase).
 *
 * @param sink - Salida de diagnóstico.
 * @returns Manejador, aviso y líneas.
 */
function setup(sink?: (line: string) => void): Setup {
  const lines: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      AppErrorHandler,
      { provide: ErrorHandler, useExisting: AppErrorHandler },
      { provide: ERROR_DIAGNOSTICS, useValue: sink ?? ((line: string): number => lines.push(line)) },
    ],
  });
  return { handler: TestBed.inject(AppErrorHandler), notice: TestBed.inject(UnexpectedErrorNotice), lines };
}

/**
 * Error cuyo `name` lanza al leerlo.
 *
 * @returns El error hostil.
 */
function hostileName(): Error {
  return Object.defineProperty(new Error(SECRET), 'name', {
    get(): never {
      throw new Error(SECRET);
    },
  });
}

beforeEach(() => {
  document.body.innerHTML = '<dbm-root></dbm-root>';
});

// Las pruebas de componentes comparten un mismo jsdom entre archivos: se quita del documento lo que esta prueba dejó
// (la raíz o el aviso de arranque con su <main>) para no duplicar el landmark en las pruebas de axe de otro archivo.
afterEach(() => {
  document.body.replaceChildren();
});

describe('AppErrorHandler (adversarial)', () => {
  it('un error con name hostil igual muestra el aviso de la raíz', () => {
    const { handler, notice } = setup();
    notice.markRendered();

    handler.handleError(hostileName());

    expect(notice.visible()).toBe(true);
  });

  it('un error con name hostil antes del primer dibujo igual muestra el aviso de arranque', () => {
    const { handler } = setup();

    handler.handleError(hostileName());

    expect(document.querySelector(`.${BOOT_FAILURE_CLASS}`)).not.toBeNull();
  });

  it('un error hostil no deja sordo al manejador: el siguiente error normal se avisa', () => {
    const { handler, notice } = setup();
    notice.markRendered();
    handler.handleError(hostileName());
    notice.dismiss();

    handler.handleError(new Error('normal'));

    expect(notice.visible()).toBe(true);
  });

  it('si la salida de diagnóstico falla, el aviso igual se muestra', () => {
    const { handler, notice } = setup(() => {
      throw new Error('consola rota');
    });
    notice.markRendered();

    handler.handleError(new Error(SECRET));

    expect(notice.visible()).toBe(true);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['un texto secreto', SECRET],
  ])('throw de %s: aviso y línea sin datos', (_label, value) => {
    const { handler, notice, lines } = setup();
    notice.markRendered();

    expect(() => {
      handler.handleError(value);
    }).not.toThrow();
    expect(notice.visible()).toBe(true);
    expect(lines.join('\n')).not.toContain('hunter2');
  });

  it('un Proxy revocado lanzado igual muestra el aviso', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const { handler, notice } = setup();
    notice.markRendered();

    handler.handleError(proxy);

    expect(notice.visible()).toBe(true);
  });

  it('miles de errores distintos: un solo aviso y memoria O(1) (líneas O(log n))', () => {
    const { handler, notice, lines } = setup();
    notice.markRendered();
    const times = 100_000;

    for (let i = 0; i < times; i += 1) {
      handler.handleError(i % 2 === 0 ? new TypeError(`${SECRET}${String(i)}`) : `${SECRET}${String(i)}`);
    }

    expect(notice.visible()).toBe(true);
    // ⌊log2(100000)⌋ + 1 = 17 líneas.
    expect(lines).toHaveLength(17);
    expect(lines.join('\n')).not.toContain('hunter2');
  });

  it('escala: con N y 10·N errores, las líneas crecen en log2(10) ≈ 3, no linealmente', () => {
    const count = (n: number): number => {
      const { handler, notice, lines } = setup();
      notice.markRendered();
      for (let i = 0; i < n; i += 1) {
        handler.handleError(new Error('x'));
      }
      TestBed.resetTestingModule();
      return lines.length;
    };

    expect(count(10_000) - count(1_000)).toBeLessThanOrEqual(4);
  });

  it('un error dentro de show() (aviso roto) no relanza y el error siguiente no recursiona', () => {
    const { handler, notice } = setup();
    notice.markRendered();
    let calls = 0;
    notice.show = (): void => {
      calls += 1;
      handler.handleError(new Error('desde show'));
      throw new Error(SECRET);
    };

    expect(() => {
      handler.handleError(new Error('a'));
    }).not.toThrow();
    expect(calls).toBe(1);
  });

  it('cerrar el aviso y fallar de nuevo, muchas veces: siempre vuelve a mostrarse', () => {
    const { handler, notice } = setup();
    notice.markRendered();

    for (let i = 0; i < 50; i += 1) {
      handler.handleError(new Error(String(i)));
      expect(notice.visible()).toBe(true);
      notice.dismiss();
    }
  });

  it('el aviso de arranque no copia nada del error ni de la página anterior, y es idempotente', () => {
    document.body.innerHTML = `<dbm-root><p>${SECRET}</p><input value="${SECRET}"></dbm-root>`;
    const { handler } = setup();

    handler.handleError(new Error(SECRET));
    handler.handleError(new Error(SECRET));

    expect(document.querySelectorAll(`.${BOOT_FAILURE_CLASS}`)).toHaveLength(1);
    expect(document.body.innerHTML).not.toContain('hunter2');
    expect(showBootFailure(document)).toBe(false);
  });

  it('error antes del primer dibujo con foco en un campo: el foco no queda en un elemento desaparecido', () => {
    document.body.innerHTML = '<dbm-root><input id="campo"></dbm-root>';
    document.querySelector<HTMLInputElement>('#campo')?.focus();
    const { handler } = setup();

    handler.handleError(new Error(SECRET));

    expect(document.activeElement === document.body || document.activeElement?.isConnected === true).toBe(true);
  });
});
