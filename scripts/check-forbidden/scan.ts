// Revisión de un archivo: la ruta (nombres de motores en carpetas o en el nombre), las reglas por línea de cualquier
// lenguaje y, para TS y JS, las reglas que necesitan distinguir comentario, string y código (script-scan.ts).
import { readFileSync } from 'node:fs';

import { extensionOf, toPosixPath } from '../tooling/files.ts';
import { engineInPath, ignoredEngines } from './engine-names.ts';
import { scanLines } from './line-rules.ts';
import { fileReporter } from './rules.ts';
import { SCRIPT_EXTENSIONS, scanScript } from './script-scan.ts';
import type { Report } from './types.ts';

// Código de cualquier lenguaje del repositorio (los marcadores de pendiente valen para todos).
const CODE_EXTENSIONS: ReadonlySet<string> = new Set([
  ...SCRIPT_EXTENSIONS,
  '.html',
  '.css',
  '.scss',
  '.go',
  '.java',
  '.kt',
  '.kts',
  '.rs',
  '.proto',
  '.sh',
  '.bash',
  '.py',
]);

export interface ScannedFile {
  readonly root: string;
  readonly absolutePath: string;
}

// Complejidad: O(c), c = caracteres del archivo (una pasada por línea y, en TS y JS, un recorrido del árbol).
export function scanFile(target: ScannedFile, report: Report): void {
  const path = toPosixPath(target.root, target.absolutePath);
  const hit = fileReporter(path, report);
  const engines = ignoredEngines(path);
  const inPath = engines === undefined ? undefined : engineInPath(path, engines);
  if (inPath !== undefined) {
    hit('engine-name-outside-plugins', 1, inPath);
  }
  const extension = extensionOf(target.absolutePath);
  if (!CODE_EXTENSIONS.has(extension)) {
    return;
  }
  const text = readFileSync(target.absolutePath, 'utf8');
  const script = SCRIPT_EXTENSIONS.has(extension);
  scanLines(text, { engines: script ? undefined : engines, hit });
  if (script) {
    scanScript({ path, extension, text, engines }, hit);
  }
}
