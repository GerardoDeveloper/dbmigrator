// Empaquetado de los sidecars `core` y `engine` y de sus hilos con esbuild (001 T021, NC-001.3). Salida: una carpeta
// plana con `core.js`, `engine.js`, un `<nombre>.worker.js` por hilo y un `package.json` que marca los `.js` como ESM, para
// que Node los cargue igual aunque la carpeta se copie fuera del repositorio (el shell de 012 la incluye como recurso).
// Patrón: ninguno; es una función que arma opciones y llama a esbuild.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { build, type Metafile, type Plugin } from 'esbuild';

import { type BundleEntry, type BundleResult, sidecarEntries } from './entries.ts';

/** Dónde empaquetar y, solo para pruebas, plugins extra de esbuild (por ejemplo, uno que agrega ruido a un módulo). */
export interface BundleOptions {
  /** Raíz del repositorio: de ahí salen `package.json`, `tsconfig.node.json` y `src/backend/`. */
  readonly root: string;
  /** Carpeta de salida, absoluta. Se borra entera antes de escribir. */
  readonly outDir: string;
  readonly plugins?: readonly Plugin[];
}

/** Lo que quedó escrito: los archivos de salida (relativos a `outDir`) y los archivos fuente que entraron. */
export interface BundleReport {
  readonly outputs: readonly string[];
  readonly inputs: ReadonlySet<string>;
}

/** Módulos nativos: se cargan de `node_modules` en tiempo de ejecución, al lado del Node del sidecar (012 R-3). */
const NATIVE_EXTERNALS: readonly string[] = ['better-sqlite3'];
const NATIVE_FILTER = new RegExp(`^(${NATIVE_EXTERNALS.join('|')})$`);

/** Código del error que lanza el reemplazo de `thread-stream` si alguien pide un transporte de pino. */
const NO_TRANSPORT_ERROR = 'DBM_PINO_TRANSPORT_NOT_BUNDLED';

// esbuild convierte los `require` de los paquetes CommonJS (pino) en llamadas a `require`; en un módulo ESM no existe,
// así que se crea uno atado al propio archivo. Sin `__dirname` a propósito: una ruta armada con él apuntaría al paquete.
const ESM_REQUIRE_BANNER =
  "import { createRequire as __dbmCreateRequire } from 'node:module';\nconst require = __dbmCreateRequire(import.meta.url);";
const OUTPUT_PACKAGE_JSON = `${JSON.stringify({ type: 'module' })}\n`;
const NODE_VERSION = /^\d+\.\d+\.\d+$/;

/**
 * Reemplaza `thread-stream` (los hilos de los transportes de pino) por un módulo que falla con un código fijo.
 *
 * Porqué: el logger escribe a un destino propio y síncrono (`PinoLogWriter`) y nunca usa transportes. Empaquetado, un
 * transporte abriría un hilo con una ruta de `node_modules/thread-stream/lib/worker.js` que en el paquete no existe; así
 * falla enseguida y con un código que se reconoce, y el código de los hilos no entra en el paquete.
 *
 * @returns El plugin de esbuild.
 */
function noPinoTransports(): Plugin {
  return {
    name: 'dbm-no-pino-transports',
    /**
     * Resuelve `thread-stream` a un módulo propio que lanza `DBM_PINO_TRANSPORT_NOT_BUNDLED` al construirse.
     *
     * Efectos: registra los ganchos de resolución y carga en esbuild. Complejidad: O(1).
     *
     * @param setupBuild - Build de esbuild que recibe los ganchos.
     */
    setup(setupBuild) {
      setupBuild.onResolve({ filter: /^thread-stream$/ }, () => ({ path: 'thread-stream', namespace: 'dbm-stub' }));
      setupBuild.onLoad({ filter: /.*/, namespace: 'dbm-stub' }, () => ({
        contents: `module.exports = class { constructor() { throw new Error(${JSON.stringify(NO_TRANSPORT_ERROR)}); } };`,
        loader: 'js',
      }));
    },
  };
}

/**
 * Deja los módulos nativos afuera del paquete, pero cargados con `require` en el momento en que se usan.
 *
 * Porqué: un `import` externo en un paquete ESM sube al principio del archivo y Node lo evalúa antes que cualquier otra
 * línea, también antes de que el punto de entrada tome stdout (012 FR-005 (a)). Envuelto en un módulo CommonJS de una
 * línea, esbuild lo evalúa recién cuando lo importa el módulo que lo usa, que es parte del import dinámico posterior.
 *
 * @returns El plugin de esbuild.
 */
function lazyNativeModules(): Plugin {
  return {
    name: 'dbm-lazy-native-modules',
    /**
     * Resuelve cada módulo nativo a un envoltorio CommonJS cuyo `require` interno queda externo.
     *
     * Efectos: registra los ganchos de resolución y carga en esbuild. Complejidad: O(1).
     *
     * @param setupBuild - Build de esbuild que recibe los ganchos.
     */
    setup(setupBuild) {
      setupBuild.onResolve({ filter: NATIVE_FILTER }, (args) =>
        args.namespace === 'dbm-native'
          ? { path: args.path, external: true }
          : { path: args.path, namespace: 'dbm-native' },
      );
      setupBuild.onLoad({ filter: /.*/, namespace: 'dbm-native' }, (args) => ({
        contents: `module.exports = require(${JSON.stringify(args.path)});`,
        loader: 'js',
      }));
    },
  };
}

/**
 * Lee la versión de Node de `engines.node` en `package.json`: la misma que se empaqueta como sidecar.
 *
 * Errores: `SIDECAR_BAD_ENGINES` si falta o no es una versión exacta `x.y.z`.
 *
 * Efectos: lee `package.json`. Complejidad: O(1) respecto del código empaquetado.
 *
 * @param root - Raíz del repositorio.
 * @returns La versión, o el error.
 */
export function nodeTarget(root: string): BundleResult<string> {
  const pkg: unknown = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const engines = typeof pkg === 'object' && pkg !== null && 'engines' in pkg ? pkg.engines : undefined;
  const node = typeof engines === 'object' && engines !== null && 'node' in engines ? engines.node : undefined;
  if (typeof node !== 'string' || !NODE_VERSION.test(node)) {
    return { ok: false, error: { code: 'SIDECAR_BAD_ENGINES', detail: String(node) } };
  }
  return { ok: true, value: node };
}

/**
 * Corre esbuild sobre las entradas y devuelve el metafile.
 *
 * Porqué de cada opción: ESM porque el código usa `import.meta.url` y `await` de primer nivel; sin mapas de fuente (la
 * spec no los pide y un mapa publicaría las rutas del equipo que compiló); `absWorkingDir` fijo en la raíz para que los
 * comentarios de ruta sean relativos y la salida no cambie según dónde esté el repositorio o la carpeta de salida.
 *
 * Errores: lanza si esbuild falla (lo atrapa `bundleSidecars`).
 *
 * @param options - Raíz, salida y plugins extra.
 * @param entries - Entradas de `sidecarEntries`.
 * @param node - Versión de Node de destino.
 * @returns El metafile de esbuild.
 */
async function runEsbuild(options: BundleOptions, entries: readonly BundleEntry[], node: string): Promise<Metafile> {
  const result = await build({
    absWorkingDir: options.root,
    entryPoints: entries.map((entry) => ({ in: entry.in, out: entry.out })),
    outdir: options.outDir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: `node${node}`,
    tsconfig: 'tsconfig.node.json',
    banner: { js: ESM_REQUIRE_BANNER },
    sourcemap: false,
    charset: 'utf8',
    metafile: true,
    logLevel: 'silent',
    plugins: [lazyNativeModules(), noPinoTransports(), ...(options.plugins ?? [])],
  });
  return result.metafile;
}

/**
 * Empaqueta `core`, `engine` y los hilos en `outDir`, que se borra antes.
 *
 * Contrato: la salida es reproducible (mismas fuentes y misma versión de esbuild dan los mismos bytes, sea cual sea
 * `outDir`) y plana; `better-sqlite3` queda externo y se carga recién al usarse. No escribe en stdout ni en stderr.
 *
 * Errores: `SIDECAR_DUPLICATE_ENTRY`, `SIDECAR_BAD_ENGINES` o `SIDECAR_BUILD_FAILED` (con el primer mensaje de esbuild).
 *
 * Efectos: borra y escribe `outDir`. Complejidad: O(s) tiempo y memoria; s = tamaño del código que entra al paquete.
 *
 * @param options - Raíz del repositorio, carpeta de salida y plugins extra.
 * @returns Los archivos escritos y las fuentes que entraron, o el error.
 */
export async function bundleSidecars(options: BundleOptions): Promise<BundleResult<BundleReport>> {
  const entries = sidecarEntries(options.root);
  if (!entries.ok) return entries;
  const node = nodeTarget(options.root);
  if (!node.ok) return node;
  rmSync(options.outDir, { recursive: true, force: true });
  mkdirSync(options.outDir, { recursive: true });
  let metafile: Metafile;
  try {
    metafile = await runEsbuild(options, entries.value, node.value);
  } catch (error) {
    const detail = error instanceof Error ? (error.message.split('\n')[0] ?? '') : 'esbuild';
    return { ok: false, error: { code: 'SIDECAR_BUILD_FAILED', detail } };
  }
  writeFileSync(join(options.outDir, 'package.json'), OUTPUT_PACKAGE_JSON);
  const outputs = [...entries.value.map((entry) => `${entry.out}.js`), 'package.json'];
  return { ok: true, value: { outputs, inputs: new Set(Object.keys(metafile.inputs)) } };
}
