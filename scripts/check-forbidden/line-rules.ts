// Reglas por línea para cualquier lenguaje del repositorio: el marcador de pendiente (también en plural) y, en los
// lenguajes que no son TS ni JS, los nombres de motores. Las expresiones llevan un escape Unicode en medio de la
// palabra para que este archivo no coincida consigo mismo: check:forbidden se revisa sin excepciones.
import { requestWindow } from './emails.ts';
import { findEngineMatch } from './engine-names.ts';
import type { Hit } from './rules.ts';

// En mayúsculas a propósito: «todo» y «todos» en minúsculas son palabras comunes en los comentarios en castellano.
const PENDING_MARKER = /\b(?:T\u004FDO|F\u0049XME)[Ss]?\b/u;

/**
 * Lo que necesita el revisor por línea: los motores tolerados y el destino de los hallazgos.
 */
export interface LineScan {
  /**
   * Nombres de motores tolerados. `undefined` = no se buscan motores por línea, porque en TS y JS
   * el parser los revisa token por token.
   */
  readonly engines: ReadonlySet<string> | undefined;
  /** Destino de cada regla rota, con su línea. */
  readonly hit: Hit;
  /** `true` si se busca un email en una petición por línea (lenguajes sin el parser de TS; 015 T026). */
  readonly privacy: boolean;
}

/**
 * Revisa una línea: marcador de pendiente y, si corresponde, nombres de motor.
 *
 * @param scan - Motores tolerados y destino de los hallazgos.
 * @param text - Contenido de la línea, sin el salto de línea.
 * @param line - Número de línea, desde 1.
 *
 * Efectos: informa cada regla rota con `scan.hit`. No devuelve nada.
 */
function checkLine(scan: LineScan, text: string, line: number): void {
  if (PENDING_MARKER.test(text)) {
    scan.hit('pending-marker', line);
  }
  const engine = scan.engines === undefined ? undefined : findEngineMatch(text, scan.engines);
  if (engine !== undefined) {
    scan.hit('engine-name-outside-plugins', line, engine.name);
  }
}

/**
 * Recorre un archivo línea por línea y aplica las reglas de `checkLine`. Si `scan.privacy` está activo, también la
 * regla de privacidad (`user-data-in-request`), con la ventana de `requestWindow`.
 *
 * @param text - Contenido completo del archivo.
 * @param scan - Motores tolerados, destino de los hallazgos y si se busca privacidad.
 *
 * Por qué: se parte el texto sin armar una lista de líneas, así la memoria no crece con el archivo.
 * Complejidad: O(c), c = caracteres del archivo. Memoria adicional O(l), l = largo de la línea más larga;
 * el texto del archivo ya lo tiene en memoria quien llama.
 */
export function scanLines(text: string, scan: LineScan): void {
  const sendsEmail = scan.privacy ? requestWindow() : undefined;
  forEachLine(text, (content, line) => {
    checkLine(scan, content, line);
    if (sendsEmail?.(content, line) === true) {
      scan.hit('user-data-in-request', line);
    }
  });
}

/**
 * Revisa solo la regla de privacidad en cada línea de un archivo de texto que no es código del producto (YAML de CI,
 * Dockerfile, Makefile, Terraform): ahí los marcadores de pendiente y los nombres de motores no aplican.
 *
 * @param text - Contenido completo del archivo.
 * @param hit - Destino de los hallazgos.
 *
 * Complejidad: O(c), c = caracteres del archivo; memoria adicional O(l), l = largo de la línea más larga.
 */
export function scanPrivacyLines(text: string, hit: Hit): void {
  const sendsEmail = requestWindow();
  forEachLine(text, (content, line) => {
    if (sendsEmail(content, line)) {
      hit('user-data-in-request', line);
    }
  });
}

/**
 * Recorre un texto línea por línea sin armar una lista de líneas.
 *
 * @param text - Contenido completo del archivo.
 * @param visit - Recibe cada línea sin el salto final y su número, desde 1.
 *
 * Por qué: se parte el texto sin armar una lista de líneas, así la memoria no crece con el archivo.
 * Complejidad: O(c), c = caracteres del archivo. Memoria adicional O(l), l = largo de la línea más larga;
 * el texto del archivo ya lo tiene en memoria quien llama.
 */
function forEachLine(text: string, visit: (content: string, line: number) => void): void {
  let start = 0;
  let line = 1;
  for (;;) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    visit(text.slice(start, end), line);
    if (newline === -1) {
      return;
    }
    start = newline + 1;
    line += 1;
  }
}
