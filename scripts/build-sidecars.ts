// `npm run build:sidecars` (001 T021, NC-001.3): empaqueta `core`, `engine` y sus hilos con esbuild en `dist/backend/`
// (ignorada por Git y por todos los controles), o en `--out-dir=<ruta absoluta>`. Lo llama `scripts/dev/build.sh` antes de
// compilar el shell. Salida: 0 y la lista de archivos en stdout; 1 con `build-sidecars: <código>: <detalle>` en stderr;
// 2 si los argumentos no sirven.
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { bundleSidecars } from './sidecar-bundle/build.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE_EXIT = 2;

/**
 * Lee `--out-dir` del `argv`; sin él, `dist/backend/` de la raíz.
 *
 * @param argv - Argumentos del script, sin el ejecutable ni la ruta.
 * @returns La carpeta de salida absoluta, o `undefined` si los argumentos no sirven.
 */
function outDirFrom(argv: readonly string[]): string | undefined {
  try {
    const { values } = parseArgs({ args: [...argv], options: { 'out-dir': { type: 'string' } }, strict: true });
    const outDir = values['out-dir'] ?? join(ROOT, 'dist', 'backend');
    return isAbsolute(outDir) ? outDir : undefined;
  } catch {
    return undefined;
  }
}

const outDir = outDirFrom(process.argv.slice(2));
if (outDir === undefined) {
  process.stderr.write('build-sidecars: uso: build-sidecars.ts [--out-dir=<ruta absoluta>]\n');
  process.exitCode = USAGE_EXIT;
} else {
  const result = await bundleSidecars({ root: ROOT, outDir });
  if (result.ok) {
    process.stdout.write(`${result.value.outputs.map((file) => join(outDir, file)).join('\n')}\n`);
  } else {
    process.stderr.write(`build-sidecars: ${result.error.code}: ${result.error.detail}\n`);
    process.exitCode = 1;
  }
}
