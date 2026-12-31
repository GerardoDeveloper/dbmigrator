import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from './app';
import { appConfig } from './app.config';

beforeEach(async () => {
  TestBed.configureTestingModule({ providers: appConfig.providers });
  await TestBed.inject(ApplicationInitStatus).donePromise;
});

/**
 * Renderiza el componente raíz con la configuración real de la app y devuelve su elemento.
 *
 * @returns El elemento anfitrión ya detectado.
 */
async function render(): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('App (componente raíz)', () => {
  it('muestra el nombre del producto, tomado del catálogo, como único encabezado de nivel 1', async () => {
    const headings = (await render()).querySelectorAll('h1');

    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent.trim()).toBe('DBMigrator');
  });

  it('pone el contenido dentro de un único landmark main', async () => {
    const host = await render();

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
});
