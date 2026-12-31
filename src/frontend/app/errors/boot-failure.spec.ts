import catalog from '@shared/i18n/es-AR.json';
import axe from 'axe-core';
import { beforeEach, describe, expect, it } from 'vitest';

import { BOOT_FAILURE_CLASS, showBootFailure } from './boot-failure';

beforeEach(() => {
  document.body.innerHTML = '<dbm-root><main><h1>a medias</h1></main></dbm-root>';
});

describe('showBootFailure', () => {
  it('reemplaza la página por un aviso role=alert con título y las tres partes del catálogo', () => {
    const drawn = showBootFailure(document);

    const alert = document.querySelector(`.${BOOT_FAILURE_CLASS}`);
    expect(drawn).toBe(true);
    expect(document.querySelector('dbm-root')).toBeNull();
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.closest('main')).not.toBeNull();
    expect(alert?.querySelector('h1')?.textContent).toBe(catalog.errors.boot.title);
    const parts = [...(alert?.querySelectorAll('dt, dd') ?? [])].map((node) => node.textContent);
    expect(parts).toEqual([
      catalog.errors.labels.what,
      catalog.errors.boot.what,
      catalog.errors.labels.why,
      catalog.errors.boot.why,
      catalog.errors.labels.action,
      catalog.errors.boot.action,
    ]);
  });

  it('es idempotente: la segunda vez no dibuja otro aviso', () => {
    showBootFailure(document);

    expect(showBootFailure(document)).toBe(false);
    expect(document.querySelectorAll(`.${BOOT_FAILURE_CLASS}`)).toHaveLength(1);
  });

  it('sin violaciones de axe-core', async () => {
    showBootFailure(document);

    const result = await axe.run(document.body);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
