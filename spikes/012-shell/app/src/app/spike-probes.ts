import { rawInvoke, tryListen } from './tauri-bridge';

/** Violación de CSP capturada por el evento `securitypolicyviolation`. */
export interface Violation {
  readonly directive: string;
  readonly blocked: string;
  readonly sample: string;
  readonly policy: string;
}

/** Superficie que el arnés WebDriver usa para ejecutar las sondas S4 dentro del WebView. */
export interface SpikeHooks {
  violations: Violation[];
  rawInvoke: typeof rawInvoke;
  tryListen: typeof tryListen;
  openOverlays: () => Promise<void>;
}

declare global {
  interface Window {
    __dbmSpike: SpikeHooks;
  }
}

/**
 * Instala el recolector de violaciones de CSP y publica las sondas en `window.__dbmSpike`.
 *
 * @param openOverlays Función que abre diálogo, menú, select y snackbar de Material.
 * @returns void
 * @remarks Solo existe en el spike: el producto no expone nada en `window`.
 */
export function installHooks(openOverlays: () => Promise<void>): void {
  const hooks = window.__dbmSpike;
  hooks.rawInvoke = rawInvoke;
  hooks.tryListen = tryListen;
  hooks.openOverlays = openOverlays;
}

/**
 * Registra, lo antes posible (antes de arrancar Angular), el recolector de violaciones de CSP.
 *
 * @returns void
 */
export function installViolationCollector(): void {
  window.__dbmSpike = { violations: [] } as unknown as SpikeHooks;
  document.addEventListener('securitypolicyviolation', (event) => {
    window.__dbmSpike.violations.push({
      directive: event.effectiveDirective,
      blocked: event.blockedURI,
      sample: event.sample.slice(0, 80),
      policy: event.originalPolicy,
    });
  });
}
