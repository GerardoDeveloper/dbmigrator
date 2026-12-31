// Componentes de shared-ui con su prueba aislada (015 FR-041, SC-011, T032(c)): cada clase con @Component de
// src/frontend/shared-ui/ tiene, en su misma carpeta, un *.spec.ts que corre `ng test` (angular.json, test.include),
// que importa esa clase de su archivo con un import de valor y que tiene al menos un caso. Que exista un .spec.ts no
// alcanza: una prueba que no importa el componente no lo prueba, y una página que lo usa no es una prueba aislada.
// Se lee con el parser de TypeScript (L-010), no con expresiones regulares.
import { readdirSync, readFileSync } from 'node:fs';
import { join, matchesGlob, posix } from 'node:path';

import ts from 'typescript';

import { toPosixPath, walkFiles } from '../tooling/files.ts';
import { codeContextOf } from './test-apis.ts';
import { isTestCase, valueImportOf } from './test-cases.ts';
import type { Report } from './types.ts';

const SHARED_UI_DIR = 'src/frontend/shared-ui';
/** Mismo patrón que `include` de la opción `test` de angular.json: lo que corre `ng test` (component-tests.ts). */
export const COMPONENT_SPECS = 'src/frontend/**/*.spec.ts';
const SPEC_SUFFIX = '.spec.ts';
// Archivos de prueba o de medición: no declaran componentes del producto.
const TEST_SUFFIX = /\.(?:test|spec|bench)\.[cm]?ts$/u;
const TS_SOURCE = /\.[cm]?ts$/u;
// Extensión opcional de un especificador («./button», «./button.ts» o «./button.js» apuntan al mismo archivo).
const IMPORT_EXTENSION = /\.[cm]?[jt]s$/u;
// Alias del renderer en tsconfig.base.json («@renderer/*» → src/frontend/*).
const RENDERER_ALIAS = '@renderer/';
const FRONTEND_DIR = 'src/frontend/';
// Nombre de lo que importa un import por defecto, y comodín de un import de todo el módulo («* as m», import()).
const DEFAULT_EXPORT = 'default';
const WHOLE_MODULE = '*';
const RULE = 'shared-ui-component-without-test';

/** Una clase con `@Component` de shared-ui: su nombre exportado y la línea donde se declara. */
interface ComponentClass {
  readonly name: string;
  readonly line: number;
}

/** Lo que hay en una carpeta de shared-ui: los componentes de cada archivo y las pruebas de componentes. */
interface Folder {
  readonly components: Map<string, readonly ComponentClass[]>;
  readonly specs: string[];
}

/**
 * Indica si una clase lleva el decorador `@Component(…)` de Angular, por su nombre.
 *
 * @param node - Declaración de clase de nivel superior.
 * @returns `true` si algún decorador es una llamada a `Component`. Un alias de `Component` no se ve: lo rechaza ESLint.
 */
function isComponent(node: ts.ClassDeclaration): boolean {
  return (ts.getDecorators(node) ?? []).some(
    ({ expression }) =>
      ts.isCallExpression(expression) &&
      ts.isIdentifier(expression.expression) &&
      expression.expression.text === 'Component',
  );
}

/**
 * Clases con `@Component` declaradas en el nivel superior de un archivo.
 *
 * @param path - Ruta del archivo, relativa a la raíz y con «/».
 * @param text - Contenido del archivo.
 * @returns Cada componente con su nombre (`default` si es `export default class` sin nombre) y su línea, desde 1.
 *
 * Complejidad: O(s), s = sentencias de nivel superior; un componente no se declara anidado.
 */
function componentsOf(path: string, text: string): ComponentClass[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: ComponentClass[] = [];
  for (const statement of file.statements) {
    if (ts.isClassDeclaration(statement) && isComponent(statement)) {
      const line = file.getLineAndCharacterOfPosition(statement.getStart(file)).line + 1;
      found.push({ name: statement.name?.text ?? DEFAULT_EXPORT, line });
    }
  }
  return found;
}

/**
 * Archivo al que apunta un especificador, sin extensión, si es del renderer.
 *
 * @param specifier - Texto del especificador del import.
 * @param fromPath - Ruta de la prueba, relativa a la raíz y con «/».
 * @returns La ruta relativa a la raíz sin extensión, para una ruta relativa o el alias `@renderer/`; `undefined` para un
 * paquete u otro alias.
 */
function importTarget(specifier: string, fromPath: string): string | undefined {
  if (specifier.startsWith('.')) {
    return posix.join(posix.dirname(fromPath), specifier).replace(IMPORT_EXTENSION, '');
  }
  return specifier.startsWith(RENDERER_ALIAS)
    ? `${FRONTEND_DIR}${specifier.slice(RENDERER_ALIAS.length)}`.replace(IMPORT_EXTENSION, '')
    : undefined;
}

/**
 * Nombres que traen los enlaces de un import: `*` para `* as m` y cada especificador sin `type`.
 *
 * @param bindings - Enlaces del import (`{ a, b as c }` o `* as m`), si los tiene.
 * @returns Los nombres exportados que se cargan, con su nombre original (`b` en `b as c`).
 */
function boundNames(bindings: ts.NamedImportBindings | undefined): string[] {
  if (bindings === undefined) {
    return [];
  }
  if (ts.isNamespaceImport(bindings)) {
    return [WHOLE_MODULE];
  }
  return bindings.elements.filter((element) => !element.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
}

/**
 * Claves `<archivo sin extensión>#<nombre>` de lo que carga un nodo, si es un import de valor de un archivo del renderer.
 *
 * @param node - Nodo del árbol de la prueba, de cualquier tipo.
 * @param path - Ruta de la prueba, relativa a la raíz y con «/», para resolver los imports relativos.
 * @returns Una clave por nombre cargado: `default` por un import por defecto, `*` por `* as m` o por un `import()`
 * dinámico, y el nombre de cada especificador sin `type`. Vacío para un `import './x'` sin nombres, una reexportación
 * (no usa el componente), un paquete u otro alias.
 */
function importKeys(node: ts.Node, path: string): string[] {
  const specifier = ts.isExportDeclaration(node) ? undefined : valueImportOf(node);
  const target = specifier === undefined ? undefined : importTarget(specifier, path);
  if (target === undefined) {
    return [];
  }
  if (!ts.isImportDeclaration(node)) {
    return [`${target}#${WHOLE_MODULE}`];
  }
  const clause = node.importClause;
  const names = clause?.name === undefined ? [] : [DEFAULT_EXPORT];
  names.push(...boundNames(clause?.namedBindings));
  return names.map((name) => `${target}#${name}`);
}

/**
 * Clases que una prueba importa, como claves `<archivo sin extensión>#<nombre>`, si la prueba tiene al menos un caso.
 *
 * @param path - Ruta de la prueba, relativa a la raíz y con «/».
 * @param text - Contenido de la prueba.
 * @returns Las claves de lo importado; vacío si la prueba no declara ningún caso. Una reexportación no cuenta: no usa
 * el componente.
 *
 * Complejidad: O(c), c = nodos del árbol; un solo recorrido con pila explícita, sin recursión.
 */
function testedBy(path: string, text: string): ReadonlySet<string> {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const apis = codeContextOf(file).testApis;
  const imported = new Set<string>();
  let hasCase = false;
  const pending: ts.Node[] = [file];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    hasCase ||= isTestCase(node, apis);
    for (const key of importKeys(node, path)) {
      imported.add(key);
    }
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  return hasCase ? imported : new Set();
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
 * Agrupa por carpeta los componentes y las pruebas de componentes de shared-ui.
 *
 * @param root - Raíz absoluta del repositorio.
 * @returns Las carpetas con algún componente o prueba, por ruta relativa. Lee y parsea cada fuente una vez.
 *
 * Complejidad: O(f + c), f = archivos de shared-ui y c = nodos de nivel superior de las fuentes.
 */
function foldersOf(root: string): ReadonlyMap<string, Folder> {
  const folders = new Map<string, Folder>();
  assertReadable(join(root, SHARED_UI_DIR));
  for (const absolutePath of walkFiles(join(root, SHARED_UI_DIR))) {
    const path = toPosixPath(root, absolutePath);
    const dir = posix.dirname(path);
    const folder: Folder = folders.get(dir) ?? { components: new Map(), specs: [] };
    if (path.endsWith(SPEC_SUFFIX) && matchesGlob(path, COMPONENT_SPECS)) {
      folder.specs.push(path);
    } else if (TS_SOURCE.test(path) && !TEST_SUFFIX.test(path)) {
      folder.components.set(path, componentsOf(path, readFileSync(absolutePath, 'utf8')));
    }
    folders.set(dir, folder);
  }
  return folders;
}

/**
 * Informa cada componente de una carpeta que ninguna prueba de esa carpeta importa.
 *
 * @param root - Raíz absoluta del repositorio, para leer las pruebas.
 * @param folder - Componentes y pruebas de la carpeta.
 * @param report - Destino de las violaciones, una por componente sin prueba.
 *
 * Complejidad: O(c + k), c = nodos de las pruebas y k = componentes; una búsqueda en un Set por componente.
 */
function checkFolder(root: string, folder: Folder, report: Report): void {
  const tested = new Set<string>();
  for (const spec of folder.specs) {
    for (const key of testedBy(spec, readFileSync(join(root, spec), 'utf8'))) {
      tested.add(key);
    }
  }
  for (const [file, components] of folder.components) {
    const target = file.replace(IMPORT_EXTENSION, '');
    for (const { name, line } of components) {
      if (!tested.has(`${target}#${name}`) && !tested.has(`${target}#${WHOLE_MODULE}`)) {
        const message =
          `componente de shared-ui sin prueba aislada: falta un *${SPEC_SUFFIX} en su carpeta que importe ` +
          `${name} de este archivo y tenga al menos un caso (015 FR-041)`;
        report({ file, line, rule: RULE, message });
      }
    }
  }
}

/**
 * Revisa que cada componente de src/frontend/shared-ui/ tenga su prueba aislada en su carpeta.
 *
 * @param root - Raíz absoluta del repositorio.
 * @param report - Destino de las violaciones, una por componente sin prueba.
 *
 * Efectos: lee solo src/frontend/shared-ui/; si la carpeta no existe, no informa nada.
 * Complejidad: O(f + c), f = archivos de shared-ui y c = nodos de sus fuentes y pruebas; cada archivo se lee una vez.
 */
export function checkSharedUiComponents(root: string, report: Report): void {
  for (const folder of foldersOf(root).values()) {
    checkFolder(root, folder, report);
  }
}
