import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AppErrorHandler } from './app-error-handler';
import { provideErrorHandling } from './provide-error-handling';
import { UnexpectedErrorNotice } from './unexpected-error-notice';

describe('provideErrorHandling', () => {
  it('reemplaza el ErrorHandler de Angular por el de la app', () => {
    TestBed.configureTestingModule({ providers: [provideErrorHandling()] });

    expect(TestBed.inject(ErrorHandler)).toBeInstanceOf(AppErrorHandler);
  });

  it('lleva al ErrorHandler los errores sin atrapar de la ventana y evita el informe del navegador', () => {
    TestBed.configureTestingModule({ rethrowApplicationErrors: false, providers: [provideErrorHandling()] });
    const notice = TestBed.inject(UnexpectedErrorNotice);
    notice.markRendered();
    TestBed.inject(ErrorHandler);

    const event = new ErrorEvent('error', { error: new Error('x'), cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(notice.visible()).toBe(true);
  });
});
