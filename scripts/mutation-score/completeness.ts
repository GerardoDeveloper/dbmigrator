// Si un reporte de Stryker vale como corrida de una capa (001 T034, 015 T010): tiene que traer todos los archivos
// mutables de la capa que tienen código de ejecución (o, si no generaron mutantes, haberlos tenido en sus globs
// `mutate`) y tiene que ser del código actual, es decir, ningún archivo de la capa cambió después de escribirse. Una
// corrida de un solo archivo o un reporte viejo no dicen nada de la capa entera: no la aprueban ni suben su base.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { toPosixPath, walkFiles } from '../tooling/files.ts';
import { isMutatedSource } from './layers.ts';
import { hasRuntimeCode } from './runtime.ts';
import { inScope, type ReportScope } from './scope.ts';

/** Lo que el reporte dice de sí mismo y del árbol en que corre el control. */
export interface ReportEvidence {
  /** Raíz desde la que corre el control (el directorio de trabajo). */
  readonly root: string;
  /** Archivos del reporte, relativos a la raíz y con «/». */
  readonly reported: ReadonlySet<string>;
  /** Globs `mutate` de la corrida, para los archivos que no generaron mutantes (ver scope.ts). */
  readonly scope: ReportScope;
  /** Momento en que se escribió el reporte, en milisegundos (mtime del archivo). */
  readonly writtenAtMs: number;
}

/** Archivos de una capa que impiden tomar el reporte como corrida de la capa. */
export interface LayerGaps {
  /** Archivos con código de ejecución que la corrida no tuvo en su entrada. */
  readonly missing: number;
  /** Archivos que cambiaron después de escribirse el reporte. */
  readonly stale: number;
}

/**
 * Clasifica un archivo de la capa frente al reporte.
 *
 * @param evidence - Reporte y raíz de la corrida.
 * @param file - Ruta absoluta del archivo, como la da `walkFiles`.
 * @returns `'missing'` si el archivo tiene código de ejecución, no figura en el reporte y no cae en los globs `mutate` de
 * la corrida. `'stale'` si la corrida lo tuvo (en el reporte o en sus globs) y el archivo cambió después de escribirse el
 * reporte. `'ok'` en cualquier otro caso: no es fuente mutable, es de solo tipos, o está cubierto y no cambió.
 *
 * Efectos: si el archivo no figura en el reporte, lo lee para ver si tiene código; consulta su fecha cuando hace falta
 * decidir entre `'stale'` y `'ok'`.
 * Complejidad: O(c + g); n = c + g, con c caracteres del archivo y g globs de `mutate`.
 */
function classify(evidence: ReportEvidence, file: string): 'missing' | 'stale' | 'ok' {
  const path = toPosixPath(evidence.root, file);
  if (!isMutatedSource(path)) {
    return 'ok';
  }
  if (!evidence.reported.has(path)) {
    if (!hasRuntimeCode(path, readFileSync(file, 'utf8'))) {
      return 'ok';
    }
    if (!inScope(evidence.scope, path)) {
      return 'missing';
    }
  }
  return statSync(file).mtimeMs > evidence.writtenAtMs ? 'stale' : 'ok';
}

/**
 * Cuenta los archivos de una carpeta de capa que el reporte no cubre o que cambiaron después de él.
 *
 * @param evidence - Reporte y raíz de la corrida.
 * @param prefix - Carpeta de la capa, relativa a la raíz y con «/» final.
 * @returns Los faltantes y los cambiados. Los dos en cero = el reporte vale como corrida de la capa.
 *
 * Efectos: recorre la carpeta (si no existe, no hay archivos).
 * Complejidad: O(c + f·g); n = c + f·g, con c caracteres de los archivos sin reporte, f archivos y g globs.
 */
export function layerGaps(evidence: ReportEvidence, prefix: string): LayerGaps {
  let missing = 0;
  let stale = 0;
  for (const file of walkFiles(join(evidence.root, prefix))) {
    const kind = classify(evidence, file);
    missing += kind === 'missing' ? 1 : 0;
    stale += kind === 'stale' ? 1 : 0;
  }
  return { missing, stale };
}
