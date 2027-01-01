// Empaquetado de los sidecars `core` y `engine` y de sus hilos con esbuild (001 T021, NC-001.3). Salida: una carpeta
// plana con `core.js`, `engine.js`, un `<nombre>.worker.js` por hilo y un `package.json` que marca los `.js` como ESM, para
// que Node los cargue igual aunque la carpeta se copie fuera del repositorio (el shell de 012 la incluye como recurso).
// Patrón: ninguno; es una función que arma opciones y llama a esbuild.
import { readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

import { build, type Metafile, type Plugin } from 'esbuild';

import { type BundleEntry, type BundleResult, sidecarEntries } from './entries.ts';
import { isOwnedOutputName } from './names.ts';
import { claimOutDir, OUTPUT_PACKAGE_JSON, type OutputFile, recoverOutDir, replaceOutDir } from './out-dir.ts';

/** Dónde empaquetar y, solo para pruebas, plugins extra de esbuild (por ejemplo, uno que agrega ruido a un módulo). */
export interface BundleOptions {
  /** Raíz del repositorio: de ahí salen `package.json`, `tsconfig.node.json` y `src/backend/`. */
  readonly root: string;
  /** Carpeta de salida, absoluta. Solo se reemplaza si es salida nuestra (ver `out-dir.ts`); nunca se borra entera. */
  readonly outDir: string;
  readonly plugins?: readonly Plugin[];
}

/** Salida de esbuild en memoria: los archivos planos y el metafile. */
interface BuiltBundle {
  readonly files: readonly OutputFile[];
  readonly metafile: Metafile;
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
 * Corre esbuild sobre las entradas, en memoria (`write: false`), y devuelve los archivos y el metafile.
 *
 * Porqué de cada opción: ESM porque el código usa `import.meta.url` y `await` de primer nivel; sin mapas de fuente (la
 * spec no los pide y un mapa publicaría las rutas del equipo que compiló); `absWorkingDir` fijo en la raíz para que los
 * comentarios de ruta sean relativos y la salida no cambie según dónde esté el repositorio o la carpeta de salida.
 *
 * Errores: lanza si esbuild falla o si un archivo de salida no es plano o no tiene nombre de salida propio (lo atrapa
 * `bundleSidecars`); así nunca se escribe un archivo que la próxima corrida no reconocería como nuestro.
 *
 * @param options - Raíz, salida y plugins extra.
 * @param entries - Entradas de `sidecarEntries`.
 * @param node - Versión de Node de destino.
 * @returns Los archivos de salida y el metafile.
 */
async function runEsbuild(options: BundleOptions, entries: readonly BundleEntry[], node: string): Promise<BuiltBundle> {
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
    write: false,
    logLevel: 'silent',
    plugins: [lazyNativeModules(), noPinoTransports(), ...(options.plugins ?? [])],
  });
  const outDir = resolve(options.outDir);
  const files = result.outputFiles.map((file) => {
    const name = basename(file.path);
    if (dirname(file.path) !== outDir || !isOwnedOutputName(name)) throw new Error(`unrecognized output: ${name}`);
    return { name, contents: file.contents };
  });
  return { files, metafile: result.metafile };
}

/** Lo que se usa de un mensaje de esbuild (`Message`): el texto y, si la tiene, la ubicación. */
interface EsbuildMessage {
  readonly text: string;
  readonly location: { readonly file: string; readonly line: number } | null;
}

/**
 * Dice si lo atrapado es un `BuildFailure` de esbuild con al menos un mensaje de error.
 *
 * @param error - Lo que lanzó `build`.
 * @returns `true` si trae `errors` con un primer mensaje de texto.
 */
function hasEsbuildErrors(
  error: unknown,
): error is { readonly errors: readonly [EsbuildMessage, ...EsbuildMessage[]] } {
  if (typeof error !== 'object' || error === null || !('errors' in error) || !Array.isArray(error.errors)) return false;
  const first: unknown = error.errors[0];
  return typeof first === 'object' && first !== null && 'text' in first && typeof first.text === 'string';
}

/**
 * Arma el detalle de `SIDECAR_BUILD_FAILED`: el primer mensaje de esbuild con su archivo (relativo a la raíz) y línea.
 *
 * Porqué: el mensaje de `BuildFailure` empieza con «Build failed with N errors», que no dice qué falló. Sin rutas del
 * equipo: un archivo absoluto se muestra relativo a la raíz (o solo su nombre si está afuera) y la raíz se quita del texto.
 *
 * @param error - Lo que se atrapó al correr esbuild.
 * @param root - Raíz del repositorio.
 * @returns El detalle, en una línea.
 */
function buildFailureDetail(error: unknown, root: string): string {
  if (!hasEsbuildErrors(error)) return error instanceof Error ? (error.message.split('\n')[0] ?? '') : 'esbuild';
  const { text, location } = error.errors[0];
  const message = (text.split('\n')[0] ?? '').replaceAll(resolve(root), '.');
  if (location === null) return message;
  const rel = isAbsolute(location.file) ? relative(root, location.file) : location.file;
  const file = rel.startsWith('..') || isAbsolute(rel) ? basename(rel) : rel.replaceAll('\\', '/');
  return `${file}:${String(location.line)}: ${message}`;
}

/**
 * Empaqueta `core`, `engine` y los hilos en memoria y, solo si salió bien, reemplaza con ellos la salida de `outDir`.
 *
 * Contrato: la salida es reproducible (mismas fuentes y misma versión de esbuild dan los mismos bytes, sea cual sea
 * `outDir`) y plana; `better-sqlite3` queda externo y se carga recién al usarse. No escribe en stdout ni en stderr. Si
 * falla el empaquetado, no toca la salida. Si la carpeta no es salida nuestra, no la toca, aunque antes termina o deshace
 * una corrida anterior cortada, que solo mueve sus carpetas hermanas propias. Al reemplazar no queda ningún hilo viejo.
 *
 * Errores: `SIDECAR_DUPLICATE_ENTRY`, `SIDECAR_BAD_ENTRY_NAME`, `SIDECAR_BAD_ENGINES`, `SIDECAR_BUILD_FAILED` (con el primer mensaje de esbuild),
 * `SIDECAR_OUT_DIR_NOT_OWNED` o `SIDECAR_WRITE_FAILED` (ver `out-dir.ts`). Además lanza el error de `node:fs` si no puede
 * leer la carpeta de salida (ver `claimOutDir`).
 *
 * Efectos: escribe la salida nueva en una carpeta hermana y la cambia por `outDir` (ver `out-dir.ts`); solo borra
 * archivos propios. Complejidad: O(s) tiempo y memoria; s = tamaño del código que entra al paquete.
 *
 * @param options - Raíz del repositorio, carpeta de salida y plugins extra.
 * @returns Los archivos escritos y las fuentes que entraron, o el error.
 */
export async function bundleSidecars(options: BundleOptions): Promise<BundleResult<BundleReport>> {
  const entries = sidecarEntries(options.root);
  if (!entries.ok) return entries;
  const node = nodeTarget(options.root);
  if (!node.ok) return node;
  let built: BuiltBundle;
  try {
    built = await runEsbuild(options, entries.value, node.value);
  } catch (error) {
    return { ok: false, error: { code: 'SIDECAR_BUILD_FAILED', detail: buildFailureDetail(error, options.root) } };
  }
  // Un reemplazo cortado de una corrida anterior se termina o se deshace antes de mirar la salida.
  const recovered = recoverOutDir(options.outDir);
  if (!recovered.ok) return recovered;
  // Se comprueba recién ahora, pegado a la escritura, para achicar la ventana entre mirar la carpeta y escribir en ella.
  const previous = claimOutDir(options.outDir);
  if (!previous.ok) return previous;
  const files = [...built.files, { name: 'package.json', contents: OUTPUT_PACKAGE_JSON }];
  const written = replaceOutDir(options.outDir, files, previous.value);
  if (!written.ok) return written;
  return { ok: true, value: { outputs: written.value, inputs: new Set(Object.keys(built.metafile.inputs)) } };
}
