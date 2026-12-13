import { CSP_NONCE } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideZonelessChangeDetection } from '@angular/core';
import { App } from './app/app';
import { installViolationCollector } from './app/spike-probes';

installViolationCollector();

/**
 * Lee el nonce que el shell de Tauri inyecta en la etiqueta `<style id="csp-nonce-carrier">` del `index.html`.
 *
 * @returns El nonce, o `undefined` si el shell no lo agregó (por ejemplo en `ng serve`).
 * @remarks La propiedad `.nonce` sigue legible aunque el navegador oculte el atributo.
 */
function readTauriNonce(): string | undefined {
  const carrier = document.querySelector<HTMLStyleElement>('style#csp-nonce-carrier');
  return carrier?.nonce || undefined;
}

bootstrapApplication(App, {
  providers: [
    provideZonelessChangeDetection(),
    // Control negativo del spike: con `#no-nonce` en la URL no se provee el nonce y la CSP debe bloquear estilos.
    { provide: CSP_NONCE, useValue: location.hash === '#no-nonce' ? undefined : readTauriNonce() },
  ],
}).catch((error: unknown) => {
  window.__dbmSpike.violations.push({ directive: 'bootstrap', blocked: '', sample: String(error), policy: '' });
});
