import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppErrorHandler, ERROR_DIAGNOSTICS, writeDiagnostic } from './app-error-handler';
import { BOOT_FAILURE_CLASS } from './boot-failure';
import { UnexpectedErrorNotice } from './unexpected-error-notice';

const SECRET = 'password=hunter2';

interface Setup {
  readonly handler: AppErrorHandler;
  readonly notice: UnexpectedErrorNotice;
  readonly lines: string[];
}

/**
 * Arma el manejador con una salida de diagnóstico que acumula las líneas (o que falla).
 *
 * @param sink - Salida de diagnóstico; por defecto, la que acumula en `lines`.
 * @returns El manejador, el estado del aviso y las líneas escritas.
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

beforeEach(() => {
  document.body.innerHTML = '<dbm-root></dbm-root>';
});

// Las pruebas de componentes comparten un mismo jsdom entre archivos: se quita del documento lo que esta prueba dejó
// (la raíz o el aviso de arranque con su <main>) para no duplicar el landmark en las pruebas de axe de otro archivo.
afterEach(() => {
  document.body.replaceChildren();
});

describe('AppErrorHandler', () => {
  it('después del primer dibujo muestra el aviso de la raíz y registra el error sin su mensaje', () => {
    const { handler, notice, lines } = setup();
    notice.markRendered();

    handler.handleError(new Error(SECRET));

    expect(notice.visible()).toBe(true);
    expect(lines).toEqual(['dbm: unhandled error kind=Error code=- count=1']);
    expect(document.querySelector(`.${BOOT_FAILURE_CLASS}`)).toBeNull();
  });

  it('antes del primer dibujo muestra el aviso de arranque fallido', () => {
    const { handler, notice } = setup();

    handler.handleError(new Error(SECRET));

    expect(document.querySelector(`.${BOOT_FAILURE_CLASS}`)).not.toBeNull();
    expect(document.body.textContent).not.toContain(SECRET);
    expect(notice.visible()).toBe(false);
  });

  it('un error en bucle deja un solo aviso y O(log n) líneas: 1, 2, 4, 8…', () => {
    const { handler, notice, lines } = setup();
    notice.markRendered();
    const times = 1_000;

    for (let i = 0; i < times; i += 1) {
      handler.handleError(new RangeError(SECRET));
    }

    expect(notice.visible()).toBe(true);
    expect(lines.map((line) => line.split('count=')[1])).toEqual([
      '1',
      '2',
      '4',
      '8',
      '16',
      '32',
      '64',
      '128',
      '256',
      '512',
    ]);
    expect(lines.join('\n')).not.toContain(SECRET);
  });

  it('con el aviso cerrado, el próximo error lo vuelve a mostrar', () => {
    const { handler, notice } = setup();
    notice.markRendered();
    handler.handleError(new Error('a'));
    notice.dismiss();

    handler.handleError(new Error('b'));

    expect(notice.visible()).toBe(true);
  });

  it('un error lanzado mientras maneja otro no recursiona', () => {
    const lines: string[] = [];
    const ref: { handler?: AppErrorHandler } = {};
    const reentrant = (line: string): void => {
      lines.push(line);
      ref.handler?.handleError(new Error('desde la salida'));
    };
    const built = setup(reentrant);
    ref.handler = built.handler;
    built.notice.markRendered();

    built.handler.handleError(new Error('primero'));

    expect(lines).toHaveLength(1);
    expect(built.notice.visible()).toBe(true);
  });

  it('si el propio manejador falla, no lanza y deja de manejar en lugar de entrar en bucle', () => {
    let calls = 0;
    const failing = (): void => {
      calls += 1;
      throw new Error('la consola falló');
    };
    const { handler } = setup(failing);

    expect(() => {
      handler.handleError(new Error('a'));
    }).not.toThrow();
    expect(() => {
      handler.handleError(new Error('b'));
    }).not.toThrow();
    expect(calls).toBe(1);
  });

  it('un error cuyo name lanza al leerlo tampoco escapa del manejador', () => {
    const { handler } = setup();
    const hostile = Object.defineProperty({}, 'name', {
      get(): never {
        throw new Error(SECRET);
      },
    });

    expect(() => {
      handler.handleError(hostile);
    }).not.toThrow();
  });
});

describe('writeDiagnostic', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('pasa la línea, y solo la línea, al ErrorHandler de Angular (que la escribe en la consola)', () => {
    const angular = vi.spyOn(ErrorHandler.prototype, 'handleError').mockImplementation(() => undefined);

    writeDiagnostic('dbm: unhandled error kind=Error code=- count=1');

    expect(angular).toHaveBeenCalledExactlyOnceWith('dbm: unhandled error kind=Error code=- count=1');
  });

  it('es la salida de diagnóstico por defecto', () => {
    TestBed.configureTestingModule({});

    expect(TestBed.inject(ERROR_DIAGNOSTICS)).toBe(writeDiagnostic);
  });
});
