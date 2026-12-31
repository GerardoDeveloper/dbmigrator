import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { ProblemMessage, type ProblemText } from './problem-message';

const TEXT: ProblemText = {
  title: 'No pudimos conectar',
  whatLabel: 'Qué pasó',
  what: 'El servidor no respondió.',
  whyLabel: 'Por qué puede ser',
  why: 'Puede estar apagado.',
  actionLabel: 'Qué hacer',
  action: 'Revisá la dirección.',
};

// Anfitrión: la molécula como la usaría una página, con o sin acciones proyectadas.
@Component({
  selector: 'dbm-problem-message-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ProblemMessage],
  template: `
    <dbm-problem-message [text]="text()">
      @if (withAction()) {
        <button type="button" (click)="clicks.update((n) => n + 1)">Reintentar</button>
      }
    </dbm-problem-message>
  `,
})
class Host {
  readonly text = signal(TEXT);
  readonly withAction = signal(true);
  readonly clicks = signal(0);
}

/**
 * Renderiza el anfitrión.
 *
 * @param withAction - Si proyecta un botón.
 * @returns El fixture y su elemento.
 */
async function render(withAction = true): Promise<{ host: Host; element: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.withAction.set(withAction);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { host: fixture.componentInstance, element };
}

describe('dbm-problem-message (molécula)', () => {
  it('muestra título y las tres partes de §27.4 en orden, como términos y descripciones', async () => {
    const { element } = await render();

    expect(element.querySelector('.title')?.textContent.trim()).toBe(TEXT.title);
    const pairs = [...element.querySelectorAll('dt, dd')].map((node) => node.textContent.trim());
    expect(pairs).toEqual([TEXT.whatLabel, TEXT.what, TEXT.whyLabel, TEXT.why, TEXT.actionLabel, TEXT.action]);
  });

  it('no fija role ni encabezados: lo decide quien la usa', async () => {
    const { element } = await render();

    expect(element.querySelector('[role]')).toBeNull();
    expect(element.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
  });

  it('proyecta las acciones y el teclado llega a ellas', async () => {
    const { host, element } = await render();
    const button = element.querySelector('button');

    button?.focus();
    button?.click();

    expect(document.activeElement).toBe(button);
    expect(host.clicks()).toBe(1);
  });

  it('sin acciones no deja una fila vacía', async () => {
    const { element } = await render(false);

    expect(element.querySelector('.actions')?.matches(':empty')).toBe(true);
  });

  it('cambia el texto cuando cambia la entrada', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    fixture.componentInstance.text.set({ ...TEXT, what: 'Otro motivo.' });
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('dd')?.textContent.trim()).toBe('Otro motivo.');
  });

  it.each([
    ['con acción', true],
    ['sin acción', false],
  ])('sin violaciones de axe-core: %s', async (_name, withAction) => {
    const { element } = await render(withAction);

    const result = await axe.run(element);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
