import { describe, expect, it } from 'vitest';

describe('main (arranque del renderer)', () => {
  it('monta el componente raíz sobre el elemento dbm-root de index.html', async () => {
    // Mismo anfitrión que declara index.html: si el selector del componente raíz cambia, el arranque falla acá.
    document.body.innerHTML = '<dbm-root></dbm-root>';

    await import('./main');

    expect(document.querySelector('dbm-root main h1')?.textContent.trim()).toBe('DBMigrator');
  });
});
