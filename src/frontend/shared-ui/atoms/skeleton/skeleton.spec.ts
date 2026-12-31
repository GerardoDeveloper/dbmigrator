import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { Skeleton, SKELETON_MAX_LINES } from './skeleton';

// Anfitrión: el átomo con la cantidad de líneas que se le pase, como lo usaría una molécula.
@Component({
  selector: 'dbm-skeleton-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton],
  template: `<dbm-skeleton [lines]="lines()" />`,
})
class SkeletonHost {
  readonly lines = signal<number>(1);
}

/**
 * Renderiza el anfitrión con una cantidad de líneas y lo cuelga del documento.
 *
 * @param lines - Líneas pedidas.
 * @returns El fixture y el elemento del átomo.
 */
async function render(lines: number): Promise<{ fixture: ComponentFixture<SkeletonHost>; skeleton: HTMLElement }> {
  const fixture = TestBed.createComponent(SkeletonHost);
  fixture.componentInstance.lines.set(lines);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const skeleton = root.querySelector<HTMLElement>('dbm-skeleton');
  if (skeleton === null) {
    throw new Error('no se dibujó dbm-skeleton');
  }
  return { fixture, skeleton };
}

describe('dbm-skeleton (átomo)', () => {
  it('sin entrada dibuja una línea', async () => {
    const fixture = TestBed.createComponent(Skeleton);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.line')).toHaveLength(1);
  });

  it('dibuja tantas líneas como pide lines', async () => {
    const { skeleton } = await render(4);

    expect(skeleton.querySelectorAll('.line')).toHaveLength(4);
  });

  it('es decorativo: queda fuera del árbol de accesibilidad y no tiene nada enfocable ni texto', async () => {
    const { skeleton } = await render(3);

    expect(skeleton.getAttribute('aria-hidden')).toBe('true');
    expect(skeleton.textContent.trim()).toBe('');
    expect(skeleton.querySelector('[tabindex], button, a, input')).toBeNull();
  });

  it('cambia la cantidad de líneas cuando cambia la entrada', async () => {
    const { fixture, skeleton } = await render(2);
    fixture.componentInstance.lines.set(5);
    await fixture.whenStable();

    expect(skeleton.querySelectorAll('.line')).toHaveLength(5);
  });

  it.each<[string, number, number]>([
    ['cero', 0, 1],
    ['negativo', -3, 1],
    ['decimal', 2.9, 2],
    ['NaN', Number.NaN, 1],
    ['infinito', Number.POSITIVE_INFINITY, 1],
    ['desmedido', 1_000_000_000, SKELETON_MAX_LINES],
  ])('una cantidad rara (%s) se normaliza sin romper', async (_name, requested, expected) => {
    const { skeleton } = await render(requested);

    expect(skeleton.querySelectorAll('.line')).toHaveLength(expected);
  });

  it('acepta la cantidad como atributo de texto (numberAttribute)', async () => {
    @Component({
      selector: 'dbm-skeleton-attr-host',
      changeDetection: ChangeDetectionStrategy.OnPush,
      imports: [Skeleton],
      template: `<dbm-skeleton lines="3" />`,
    })
    class AttrHost {}
    const fixture = TestBed.createComponent(AttrHost);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.line')).toHaveLength(3);
  });

  it('sin violaciones de axe-core', async () => {
    const { fixture } = await render(3);

    const result = await axe.run(fixture.nativeElement as HTMLElement);

    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});
