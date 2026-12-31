import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import type { ProblemText } from '../../molecules/problem-message/problem-message';
import { ErrorState, type ErrorDetail } from './error-state';

const TEXT: ProblemText = {
  title: 'No se pudo leer el esquema',
  whatLabel: 'Qué pasó',
  what: 'La conexión se cortó a mitad de la lectura.',
  whyLabel: 'Por qué puede ser',
  why: 'El servidor se reinició o la red se cayó.',
  actionLabel: 'Qué hacer',
  action: 'Revisá la red y reintentá.',
};

const DETAIL: ErrorDetail = {
  label: 'Ver detalle técnico',
  copyLabel: 'Copiar detalle',
  text: 'ECONNRESET at read (net.js:1)\n  at Socket.onData',
};

// Anfitrión: el estado de error como lo usaría una página, con detalle opcional y contadores de las salidas.
@Component({
  selector: 'dbm-error-state-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ErrorState],
  template: `
    <dbm-error-state
      [text]="text()"
      retryLabel="Reintentar"
      [detail]="detail()"
      (retry)="retries.update((n) => n + 1)"
      (copyDetail)="copies.update((list) => [...list, $event])"
    />
    <button type="button" class="outside">Afuera</button>
  `,
})
class Host {
  readonly text = signal(TEXT);
  readonly detail = signal<ErrorDetail | undefined>(DETAIL);
  readonly retries = signal(0);
  readonly copies = signal<readonly string[]>([]);
}

interface Rendered {
  readonly fixture: ComponentFixture<Host>;
  readonly element: HTMLElement;
}

/**
 * Renderiza el anfitrión colgado del documento.
 *
 * @param detail - Detalle técnico, o `undefined` para no tenerlo (sin valor por defecto: `undefined` es un caso).
 * @returns El fixture y su elemento.
 */
async function render(detail: ErrorDetail | undefined): Promise<Rendered> {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.detail.set(detail);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  return { fixture, element };
}

/**
 * Busca un elemento que tiene que existir.
 *
 * @param element - Raíz.
 * @param selector - Selector CSS.
 * @returns El elemento.
 */
function find(element: HTMLElement, selector: string): HTMLElement {
  const found = element.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`falta ${selector}`);
  }
  return found;
}

/**
 * El `<details>` del detalle técnico, que tiene que existir.
 *
 * @param element - Raíz.
 * @returns El elemento.
 */
function details(element: HTMLElement): HTMLDetailsElement {
  const found = element.querySelector('details');
  if (found === null) {
    throw new Error('falta <details>');
  }
  return found;
}

/**
 * Los botones del organismo, por su texto.
 *
 * @param element - Raíz.
 * @param label - Texto del botón.
 * @returns El botón.
 */
function button(element: HTMLElement, label: string): HTMLButtonElement {
  const found = [...element.querySelectorAll<HTMLButtonElement>('dbm-error-state button')].find(
    (candidate) => candidate.textContent.trim() === label,
  );
  if (found === undefined) {
    throw new Error(`falta el botón ${label}`);
  }
  return found;
}

describe('dbm-error-state (organismo)', () => {
  it('muestra el problema con Qué pasó / Por qué puede ser / Qué hacer y el botón Reintentar', async () => {
    const { element } = await render(DETAIL);

    expect(find(element, 'dbm-problem-message .title').textContent).toBe(TEXT.title);
    expect([...element.querySelectorAll('dt')].map((term) => term.textContent)).toEqual([
      'Qué pasó',
      'Por qué puede ser',
      'Qué hacer',
    ]);
    expect(button(element, 'Reintentar').type).toBe('button');
  });

  it('no fija role="alert": es un mensaje en línea', async () => {
    const { element } = await render(DETAIL);

    expect(element.querySelector('[role="alert"], [aria-live="assertive"]')).toBeNull();
  });

  it('Reintentar emite retry; un doble clic emite una sola vez', async () => {
    const { fixture, element } = await render(DETAIL);
    const retry = button(element, 'Reintentar');
    retry.click();
    for (const detail of [1, 2]) {
      retry.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    }

    expect(fixture.componentInstance.retries()).toBe(2);
  });

  it('el detalle técnico arranca colapsado y se abre desde su resumen', async () => {
    const { element } = await render(DETAIL);
    const part = details(element);

    expect(part.open).toBe(false);
    expect(find(element, 'summary').textContent).toBe('Ver detalle técnico');

    find(element, 'summary').click();

    expect(part.open).toBe(true);
    expect(find(element, '.detail-text').textContent).toBe(DETAIL.text);
  });

  it('Copiar emite copyDetail con el texto del detalle; no toca el portapapeles', async () => {
    const { fixture, element } = await render(DETAIL);
    find(element, 'summary').click();

    button(element, 'Copiar detalle').click();

    expect(fixture.componentInstance.copies()).toEqual([DETAIL.text]);
  });

  it('si el detalle cambia mientras se muestra, copia el texto nuevo y sigue abierto', async () => {
    const { fixture, element } = await render(DETAIL);
    find(element, 'summary').click();
    fixture.componentInstance.detail.set({ ...DETAIL, text: 'otro detalle' });
    await fixture.whenStable();

    button(element, 'Copiar detalle').click();

    expect(details(element).open).toBe(true);
    expect(fixture.componentInstance.copies()).toEqual(['otro detalle']);
  });

  it.each<[string, ErrorDetail | undefined]>([
    ['sin detalle', undefined],
    ['con texto vacío', { ...DETAIL, text: '' }],
    ['con texto en blanco', { ...DETAIL, text: ' \n\t ' }],
  ])('%s, la parte del detalle no aparece', async (_name, detail) => {
    const { element } = await render(detail);

    expect(element.querySelector('details')).toBeNull();
    expect(button(element, 'Reintentar')).toBeDefined();
  });

  it('teclado: Reintentar y el resumen están en el orden de Tab, en ese orden', async () => {
    const { element } = await render(DETAIL);
    const order = [...element.querySelectorAll<HTMLElement>('dbm-error-state button, dbm-error-state summary')];

    expect(order.map((node) => node.textContent.trim())).toEqual([
      'Reintentar',
      'Ver detalle técnico',
      'Copiar detalle',
    ]);
    for (const node of order.slice(0, 2)) {
      node.focus();
      expect(document.activeElement).toBe(node);
    }
  });

  it('si el detalle desaparece con el foco adentro, el foco queda en el organismo', async () => {
    const { fixture, element } = await render(DETAIL);
    find(element, 'summary').click();
    button(element, 'Copiar detalle').focus();

    fixture.componentInstance.detail.set(undefined);
    await fixture.whenStable();

    expect(document.activeElement).toBe(find(element, 'dbm-error-state .root'));
  });

  it('un detalle enorme sin espacios se muestra entero, como texto y con saltos de línea', async () => {
    const huge = `<script>x</script>${'a'.repeat(100_000)}\nfin`;
    const { element } = await render({ ...DETAIL, text: huge });

    expect(find(element, '.detail-text').textContent).toBe(huge);
    expect(element.querySelector('.detail-text script')).toBeNull();
  });

  it.each<[string, ErrorDetail | undefined, boolean]>([
    ['sin detalle', undefined, false],
    ['detalle colapsado', DETAIL, false],
    ['detalle abierto', DETAIL, true],
  ])('sin violaciones de axe-core: %s', async (_name, detail, open) => {
    const { element } = await render(detail);
    if (open) {
      find(element, 'summary').click();
    }

    const result = await axe.run(element, { rules: { region: { enabled: false } } });

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
