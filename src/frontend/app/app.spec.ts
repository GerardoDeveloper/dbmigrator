import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { App } from './app';

/**
 * Renderiza el componente raíz y devuelve su elemento.
 *
 * @returns El elemento anfitrión ya detectado.
 */
function render(): HTMLElement {
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('App (componente raíz)', () => {
  it('muestra el nombre del producto como único encabezado de nivel 1', () => {
    const headings = render().querySelectorAll('h1');

    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent.trim()).toBe('DBMigrator');
  });

  it('pone el contenido dentro de un único landmark main', () => {
    const host = render();

    expect(host.querySelectorAll('main')).toHaveLength(1);
    expect(host.querySelector('main h1')).not.toBeNull();
  });
});
