// Reglas por línea para cualquier lenguaje del repositorio: el marcador de pendiente (también en plural) y, en los
// lenguajes que no son TS ni JS, los nombres de motores. Las expresiones llevan un escape Unicode en medio de la
// palabra para que este archivo no coincida consigo mismo: check:forbidden se revisa sin excepciones.
import { findEngineMatch } from './engine-names.ts';
import type { Hit } from './rules.ts';

// En mayúsculas a propósito: «todo» y «todos» en minúsculas son palabras comunes en los comentarios en castellano.
const PENDING_MARKER = /\b(?:T\u004FDO|F\u0049XME)[Ss]?\b/u;

export interface LineScan {
  // Nombres de motores tolerados; undefined = no se buscan motores por línea (TS y JS los revisa el parser).
  readonly engines: ReadonlySet<string> | undefined;
  readonly hit: Hit;
}

function checkLine(scan: LineScan, text: string, line: number): void {
  if (PENDING_MARKER.test(text)) {
    scan.hit('pending-marker', line);
  }
  const engine = scan.engines === undefined ? undefined : findEngineMatch(text, scan.engines);
  if (engine !== undefined) {
    scan.hit('engine-name-outside-plugins', line, engine.name);
  }
}

// Complejidad: O(c), c = caracteres del archivo; memoria O(l), l = largo de la línea más larga.
export function scanLines(text: string, scan: LineScan): void {
  let start = 0;
  let line = 1;
  for (;;) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    checkLine(scan, text.slice(start, end), line);
    if (newline === -1) {
      return;
    }
    start = newline + 1;
    line += 1;
  }
}
