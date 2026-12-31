// Pruebas adversariales de la raíz (001 T014): el aviso de error se ve en todo idioma disponible, aunque el error sea
// hostil, y el foco y el teclado quedan bien al cerrarlo y al volver a fallar.
import { ApplicationInitStatus, ErrorHandler } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { config, firstValueFrom, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './app';
import { appConfig } from './app.config';
import { ERROR_DIAGNOSTICS } from './errors/app-error-handler';
import { AVAILABLE_LANGS } from './i18n/catalog-loader';

const SECRET = 'password=hunter2';
let lines: string[] = [];

beforeEach(async () => {
  lines = [];
  TestBed.configureTestingModule({
    rethrowApplicationErrors: false,
    providers: [...appConfig.providers, { provide: ERROR_DIAGNOSTICS, useValue: (line: string) => lines.push(line) }],
  });
  await TestBed.inject(ApplicationInitStatus).donePromise;
});

/**
 * Renderiza la raíz real y la cuelga del documento.
 *
 * @returns Fixture y elemento.
 */
async function render(): Promise<{ fixture: ComponentFixture<App>; host: HTMLElement }> {
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  return { fixture, host };
}

/**
 * Lanza un error por el ErrorHandler de la app y espera el dibujo.
 *
 * @param fixture - Raíz.
 * @param error - Lo que se lanza.
 */
async function fail(fixture: ComponentFixture<App>, error: unknown = new Error(SECRET)): Promise<void> {
  TestBed.inject(ErrorHandler).handleError(error);
  await fixture.whenStable();
}

describe('App (adversarial)', () => {
  it('si el catálogo del idioma activo no carga, el aviso igual se dibuja con los textos es-AR estáticos', async () => {
    const transloco = TestBed.inject(TranslocoService);
    const load = transloco.load.bind(transloco);
    // Solo `en` falla, y sin reintentos ni respaldo de Transloco: es el rechazo que `toSignal` relanzaría.
    vi.spyOn(transloco, 'load').mockImplementation((lang) =>
      lang === 'en' ? throwError(() => new Error(SECRET)) : load(lang),
    );
    // Los `transloco` de la plantilla también reciben el rechazo y no lo atrapan; en la app llega al ErrorHandler por
    // el evento `error` de la ventana. Acá se lo junta para que no termine como excepción sin atrapar de la prueba.
    const previous = config.onUnhandledError;
    const unhandled: unknown[] = [];
    config.onUnhandledError = (error: unknown) => unhandled.push(error);
    try {
      const { fixture, host } = await render();
      transloco.setActiveLang('en');
      await fixture.whenStable();

      await fail(fixture);

      expect(host.querySelector('dbm-problem-message')?.textContent).toContain('Algo no salió como esperábamos');
      expect(host.textContent).not.toContain(SECRET);
      expect(document.title).toBe('DBMigrator');
      // rxjs informa cada rechazo sin atrapar en una tarea aparte: se espera una vuelta antes de restaurar el gancho.
      await new Promise((resolve) => setTimeout(resolve));
      expect(unhandled.length).toBeGreaterThan(0);
    } finally {
      config.onUnhandledError = previous;
    }
  });

  it.each(AVAILABLE_LANGS)('con el idioma %s activo, un error igual muestra el aviso', async (lang) => {
    const { fixture, host } = await render();
    const transloco = TestBed.inject(TranslocoService);
    await firstValueFrom(transloco.load(lang));
    transloco.setActiveLang(lang);
    await fixture.whenStable();

    await fail(fixture);

    expect(host.querySelector('dbm-problem-message')).not.toBeNull();
  });

  it('un error con name hostil después del primer dibujo muestra el aviso', async () => {
    const { fixture, host } = await render();
    const hostile = Object.defineProperty(new Error(SECRET), 'name', {
      get(): never {
        throw new Error(SECRET);
      },
    });

    await fail(fixture, hostile);

    expect(host.querySelector('dbm-problem-message')).not.toBeNull();
  });

  it('throw de un texto secreto, null y un rechazo con datos: aviso sin el dato en pantalla ni consola', async () => {
    const { fixture, host } = await render();

    await fail(fixture, SECRET);
    await fail(fixture, null);
    const event = Object.assign(new Event('unhandledrejection', { cancelable: true }), {
      reason: { rows: [{ password: SECRET }] },
    });
    window.dispatchEvent(event);
    await fixture.whenStable();

    expect(host.querySelectorAll('dbm-problem-message')).toHaveLength(1);
    expect(host.textContent).not.toContain('hunter2');
    expect(lines.join('\n')).not.toContain('hunter2');
  });

  it('cerrar con el teclado (Enter sobre el botón) y volver a fallar: aviso de nuevo, foco en el main', async () => {
    const { fixture, host } = await render();
    for (let i = 0; i < 3; i += 1) {
      await fail(fixture);
      const button = host.querySelector<HTMLButtonElement>('[role="alert"] button');
      button?.focus();
      expect(document.activeElement).toBe(button);
      button?.click();
      await fixture.whenStable();
      expect(host.querySelector('dbm-problem-message')).toBeNull();
      expect(document.activeElement).toBe(host.querySelector('main'));
    }
  });

  it('un error mientras el aviso está abierto no le roba el foco al botón de cerrar', async () => {
    const { fixture, host } = await render();
    await fail(fixture);
    const button = host.querySelector<HTMLButtonElement>('[role="alert"] button');
    button?.focus();

    await fail(fixture);

    expect(document.activeElement).toBe(button);
  });

  it('un error durante la destrucción de la raíz no lanza ni deja aviso de arranque', async () => {
    const { fixture } = await render();
    const handler = TestBed.inject(ErrorHandler);
    fixture.destroy();

    expect(() => {
      handler.handleError(new Error(SECRET));
    }).not.toThrow();
    expect(document.body.textContent).not.toContain('hunter2');
  });
});
