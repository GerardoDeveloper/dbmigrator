// Pruebas adversariales del filtro de multiclic de dbm-button (010 T005, §27.4, §27.7).
// El átomo descarta todo `click` con `detail > 1`. En Chromium la cuenta de clics la lleva el navegador por tiempo y
// posición, no por elemento: medido con Playwright sobre el Chromium fijado de la imagen e2e, un toque sobre un botón B
// que apareció bajo el dedo después de tocar A llega con `detail` 2, y los siguientes con 3, 4… mientras sigan rápidos.
// Estas pruebas reproducen esas secuencias con eventos sintéticos (deterministas, sin reloj).
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Button } from './button';

// Anfitrión: el botón A («Detener») deja su lugar a B («Sí, detener»), como una confirmación urgente de un clic (§27.7).
@Component({
  selector: 'dbm-button-multiclick-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  template: `
    @if (asking()) {
      <dbm-button class="confirm" (pressed)="confirms.update((n) => n + 1)">Sí, detener</dbm-button>
    } @else {
      <dbm-button class="ask" [disabled]="disabled()" (pressed)="asking.set(true)">Detener</dbm-button>
    }
  `,
})
class Host {
  readonly asking = signal(false);
  readonly disabled = signal(false);
  readonly confirms = signal(0);
}

/**
 * Manda un `click` de mouse o de toque con la cuenta de clics dada, como lo hace el navegador.
 *
 * @param root - Raíz del anfitrión.
 * @param selector - Selector del `dbm-button`.
 * @param detail - Cuenta de clics seguidos.
 */
function clickAt(root: HTMLElement, selector: string, detail: number): void {
  const button = root.querySelector<HTMLButtonElement>(`${selector} button`);
  if (button === null) {
    throw new Error(`falta ${selector}`);
  }
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
}

/**
 * Renderiza el anfitrión.
 *
 * @returns El fixture y su raíz.
 */
async function render(): Promise<{ host: Host; root: HTMLElement; settle: () => Promise<void> }> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return {
    host: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    settle: () => fixture.whenStable(),
  };
}

describe('dbm-button (adversarial): multiclic', () => {
  // Defecto: el primer clic de B llega con detail 2 porque el navegador lo cuenta como segundo clic en el mismo lugar.
  // Es el primer clic que recibe B: no es un «clic de más» sobre el mismo botón y no se puede perder.
  it('un botón que aparece bajo el puntero tras otro clic emite con su primer clic (detail 2)', async () => {
    const { host, root, settle } = await render();
    clickAt(root, '.ask', 1);
    await settle();

    clickAt(root, '.confirm', 2);

    expect(host.confirms()).toBe(1);
  });

  // Defecto más grave: mientras el usuario siga haciendo clic rápido, la cuenta sube (2, 3, 4…) y B no emite nunca.
  // Una confirmación urgente de un clic (§27.7, parada de emergencia) quedaría muda mientras el usuario insiste.
  it('clics rápidos sostenidos sobre la confirmación emiten al menos una vez', async () => {
    const { host, root, settle } = await render();
    clickAt(root, '.ask', 1);
    await settle();

    for (const detail of [2, 3, 4, 5, 6]) {
      clickAt(root, '.confirm', detail);
    }

    expect(host.confirms()).toBeGreaterThanOrEqual(1);
  });

  // Defecto: el primer clic cayó con el botón deshabilitado (se ignora, bien) y el botón se habilitó enseguida; el
  // segundo clic llega con detail 2 y también se pierde: ninguno de los dos clics del usuario hizo nada.
  it('si el primer clic cayó deshabilitado, el siguiente clic con el botón ya habilitado emite', async () => {
    const { host, root, settle } = await render();
    host.disabled.set(true);
    await settle();
    clickAt(root, '.ask', 1);
    host.disabled.set(false);
    await settle();

    clickAt(root, '.ask', 2);

    expect(host.asking()).toBe(true);
  });

  // Lo que sí tiene que aguantar: un clic simple sobre B (cuenta reiniciada) emite una vez.
  it('control: un clic simple sobre el botón nuevo emite una vez', async () => {
    const { host, root, settle } = await render();
    clickAt(root, '.ask', 1);
    await settle();

    clickAt(root, '.confirm', 1);

    expect(host.confirms()).toBe(1);
  });
});
