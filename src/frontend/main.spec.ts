import { afterEach, describe, expect, it } from 'vitest';

// Las pruebas de componentes comparten un mismo jsdom entre archivos: se quita del documento lo que esta prueba dejó
// (la raíz o el aviso de arranque con su <main>) para no duplicar el landmark en las pruebas de axe de otro archivo.
afterEach(() => {
  document.body.replaceChildren();
});

describe('main (arranque del renderer)', () => {
  it('monta el componente raíz sobre el elemento dbm-root de index.html', async () => {
    // Mismo anfitrión que declara index.html: si el selector del componente raíz cambia, el arranque falla acá.
    document.body.innerHTML = '<dbm-root></dbm-root>';

    await import('./main');

    expect(document.querySelector('dbm-root main h1')?.textContent.trim()).toBe('DBMigrator');
  });
});
