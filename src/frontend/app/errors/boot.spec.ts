import { ChangeDetectionStrategy, Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { appConfig } from '../app.config';
import { ERROR_DIAGNOSTICS } from './app-error-handler';
import { BOOT_FAILURE_CLASS } from './boot-failure';

const SECRET = 'password=hunter2';
let lines: string[] = [];

// Raíz que falla al construirse: bootstrapApplication rechaza.
@Component({ selector: 'dbm-root', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
class FailsOnCreate {
  constructor() {
    throw new Error(SECRET);
  }
}

// Raíz que se crea bien y falla en su primer dibujo: bootstrapApplication resuelve, el error va al ErrorHandler.
@Component({ selector: 'dbm-root', changeDetection: ChangeDetectionStrategy.OnPush, template: '{{ broken() }}' })
class FailsOnRender {
  protected broken(): string {
    throw new Error(SECRET);
  }
}

const config = {
  providers: [...appConfig.providers, { provide: ERROR_DIAGNOSTICS, useValue: (line: string) => lines.push(line) }],
};

/**
 * Espera a que el arranque termine su primer dibujo (o falle en él).
 *
 * @returns La promesa del próximo ciclo de tareas.
 */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve);
  });
}

beforeEach(() => {
  lines = [];
  document.body.innerHTML = '<dbm-root></dbm-root>';
});

// Las pruebas de componentes comparten un mismo jsdom entre archivos: se quita del documento lo que esta prueba dejó
// (la raíz o el aviso de arranque con su <main>) para no duplicar el landmark en las pruebas de axe de otro archivo.
afterEach(() => {
  document.body.replaceChildren();
});

describe('arranque fallido', () => {
  it('si la raíz no se puede crear, se ve el aviso de arranque y la consola no recibe el mensaje', async () => {
    await expect(bootstrapApplication(FailsOnCreate, config)).rejects.toThrow();

    expect(document.querySelector(`.${BOOT_FAILURE_CLASS}`)?.getAttribute('role')).toBe('alert');
    expect(document.body.textContent).not.toContain('hunter2');
    expect(lines.join('\n')).not.toContain('hunter2');
    expect(lines.length).toBeGreaterThan(0);
  });

  it('si la raíz falla en su primer dibujo, también se ve el aviso de arranque', async () => {
    const app = await bootstrapApplication(FailsOnRender, config);
    await nextTask();

    expect(document.querySelector(`.${BOOT_FAILURE_CLASS}`)).not.toBeNull();
    expect(document.body.textContent).not.toContain('hunter2');
    app.destroy();
  });
});
