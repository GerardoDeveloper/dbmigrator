// Módulos genéricos de TypeScript (015 FR-042, T033(f)): cada subcarpeta directa de src/backend/lib/ es un módulo y
// tiene su README.md con texto y al menos un archivo de prueba propio con un caso. Convención de las pruebas: viven en
// tests/<proyecto>/lib/<módulo>/ (como el resto de las pruebas, que replican src/backend/<capa>/) y cuentan solo si
// algún proyecto de Vitest en modo «run» las corre (vitest-projects.ts): un .test.ts junto al módulo, en src/, Vitest
// no lo corre y no cuenta. Un archivo suelto en src/backend/lib/ no tiene módulo y es una violación. Las carpetas lib
// de Go, Java y Rust traen este control con su primer manifiesto (hallazgo 10). Una prueba cuenta además solo si importa
// algo de su módulo (hallazgo 9): un caso que nunca toca el módulo no lo prueba.
import { readdirSync, readFileSync, statSync, type Dirent } from 'node:fs';
import { join, matchesGlob, posix } from 'node:path';

import ts from 'typescript';

import { toPosixPath, walkFiles } from '../tooling/files.ts';
import { VITEST_PROJECTS } from '../vitest-projects.ts';
import { codeContextOf } from './test-apis.ts';
import { isTestCase, valueImportOf } from './test-cases.ts';
import type { Report, Violation } from './types.ts';

const LIB_DIR = 'src/backend/lib';
const TESTS_DIR = 'tests';
const README = 'README.md';
// Solo los proyectos que corren pruebas: un benchmark no es una prueba del módulo.
const RUN_PROJECTS = VITEST_PROJECTS.filter((project) => project.mode === 'run');
// Ruta de una prueba de un módulo de lib: tests/<proyecto>/lib/<módulo>/…; el grupo 1 es el módulo.
const MODULE_TEST = /^tests\/[^/]+\/lib\/([^/]+)\//u;
// Alias de los módulos de lib en tsconfig.base.json («@lib/*» → src/backend/lib/*).
const LIB_ALIAS = '@lib';

/** Identificador de cada regla de este control. */
type LibRule = 'lib-file-outside-module' | 'lib-module-without-tests' | 'lib-module-without-readme';

const MESSAGES: Readonly<Record<LibRule, string>> = {
  'lib-file-outside-module':
    'archivo suelto en src/backend/lib/: todo va dentro de un módulo, src/backend/lib/<módulo>/ (FR-042)',
  'lib-module-without-tests':
    'módulo de lib sin pruebas propias: falta un tests/<proyecto>/lib/<módulo>/*.test.ts que corra Vitest, ' +
    'importe el módulo y tenga al menos un caso (FR-042)',
  'lib-module-without-readme': 'módulo de lib sin README.md o con un README.md vacío (FR-042, FR-039)',
};

/**
 * Arma una violación de este control, con la línea 1 como los demás hallazgos de ruta.
 *
 * @param file - Ruta relativa a la raíz del archivo o de la carpeta que incumple.
 * @param rule - Regla incumplida. Su mensaje sale de `MESSAGES`.
 * @returns La violación lista para el informe.
 */
function violation(file: string, rule: LibRule): Violation {
  return { file, line: 1, rule, message: MESSAGES[rule] };
}

/**
 * Indica si un error de `node:fs` es el de una ruta que no existe.
 *
 * Por qué: una carpeta opcional (`src/backend/lib/`, `tests/`) que todavía no existe es un caso normal. Cualquier otra
 * falla (permisos, un archivo en su lugar) tiene que llegar al llamador.
 *
 * @param error - Valor atrapado. Puede ser de cualquier tipo.
 * @returns `true` solo si es un `Error` con `code` igual a `ENOENT`.
 */
function isMissingPath(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/**
 * Entradas visibles de un directorio, ordenadas por nombre.
 *
 * Por qué: los archivos ocultos (`.gitkeep`, `.DS_Store`) no son módulos ni archivos sueltos. Ordenar por nombre
 * hace que el informe no dependa del orden en que el sistema de archivos devuelve las entradas.
 *
 * @param dir - Ruta del directorio a leer.
 * @returns Las entradas que no empiezan con punto. Vacío si el directorio no existe.
 * @throws {Error} El error de `readdirSync` si la ruta existe pero no se puede leer como directorio (un archivo,
 * permisos): ocultarlo daría el control por cumplido sin haber revisado nada.
 */
function visibleEntries(dir: string): Dirent[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    // Una carpeta que todavía no existe (src/backend/lib/ o tests/) no aporta entradas; cualquier otra falla sube.
    if (isMissingPath(error)) {
      return [];
    }
    throw error;
  }
  return entries.filter((entry) => !entry.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Indica si algún proyecto de Vitest en modo «run» corre el archivo.
 *
 * @param relativePath - Ruta del archivo con «/», relativa a la raíz.
 * @returns `true` si un proyecto de modo «run» lo incluye y no lo excluye.
 *
 * Complejidad: O(g), g = patrones de los proyectos (fijos).
 */
function runByVitest(relativePath: string): boolean {
  return RUN_PROJECTS.some(
    (project) =>
      project.include.some((glob) => matchesGlob(relativePath, glob)) &&
      !project.exclude.some((glob) => matchesGlob(relativePath, glob)),
  );
}

/**
 * Indica si un especificador apunta al módulo: el alias `@lib/<módulo>` o `@lib/<módulo>/…`, o una ruta relativa
 * que, resuelta desde la carpeta del archivo, cae en `src/backend/lib/<módulo>` o debajo.
 *
 * @param specifier - Texto del especificador del import.
 * @param fromPath - Ruta del archivo de prueba, relativa a la raíz y con «/».
 * @param moduleName - Nombre del módulo de lib.
 * @returns `true` si el import es del módulo. Un paquete u otro alias no lo es.
 */
function importsModule(specifier: string, fromPath: string, moduleName: string): boolean {
  const target = specifier.startsWith('.') ? posix.join(posix.dirname(fromPath), specifier) : specifier;
  const base = specifier.startsWith('.') ? `${LIB_DIR}/${moduleName}` : `${LIB_ALIAS}/${moduleName}`;
  return target === base || target.startsWith(`${base}/`);
}

/**
 * Indica si un archivo de prueba importa algo de su módulo y declara al menos un caso, en cualquier anidamiento.
 *
 * @param relativePath - Ruta del archivo, con la que se lo parsea y desde la que se resuelven los imports relativos.
 * @param text - Contenido completo del archivo.
 * @param moduleName - Módulo de lib al que pertenece la prueba.
 * @returns `true` si hay un import de valor del módulo (ver `valueImportOf`) y un caso de prueba.
 *
 * Complejidad: O(c), c = nodos del árbol; un solo recorrido que corta cuando encontró las dos cosas. Pila
 * explícita, sin recursión.
 */
function testsModule(relativePath: string, text: string, moduleName: string): boolean {
  const file = ts.createSourceFile(relativePath, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const apis = codeContextOf(file).testApis;
  let hasCase = false;
  let hasImport = false;
  const pending: ts.Node[] = [file];
  for (let node = pending.pop(); node !== undefined && !(hasCase && hasImport); node = pending.pop()) {
    hasCase ||= isTestCase(node, apis);
    const specifier = valueImportOf(node);
    hasImport ||= specifier !== undefined && importsModule(specifier, relativePath, moduleName);
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  return hasCase && hasImport;
}

/**
 * Módulo de lib que prueba un archivo, o `undefined` si no es una prueba propia que importa su módulo y tiene un caso.
 *
 * @param path - Ruta relativa a la raíz, con «/».
 * @param absolutePath - Ruta absoluta, para leerlo.
 * @param tested - Módulos ya probados: si el del archivo está, no se vuelve a parsear.
 * @returns El nombre del módulo, o `undefined` si el archivo no es una prueba de módulo que Vitest corra, no tiene
 * casos, no importa el módulo o el módulo ya figura en `tested`.
 */
function moduleTestedBy(path: string, absolutePath: string, tested: ReadonlySet<string>): string | undefined {
  const moduleName = MODULE_TEST.exec(path)?.[1];
  if (moduleName === undefined || tested.has(moduleName) || !runByVitest(path)) {
    return undefined;
  }
  return testsModule(path, readFileSync(absolutePath, 'utf8'), moduleName) ? moduleName : undefined;
}

/**
 * Módulos de lib que tienen al menos una prueba propia que Vitest corre, que importa el módulo y tiene un caso.
 *
 * @param root - Raíz absoluta del repositorio.
 * @returns Conjunto con el nombre de cada módulo que tiene una prueba propia.
 *
 * Efectos: lee solo `tests/<proyecto>/lib/`. Complejidad: O(f + c), f = archivos bajo esas carpetas y c = nodos de
 * las pruebas parseadas; un módulo ya probado no vuelve a parsear sus demás archivos.
 */
function testedModules(root: string): ReadonlySet<string> {
  const tested = new Set<string>();
  for (const project of visibleEntries(join(root, TESTS_DIR))) {
    for (const absolutePath of walkFiles(join(root, TESTS_DIR, project.name, 'lib'))) {
      const moduleName = moduleTestedBy(toPosixPath(root, absolutePath), absolutePath, tested);
      if (moduleName !== undefined) {
        tested.add(moduleName);
      }
    }
  }
  return tested;
}

/**
 * Indica si el módulo tiene un README.md que es un archivo con algo más que espacios.
 *
 * @param moduleDir - Carpeta del módulo, bajo `src/backend/lib/`.
 * @returns `true` si `README.md` existe, es un archivo y tiene texto fuera de los espacios.
 */
function hasReadme(moduleDir: string): boolean {
  const readme = join(moduleDir, README);
  try {
    return statSync(readme).isFile() && readFileSync(readme, 'utf8').trim() !== '';
  } catch {
    // Sin README.md: el módulo no cumple.
    return false;
  }
}

/**
 * Revisa los módulos de src/backend/lib/: archivos sueltos, módulos sin pruebas propias y módulos sin README.md.
 *
 * @param root - Raíz absoluta del repositorio.
 * @param report - Destino de las violaciones, una por regla y por módulo o archivo suelto.
 *
 * Complejidad: O(m + f + c), m = entradas de src/backend/lib/, f y c como en testedModules; una búsqueda en un Set
 * por módulo, sin búsquedas anidadas.
 */
export function checkLibModules(root: string, report: Report): void {
  const entries = visibleEntries(join(root, LIB_DIR));
  if (entries.length === 0) {
    return;
  }
  const tested = testedModules(root);
  for (const entry of entries) {
    const path = `${LIB_DIR}/${entry.name}`;
    if (!entry.isDirectory()) {
      report(violation(path, 'lib-file-outside-module'));
      continue;
    }
    if (!tested.has(entry.name)) {
      report(violation(path, 'lib-module-without-tests'));
    }
    if (!hasReadme(join(root, path))) {
      report(violation(path, 'lib-module-without-readme'));
    }
  }
}
