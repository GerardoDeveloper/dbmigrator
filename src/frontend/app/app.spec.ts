import { ApplicationInitStatus, ErrorHandler } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from './app';
import { appConfig } from './app.config';
import { ERROR_DIAGNOSTICS } from './errors/app-error-handler';

// Texto que imita lo que un error podría citar; nunca tiene que llegar a la pantalla ni a la consola.
const SECRET = '/home/ana/clientes.csv password=hunter2';
let lines: string[] = [];

beforeEach(async () => {
  lines = [];
  // Sin relanzar: la prueba mira el camino real de un error sin atrapar, que termina en el ErrorHandler de la app.
  TestBed.configureTestingModule({
    rethrowApplicationErrors: false,
    providers: [...appConfig.providers, { provide: ERROR_DIAGNOSTICS, useValue: (line: string) => lines.push(line) }],
  });
  await TestBed.inject(ApplicationInitStatus).donePromise;
});

/**
 * Renderiza el componente raíz con la configuración real de la app y lo cuelga del documento (foco y axe).
 *
 * @returns El fixture y su elemento.
 */
async function render(): Promise<{ fixture: ComponentFixture<App>; host: HTMLElement }> {
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  return { fixture, host };
}

/**
 * Lanza un error sin atrapar por el ErrorHandler de la app y espera a que se dibuje.
 *
 * @param fixture - Raíz ya dibujada.
 */
async function fail(fixture: ComponentFixture<App>): Promise<void> {
  TestBed.inject(ErrorHandler).handleError(new Error(SECRET));
  await fixture.whenStable();
}

describe('App (componente raíz)', () => {
  it('muestra el nombre del producto, tomado del catálogo, como único encabezado de nivel 1', async () => {
    const headings = (await render()).host.querySelectorAll('h1');

    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent.trim()).toBe('DBMigrator');
  });

  it('pone el contenido dentro de un único landmark main', async () => {
    const { host } = await render();

    expect(host.querySelectorAll('main')).toHaveLength(1);
    expect(host.querySelector('main h1')).not.toBeNull();
  });

  it('pone el título de la ventana desde el catálogo', async () => {
    document.title = '';
    await render();

    expect(document.title).toBe('DBMigrator');
  });

  it('aplica el tema sobre <html> al arrancar', () => {
    expect(document.documentElement.style.getPropertyValue('--dbm-color-background')).toContain('light-dark(');
  });

  it('usa el layout base con textos del catálogo y solo la entrada de navegación que existe', async () => {
    const { host } = await render();

    expect(host.querySelector('a')?.textContent.trim()).toBe('Saltar al contenido');
    expect(host.querySelector('header')?.textContent.trim()).toBe('DBMigrator');
    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe('Navegación principal');
    const links = [...host.querySelectorAll('nav a')];
    expect(links.map((link) => link.textContent.trim())).toEqual(['Inicio']);
    expect(links[0]?.getAttribute('aria-current')).toBe('page');
  });

  it('sin errores, la región de avisos está vacía', async () => {
    const { host } = await render();

    expect(host.querySelector('[role="alert"]')?.textContent.trim()).toBe('');
  });

  it('un error sin atrapar muestra el aviso con Qué pasó / Por qué puede ser / Qué hacer, sin el mensaje original', async () => {
    const { fixture, host } = await render();

    await fail(fixture);

    const alert = host.querySelector('[role="alert"]');
    const terms = [...(alert?.querySelectorAll('dt') ?? [])].map((node) => node.textContent.trim());
    expect(terms).toEqual(['Qué pasó', 'Por qué puede ser', 'Qué hacer']);
    expect(alert?.textContent).toContain('Algo no salió como esperábamos');
    expect(host.textContent).not.toContain('hunter2');
    expect(lines.join('\n')).not.toContain('hunter2');
  });

  it('un error repetido no apila avisos', async () => {
    const { fixture, host } = await render();

    await fail(fixture);
    await fail(fixture);
    await fail(fixture);

    expect(host.querySelectorAll('dbm-problem-message')).toHaveLength(1);
  });

  it('cerrar el aviso lo quita y deja el foco en el contenido', async () => {
    const { fixture, host } = await render();
    await fail(fixture);

    host.querySelector<HTMLButtonElement>('[role="alert"] button')?.click();
    await fixture.whenStable();

    expect(host.querySelector('dbm-problem-message')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('main'));
  });

  it('un error de la ventana (evento error) también muestra el aviso', async () => {
    const { fixture, host } = await render();

    const event = new ErrorEvent('error', { error: new Error(SECRET), message: SECRET, cancelable: true });
    window.dispatchEvent(event);
    await fixture.whenStable();

    expect(event.defaultPrevented).toBe(true);
    expect(host.querySelector('dbm-problem-message')).not.toBeNull();
    expect(host.textContent).not.toContain('hunter2');
  });

  it('un rechazo sin atrapar (unhandledrejection) también muestra el aviso', async () => {
    const { fixture, host } = await render();

    const event = Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason: new Error(SECRET) });
    window.dispatchEvent(event);
    await fixture.whenStable();

    expect(host.querySelector('dbm-problem-message')).not.toBeNull();
    expect(lines).toHaveLength(1);
  });

  it.each([
    ['sin aviso', false],
    ['con aviso', true],
  ])('sin violaciones de axe-core: %s', async (_name, withNotice) => {
    const { fixture, host } = await render();
    if (withNotice) {
      await fail(fixture);
    }

    const result = await axe.run(host);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
