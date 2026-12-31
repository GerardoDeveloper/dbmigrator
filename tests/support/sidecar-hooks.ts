// Ganchos de resolución para correr los sidecars desde el código fuente en las pruebas de proceso real (012 T002): Node
// 24 ya ejecuta `.ts` quitando los tipos, pero no conoce los alias de tsconfig (`@lib/…`) ni los imports sin extensión
// que usa `src/`. Se carga con `node --import <este archivo> src/backend/…/main.ts`. El empaquetado real de `core.js` y
// `engine.js` con esbuild es de 001 T021; esto no entra en el producto.
import { existsSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
// Mismos alias que tsconfig.base.json, solo los de src/backend.
const ALIASES: ReadonlyMap<string, string> = new Map(
  ['domain', 'application', 'infrastructure', 'plugins', 'engine-host', 'main', 'shared', 'lib'].map((layer) => [
    `@${layer}/`,
    join(ROOT, 'src', 'backend', layer),
  ]),
);

// Archivo `.ts` que corresponde a una ruta sin extensión: `<ruta>.ts` o `<ruta>/index.ts`.
function tsFile(path: string): string | undefined {
  if (existsSync(path) && statSync(path).isFile()) return path;
  if (existsSync(`${path}.ts`)) return `${path}.ts`;
  const index = join(path, 'index.ts');
  return existsSync(index) ? index : undefined;
}

function aliasTarget(specifier: string): string | undefined {
  for (const [prefix, dir] of ALIASES) {
    if (specifier.startsWith(prefix)) return tsFile(join(dir, specifier.slice(prefix.length)));
  }
  return undefined;
}

// Solo los imports relativos de src/ y de las pruebas: los de un paquete de node_modules (CommonJS, como pino) los
// resuelve Node, y una URL `file:` en un `require` relativo no se encuentra.
function relativeTarget(specifier: string, parentURL: string | undefined): string | undefined {
  if (parentURL === undefined || !parentURL.startsWith('file:') || !specifier.startsWith('.')) return undefined;
  if (parentURL.includes('/node_modules/')) return undefined;
  return tsFile(fileURLToPath(new URL(specifier, parentURL)));
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = aliasTarget(specifier) ?? relativeTarget(specifier, context.parentURL);
    return nextResolve(target === undefined ? specifier : pathToFileURL(target).href, context);
  },
});
