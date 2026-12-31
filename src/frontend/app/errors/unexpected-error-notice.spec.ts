import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { UnexpectedErrorNotice } from './unexpected-error-notice';

describe('UnexpectedErrorNotice', () => {
  it('arranca oculto y sin el primer dibujo', () => {
    const notice = TestBed.inject(UnexpectedErrorNotice);

    expect(notice.visible()).toBe(false);
    expect(notice.rendered).toBe(false);
  });

  it('markRendered marca el primer dibujo', () => {
    const notice = TestBed.inject(UnexpectedErrorNotice);

    notice.markRendered();

    expect(notice.rendered).toBe(true);
  });

  it('show muestra uno solo aunque se repita, y dismiss lo oculta', () => {
    const notice = TestBed.inject(UnexpectedErrorNotice);

    notice.show();
    notice.show();

    expect(notice.visible()).toBe(true);
    notice.dismiss();
    expect(notice.visible()).toBe(false);
  });
});
