// Piezas de shared-ui con su prueba aislada (015 FR-041, SC-011, T032(c)): cada clase con @Component, @Directive o
// @Pipe de src/frontend/shared-ui/ tiene, en su misma carpeta, un *.spec.ts que corre `ng test` (angular.json,
// test.include), que la importa por nombre de su archivo (o del barrel de la carpeta) con un import de valor, que la
// renderiza (ver shared-ui-specs.ts; un pipe también puede instanciarse) y que tiene al menos un caso. Una página que la
// usa no es una prueba aislada; una pieza solo con `export default` se informa (falla cerrada). Parser, no regex (L-010).
import { readdirSync, readFileSync } from 'node:fs';
import { join, matchesGlob, posix } from 'node:path';

import ts from 'typescript';

import { toPosixPath, walkFiles } from '../tooling/files.ts';
import { exercisedBy, IMPORT_EXTENSION, importTarget } from './shared-ui-specs.ts';
import type { Report } from './types.ts';

const SHARED_UI_DIR = 'src/frontend/shared-ui';
/** Mismo patrón que `include` de la opción `test` de angular.json: lo que corre `ng test` (component-tests.ts). */
export const COMPONENT_SPECS = 'src/frontend/**/*.spec.ts';
const SPEC_SUFFIX = '.spec.ts';
// Archivos de prueba o de medición: no declaran piezas del producto.
const TEST_SUFFIX = /\.(?:test|spec|bench)\.[cm]?ts$/u;
const ANONYMOUS = 'default'; // Nombre que el mensaje da a una clase anónima de `export default class`.
const TS_SOURCE = /\.[cm]?ts$/u;
const RULE = 'shared-ui-component-without-test';
// Decoradores de Angular que declaran una pieza reutilizable, con el nombre que usa el mensaje.
const DECORATORS: ReadonlyMap<string, string> = new Map([
  ['Component', 'componente'],
  ['Directive', 'directiva'],
  ['Pipe', 'pipe'],
]);
const PIPE = 'Pipe';

/** Una clase decorada de shared-ui: nombre local, decorador, línea y nombres con que la exporta su archivo. */
interface Piece {
  readonly name: string;
  readonly decorator: string;
  readonly line: number;
  readonly exports: string[];
}

/** Lo que hay en una carpeta: piezas por archivo, pruebas y reexportaciones (barrel) hacia otros archivos. */
interface Folder {
  readonly pieces: Map<string, readonly Piece[]>;
  readonly specs: string[];
  /** `<barrel>#<nombre>` → `<archivo>#<nombre>` por cada `export { a as b } from './x'`. */
  readonly reexports: Map<string, string>;
  /** `<barrel>` → archivos de cada `export * from './x'`. */
  readonly stars: Map<string, string[]>;
}

/**
 * Decorador de Angular que declara la clase como pieza, por su nombre.
 *
 * @param node - Declaración de clase de nivel superior.
 * @returns `Component`, `Directive` o `Pipe`, o `undefined`. Un alias del decorador no se ve: lo rechaza ESLint.
 */
function decoratorOf(node: ts.ClassDeclaration): string | undefined {
  for (const { expression } of ts.getDecorators(node) ?? []) {
    if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression)) {
      const name = expression.expression.text;
      if (DECORATORS.has(name)) {
        return name;
      }
    }
  }
  return undefined;
}

/** Destino de las exportaciones de un archivo: sus alias locales, por nombre local, y su carpeta. */
interface Exports {
  readonly file: string;
  readonly local: Map<string, string[]>;
  readonly folder: Folder;
}

/**
 * Lista de un Map, creada vacía la primera vez.
 *
 * @param map - Map de listas.
 * @param key - Clave.
 * @returns La lista guardada en `key`, para sumarle elementos sin copiarla.
 */
function listOf(map: Map<string, string[]>, key: string): string[] {
  const list = map.get(key) ?? [];
  map.set(key, list);
  return list;
}

/**
 * Anota los nombres de `export { A as B }` (alias locales) o de `export { A as B } from './x'` (reexportaciones).
 *
 * @param clause - Lista de nombres exportados.
 * @param target - Archivo reexportado sin extensión, o `undefined` si la exportación es local.
 * @param out - Destino.
 */
function addNamedExports(clause: ts.NamedExports, target: string | undefined, out: Exports): void {
  for (const element of clause.elements.filter((e) => !e.isTypeOnly)) {
    const original = (element.propertyName ?? element.name).text;
    if (target === undefined) {
      listOf(out.local, original).push(element.name.text);
    } else {
      out.folder.reexports.set(`${out.file}#${element.name.text}`, `${target}#${original}`);
    }
  }
}

/**
 * Anota una exportación de valor de un archivo: local o reexportación hacia otro archivo del renderer.
 *
 * @param node - Declaración `export …` del archivo.
 * @param path - Ruta del archivo, relativa a la raíz y con «/», para resolver el especificador.
 * @param out - Destino. `export * as m from` y las reexportaciones de paquetes no aportan.
 */
function addExport(node: ts.ExportDeclaration, path: string, out: Exports): void {
  const from = node.moduleSpecifier;
  const target = from !== undefined && ts.isStringLiteral(from) ? importTarget(from.text, path) : undefined;
  if (node.isTypeOnly || (from !== undefined && target === undefined)) {
    return;
  }
  const clause = node.exportClause;
  if (clause === undefined && target !== undefined) {
    listOf(out.folder.stars, out.file).push(target);
  } else if (clause !== undefined && ts.isNamedExports(clause)) {
    addNamedExports(clause, target, out);
  }
}

/**
 * Pieza que declara una sentencia de nivel superior, si es una clase con `@Component`, `@Directive` o `@Pipe`.
 *
 * @param statement - Sentencia de nivel superior.
 * @param file - Archivo parseado, para la línea.
 * @returns La pieza con su línea (desde 1) y su nombre exportado directo. Ninguno si no lleva `export` o lleva `export default`
 * (el control no cuenta el `import X` por defecto). Los alias de `export { A as B }` los suma `piecesOf`; `undefined` si no es pieza.
 */
function pieceOf(statement: ts.Statement, file: ts.SourceFile): Piece | undefined {
  const decorator = ts.isClassDeclaration(statement) ? decoratorOf(statement) : undefined;
  if (decorator === undefined || !ts.isClassDeclaration(statement)) {
    return undefined;
  }
  const name = statement.name?.text ?? ANONYMOUS;
  const flags = ts.getCombinedModifierFlags(statement);
  const named = (flags & ts.ModifierFlags.Export) !== 0 && (flags & ts.ModifierFlags.Default) === 0;
  const line = file.getLineAndCharacterOfPosition(statement.getStart(file)).line + 1;
  return { name, decorator, line, exports: named ? [name] : [] };
}

/**
 * Piezas declaradas en el nivel superior de un archivo, con sus nombres exportados; anota sus reexportaciones.
 *
 * @param path - Ruta del archivo, relativa a la raíz y con «/».
 * @param text - Contenido del archivo.
 * @param folder - Carpeta del archivo; recibe sus reexportaciones.
 * @returns Cada pieza con su línea y sus nombres exportados, directos o por `export { A as B }`.
 *
 * Complejidad: O(s), s = sentencias de nivel superior; una pieza no se declara anidada.
 */
function piecesOf(path: string, text: string, folder: Folder): Piece[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: Exports = { file: path.replace(IMPORT_EXTENSION, ''), local: new Map(), folder };
  const found: Piece[] = [];
  for (const statement of file.statements) {
    const piece = pieceOf(statement, file);
    if (ts.isExportDeclaration(statement)) {
      addExport(statement, path, out);
    } else if (piece !== undefined) {
      found.push(piece);
    }
  }
  for (const piece of found) {
    piece.exports.push(...(out.local.get(piece.name) ?? []));
  }
  return found;
}

/**
 * Comprueba que la carpeta de shared-ui, si existe, se pueda leer como carpeta.
 *
 * Por qué: `walkFiles` trata cualquier error como «sin archivos». Una carpeta que no existe es normal (todavía no hay
 * UI), pero un archivo en su lugar o sin permisos daría el control por cumplido sin haber revisado nada.
 *
 * @param dir - Ruta absoluta de src/frontend/shared-ui.
 * @throws {Error} El error de `readdirSync`, salvo `ENOENT`.
 */
function assertReadable(dir: string): void {
  try {
    readdirSync(dir);
  } catch (error) {
    // Solo una carpeta ausente equivale a «sin componentes»; cualquier otra falla sube.
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      throw error;
    }
  }
}

/**
 * Agrupa por carpeta las piezas, las pruebas y las reexportaciones de shared-ui.
 *
 * @param root - Raíz absoluta del repositorio.
 * @returns Las carpetas con algún archivo, por ruta relativa. Lee y parsea cada fuente una vez.
 *
 * Complejidad: O(f + c), f = archivos de shared-ui y c = nodos de nivel superior de las fuentes.
 */
function foldersOf(root: string): ReadonlyMap<string, Folder> {
  const folders = new Map<string, Folder>();
  assertReadable(join(root, SHARED_UI_DIR));
  for (const absolutePath of walkFiles(join(root, SHARED_UI_DIR))) {
    const path = toPosixPath(root, absolutePath);
    const dir = posix.dirname(path);
    const folder: Folder = folders.get(dir) ?? { pieces: new Map(), specs: [], reexports: new Map(), stars: new Map() };
    if (path.endsWith(SPEC_SUFFIX) && matchesGlob(path, COMPONENT_SPECS)) {
      folder.specs.push(path);
    } else if (TS_SOURCE.test(path) && !TEST_SUFFIX.test(path)) {
      folder.pieces.set(path, piecesOf(path, readFileSync(absolutePath, 'utf8'), folder));
    }
    folders.set(dir, folder);
  }
  return folders;
}

/**
 * Suma las claves que ejercita una prueba y, para las que nombran un barrel de la carpeta, la clave a la que reexporta.
 *
 * @param keys - Claves `<archivo sin extensión>#<nombre>` importadas por la prueba.
 * @param folder - Carpeta, con sus reexportaciones; se sigue un solo salto, sin resolver cadenas de barrels.
 * @param into - Destino.
 *
 * Complejidad: O(k·s), k = claves de la prueba y s = `export *` de un mismo barrel.
 */
function addResolved(keys: Iterable<string>, folder: Folder, into: Set<string>): void {
  for (const key of keys) {
    into.add(key);
    const renamed = folder.reexports.get(key);
    if (renamed !== undefined) {
      into.add(renamed);
    }
    const hash = key.lastIndexOf('#');
    for (const target of folder.stars.get(key.slice(0, hash)) ?? []) {
      into.add(`${target}${key.slice(hash)}`);
    }
  }
}

/**
 * Mensaje de una pieza sin prueba aislada.
 *
 * @param piece - Pieza informada.
 * @returns El texto, con el nombre exportado que tiene que importar la prueba.
 */
function missingTest({ name, decorator, exports }: Piece): string {
  const how = decorator === PIPE ? 'lo renderice o lo instancie' : 'lo renderice';
  return (
    `${DECORATORS.get(decorator) ?? decorator} de shared-ui sin prueba aislada: falta un *${SPEC_SUFFIX} en su ` +
    `carpeta que importe ${exports[0] ?? name} de este archivo, ${how} (con createComponent, directo o en los ` +
    `imports de un anfitrión) y tenga al menos un caso (015 FR-041)`
  );
}

/**
 * Informa cada pieza de una carpeta que ninguna prueba de esa carpeta renderiza (ni instancia, si es un pipe).
 *
 * @param root - Raíz absoluta del repositorio, para leer las pruebas.
 * @param folder - Piezas, pruebas y reexportaciones de la carpeta.
 * @param report - Destino de las violaciones, una por pieza sin prueba.
 *
 * Complejidad: O(c + k), c = nodos de las pruebas y k = piezas; búsquedas en Set y Map.
 */
function checkFolder(root: string, folder: Folder, report: Report): void {
  const rendered = new Set<string>();
  const instantiated = new Set<string>();
  for (const spec of folder.specs) {
    const exercised = exercisedBy(spec, readFileSync(join(root, spec), 'utf8'));
    addResolved(exercised.rendered, folder, rendered);
    addResolved(exercised.instantiated, folder, instantiated);
  }
  for (const [file, pieces] of folder.pieces) {
    const target = file.replace(IMPORT_EXTENSION, '');
    for (const piece of pieces) {
      const keys = piece.exports.map((exported) => `${target}#${exported}`);
      const pipe = piece.decorator === PIPE && keys.some((key) => instantiated.has(key));
      if (!pipe && !keys.some((key) => rendered.has(key))) {
        report({ file, line: piece.line, rule: RULE, message: missingTest(piece) });
      }
    }
  }
}

/**
 * Revisa que cada componente, directiva y pipe de src/frontend/shared-ui/ tenga su prueba aislada en su carpeta.
 *
 * @param root - Raíz absoluta del repositorio.
 * @param report - Destino de las violaciones, una por pieza sin prueba.
 *
 * Efectos: lee solo src/frontend/shared-ui/; si la carpeta no existe, no informa nada.
 * Complejidad: O(f + c), f = archivos de shared-ui y c = nodos de sus fuentes y pruebas; cada archivo se lee una vez.
 */
export function checkSharedUiComponents(root: string, report: Report): void {
  for (const folder of foldersOf(root).values()) {
    checkFolder(root, folder, report);
  }
}
