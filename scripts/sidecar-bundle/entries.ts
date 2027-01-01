// Entradas del empaquetado de los sidecars (001 T021, NC-001.3): `core`, `engine` y cada hilo `*.worker.ts` de
// `src/backend/`. Todo sale plano en una sola carpeta porque el código busca cada hilo como archivo hermano del módulo que
// lo lanza (`new URL('./<nombre>.worker.js', import.meta.url)`, ver `ParentWatchdog.ts`): dentro del paquete ese módulo es
// `core.js` o `engine.js`, así que el hilo tiene que quedar al lado de los dos.
import { basename, join } from 'node:path';

import { toPosixPath, walkFiles } from '../tooling/files.ts';
import { isOwnedOutputName } from './names.ts';

/** Una entrada de esbuild: el archivo fuente (relativo a la raíz, con «/») y el nombre de salida sin extensión. */
export interface BundleEntry {
  readonly in: string;
  readonly out: string;
}

/** Error esperado del armado de entradas o del empaquetado: un código fijo y la ruta o el nombre que lo causó. */
export interface BundleError {
  readonly code:
    | 'SIDECAR_DUPLICATE_ENTRY'
    | 'SIDECAR_BAD_ENTRY_NAME'
    | 'SIDECAR_BAD_ENGINES'
    | 'SIDECAR_BUILD_FAILED'
    | 'SIDECAR_OUT_DIR_NOT_OWNED'
    | 'SIDECAR_WRITE_FAILED';
  readonly detail: string;
}

/** Resultado con error esperado, como `Result` de `shared` (los scripts no importan capas de la app). */
export type BundleResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: BundleError };

/** Puntos de entrada de los procesos: los nombres son los que pasa el shell (`core.js`) y `core` (`engine.js`). */
const PROCESS_ENTRIES: readonly BundleEntry[] = [
  { in: 'src/backend/main/index.ts', out: 'core' },
  { in: 'src/backend/engine-host/main.ts', out: 'engine' },
];

// Sufijo que marca un archivo como hilo (`worker_thread`): cada uno es una entrada propia con su mismo nombre.
const WORKER_SUFFIX = '.worker.ts';
const SOURCE_DIR = 'src/backend';

/**
 * Busca los hilos de `src/backend/`: todo archivo que termina en `.worker.ts`.
 *
 * Porqué: un hilo nuevo entra al paquete sin tocar este script; la prueba del paquete exige además que todo
 * `new Worker` apunte a `./<nombre>.worker…` (`tests/unit/tooling/sidecar-bundle.test.ts`), así un hilo con otro nombre
 * no queda afuera en silencio.
 *
 * Efectos: lee el sistema de archivos. Complejidad: O(f) tiempo y O(w + p) memoria; f = archivos de `src/backend`,
 * w = hilos encontrados, p = profundidad del árbol.
 *
 * @param root - Raíz del repositorio.
 * @returns Las entradas de los hilos, en orden alfabético de ruta.
 */
export function findWorkerEntries(root: string): BundleEntry[] {
  const workers: BundleEntry[] = [];
  for (const file of walkFiles(join(root, SOURCE_DIR))) {
    if (file.endsWith(WORKER_SUFFIX)) workers.push({ in: toPosixPath(root, file), out: basename(file, '.ts') });
  }
  return workers;
}

/**
 * Arma la lista completa de entradas: los procesos y después los hilos.
 *
 * Porqué: la salida es plana, así que dos entradas con el mismo nombre se pisarían. Se rechaza en vez de elegir una. Un
 * hilo cuyo `<nombre>.js` la carpeta de salida no reconoce como propio (mayúsculas, puntos, no ASCII…) también se
 * rechaza acá: empaquetado, la próxima corrida rechazaría su propia salida. La regla es `isOwnedOutputName`.
 *
 * Errores: `SIDECAR_BAD_ENTRY_NAME` con la ruta fuente del hilo; `SIDECAR_DUPLICATE_ENTRY` con el nombre repetido.
 *
 * Efectos: lee el sistema de archivos (ver `findWorkerEntries`). Complejidad: O(f) tiempo y O(w) memoria; f = archivos
 * de `src/backend`, w = hilos; la detección de repetidos usa un `Set`.
 *
 * @param root - Raíz del repositorio.
 * @returns Las entradas, o el error con el nombre repetido.
 */
export function sidecarEntries(root: string): BundleResult<readonly BundleEntry[]> {
  const entries = [...PROCESS_ENTRIES, ...findWorkerEntries(root)];
  const names = new Set<string>();
  for (const entry of entries) {
    if (!isOwnedOutputName(`${entry.out}.js`)) {
      return { ok: false, error: { code: 'SIDECAR_BAD_ENTRY_NAME', detail: entry.in } };
    }
    if (names.has(entry.out)) return { ok: false, error: { code: 'SIDECAR_DUPLICATE_ENTRY', detail: entry.out } };
    names.add(entry.out);
  }
  return { ok: true, value: entries };
}
