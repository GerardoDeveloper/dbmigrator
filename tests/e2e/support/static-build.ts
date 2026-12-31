// Build del renderer servido desde el disco para las pruebas de Playwright (010 T002, T004 y T016). Lo usan csp.spec.ts
// (build de producción) y gallery.spec.ts (configuración `gallery`). Los builds los arma una sola vez global-setup.ts,
// uno detrás del otro, en `builtBrowserDir(<configuración>)`; cada prueba los sirve con `page.route` bajo un origen
// inventado, con la CSP estricta del WebView de Tauri: no levanta servidor ni usa red.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';

import type { Page, Route } from '@playwright/test';

import { runBounded } from '../../support/bounded-spawn.ts';

const require = createRequire(import.meta.url);
// @angular/cli no exporta su binario: se ubica desde su package.json, como en scripts/component-tests.ts.
const NG = join(dirname(require.resolve('@angular/cli/package.json')), 'bin/ng.js');
// Carpeta de los builds de global-setup.ts: fuera de outputDir de Playwright, que se limpia al empezar.
const BUILDS_DIR = join(import.meta.dirname, '../../../reports/playwright/builds');
// Nonce fijo: va en la cabecera y en el atributo ngCspNonce del raíz, como hace Tauri con el suyo.
const NONCE = 'dbm-prueba-csp';
/**
 * Tope de cada `ng build`, en milisegundos (3 minutos, L-018): un build sano tarda segundos; uno colgado se corta, se
 * mata su grupo de procesos y global-setup.ts falla con la salida, en vez de colgar la corrida.
 */
export const NG_BUILD_TIMEOUT_MS = 180_000;
/** CSP del WebView de Tauri (012 FR-004): sin `unsafe-eval` ni `unsafe-inline`; los estilos de Angular van con nonce. */
const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  `style-src 'self' 'nonce-${NONCE}'`,
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
};
const HTTP_NOT_FOUND = 404;
// Lo que cuenta como ruido en la consola: errores, advertencias y `console.assert` fallidos.
const NOISY_CONSOLE_TYPES: ReadonlySet<string> = new Set(['error', 'warning', 'assert']);
// Código que corre en la página. Va como texto porque las pruebas se compilan sin los tipos del DOM
// (tsconfig.tooling.json). Cada violación de la CSP se escribe en la consola, donde la junta collectProblems.
const REPORT_VIOLATIONS = `document.addEventListener('securitypolicyviolation', (event) => {
  console.error('CSP: ' + event.violatedDirective + ' ' + event.blockedURI);
});`;

/** Lo que devuelve `ng build`: el código de salida y todo lo que escribió. */
export interface BuildResult {
  readonly status: number | null;
  readonly output: string;
}

/**
 * Compila el renderer con una configuración de angular.json en una carpeta propia.
 *
 * @param configuration - Configuración de `build` (`production`, `gallery`).
 * @param outputPath - Carpeta de salida; los archivos quedan en `<outputPath>/browser`.
 * @returns El código de `ng build` y su salida (stdout y stderr juntos).
 * @throws SpawnTimeoutError si `ng build` no termina dentro de `NG_BUILD_TIMEOUT_MS`; su grupo de procesos ya fue matado.
 * @throws SpawnFailureError si el proceso no pudo arrancar.
 * Efectos: corre `ng build` en un proceso hijo con `runBounded` y espera a que termine: bloquea el hilo durante la
 * compilación (segundos, con tope `NG_BUILD_TIMEOUT_MS`). Escribe en `outputPath`. No lanza si el build termina con
 * error: el código llega en `status`, que es `null` si lo mató una señal.
 */
export function buildRenderer(configuration: string, outputPath: string): BuildResult {
  const args = [NG, 'build', '--configuration', configuration, '--output-path', outputPath];
  const build = runBounded(process.execPath, args, { timeoutMs: NG_BUILD_TIMEOUT_MS });
  return { status: build.status, output: `${build.stdout}\n${build.stderr}` };
}

/**
 * Carpeta de salida del build de una configuración, la misma para global-setup.ts y para las pruebas.
 *
 * @param configuration - Configuración de `build` (`production`, `gallery`).
 * @returns La carpeta que recibe `--output-path`; los archivos servibles quedan en su subcarpeta `browser`.
 */
export function buildOutputDir(configuration: string): string {
  return join(BUILDS_DIR, configuration);
}

/**
 * Carpeta `browser` del build de una configuración, la que sirve `serveBuild`.
 *
 * @param configuration - Configuración de `build` ya armada por global-setup.ts.
 * @returns La ruta; no comprueba que exista (si falta, cada pedido responde 404 y la prueba falla).
 */
export function builtBrowserDir(configuration: string): string {
  return join(buildOutputDir(configuration), 'browser');
}

/**
 * Arma el manejador de `page.route` que responde cada pedido con un archivo del build.
 *
 * @param browserDir - Carpeta `browser` del build.
 * @param rootTag - Etiqueta del componente raíz (`dbm-root`, `dbm-gallery`): recibe el nonce en `ngCspNonce`.
 * @returns El manejador. El documento sale con la CSP estricta; un archivo que no existe o que sale de la carpeta, con
 * 404.
 * Efectos: lee del disco en cada pedido; no hace red. Porqué se revisa que la ruta quede dentro de `browserDir`: un pedido
 * con `..` no puede leer archivos fuera del build.
 */
export function serveBuild(browserDir: string, rootTag: string): (route: Route) => Promise<void> {
  return async (route: Route): Promise<void> => {
    const path = new URL(route.request().url()).pathname;
    const file = normalize(join(browserDir, path === '/' ? 'index.html' : path));
    const body = file.startsWith(browserDir) ? await readFile(file).catch(() => null) : null;
    if (body === null) {
      await route.fulfill({ status: HTTP_NOT_FOUND });
      return;
    }
    const contentType = CONTENT_TYPES[extname(file)] ?? 'application/octet-stream';
    if (path !== '/') {
      await route.fulfill({ body, contentType });
      return;
    }
    const html = body.toString('utf8').replace(`<${rootTag}>`, `<${rootTag} ngCspNonce="${NONCE}">`);
    await route.fulfill({ body: html, contentType, headers: { 'content-security-policy': STRICT_CSP } });
  };
}

/**
 * Registra en una lista los errores, las advertencias, los `console.assert` fallidos, las excepciones sin atrapar, los
 * pedidos fallidos y las violaciones de la CSP de la página.
 *
 * @param page - Página antes de navegar.
 * @returns La lista, que se llena mientras la página vive.
 * Efectos: registra oyentes de `console`, `pageerror`, `requestfailed` y `response` en la página, y un script de inicio
 * que escucha `securitypolicyviolation` (con `REPORT_VIOLATIONS`) para que la CSP también llegue a la consola. Los
 * oyentes duran lo que dura la página; la lista no se vacía sola.
 */
export async function collectProblems(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (NOISY_CONSOLE_TYPES.has(message.type())) {
      problems.push(message.text());
    }
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('requestfailed', (request) => problems.push(`falló ${request.url()}`));
  page.on('response', (response) => {
    if (!response.ok()) {
      problems.push(`${String(response.status())} ${response.url()}`);
    }
  });
  await page.addInitScript({ content: REPORT_VIOLATIONS });
  return problems;
}
