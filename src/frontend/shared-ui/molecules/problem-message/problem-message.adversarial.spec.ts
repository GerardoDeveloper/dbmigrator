// Pruebas adversariales de dbm-problem-message (001 T014, §27.4): textos vacíos, enormes o con Unicode difícil y
// acciones proyectadas que aparecen y desaparecen.
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { ProblemMessage, type ProblemText } from './problem-message';

/**
 * Textos con el mismo valor en todos los campos.
 *
 * @param value - Valor.
 * @returns Los textos.
 */
function texts(value: string): ProblemText {
  return {
    title: value,
    whatLabel: value,
    what: value,
    whyLabel: value,
    why: value,
    actionLabel: value,
    action: value,
  };
}

// Anfitrión con texto y acción opcional.
@Component({
  selector: 'dbm-problem-message-adversarial-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ProblemMessage],
  template: `
    <dbm-problem-message [text]="text()">
      @if (withAction()) {
        <button type="button">Reintentar</button>
      }
    </dbm-problem-message>
  `,
})
class Host {
  readonly text = signal<ProblemText>(texts('Texto'));
  readonly withAction = signal(false);
}

/**
 * Renderiza el anfitrión y lo cuelga del documento.
 *
 * @returns Fixture y elemento.
 */
async function render(): Promise<{ fixture: ComponentFixture<Host>; element: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
}

describe('ProblemMessage (adversarial)', () => {
  it('HTML, RTL, combinantes, emoji, NUL y BOM se muestran como texto, nunca como marcado', async () => {
    const { fixture, element } = await render();
    const hard = '<img src=x onerror=alert(1)> שלום e\u0301 👩‍👩‍👧 \u0000\uFEFF';
    fixture.componentInstance.text.set(texts(hard));
    await fixture.whenStable();

    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.title')?.textContent).toBe(hard);
    expect(element.querySelectorAll('dd')).toHaveLength(3);
  });

  it('textos de 100 000 caracteres: se dibujan enteros y cada parte una sola vez', async () => {
    const { fixture, element } = await render();
    const huge = 'a'.repeat(100_000);
    fixture.componentInstance.text.set(texts(huge));
    await fixture.whenStable();

    expect(element.querySelector('dd')?.textContent).toHaveLength(100_000);
    expect(element.querySelectorAll('dt')).toHaveLength(3);
  });

  it('acción que aparece y desaparece: la fila de acciones vuelve a quedar vacía', async () => {
    const { fixture, element } = await render();
    for (const on of [true, false, true, false]) {
      fixture.componentInstance.withAction.set(on);
      await fixture.whenStable();
      expect(element.querySelector('.actions')?.matches(':empty')).toBe(!on);
    }
  });

  it('textos vacíos no rompen la estructura y no dejan violaciones de axe', async () => {
    const { fixture, element } = await render();
    fixture.componentInstance.text.set(texts(''));
    await fixture.whenStable();

    expect(element.querySelectorAll('dt')).toHaveLength(3);
    const results = await axe.run(element, { rules: { region: { enabled: false } } });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
});
