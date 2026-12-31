// Galería de componentes (010 T016): es solo de desarrollo y pruebas, y muestra todo shared-ui.
// - No entra en el build de la app: la configuración por defecto de angular.json (la que corre `ng build` en
//   scripts/dev/build.sh) compila src/frontend/main.ts a dist/frontend, la galería tiene su propio main y su propia
//   salida, y dependency-cruiser (`gallery-dev-only`) rechaza que algo fuera de src/frontend/gallery la importe. Con las
//   tres cosas, el grafo de la app no llega a la galería.
// - Cada componente, directiva o pipe exportado de shared-ui lo importa algún archivo de la galería. Así, quien suma un
//   componente y no lo pone en la galería ve fallar esta prueba en `npm test`; que además se dibuje lo exige
//   tests/e2e/gallery.spec.ts (una sección por carpeta) y que no quede importado sin usar, la advertencia de ng build.
import { copyFileSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

import ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';

import { toPosixPath, walkFiles } from '../../../scripts/tooling/files.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const SHARED_UI = join(REPO_ROOT, 'src/frontend/shared-ui');
const GALLERY = join(REPO_ROOT, 'src/frontend/gallery');
const DEPCRUISE = join(REPO_ROOT, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const SOURCE = /(?<!\.spec)\.ts$/u;
const DECORATORS: ReadonlySet<string> = new Set(['Component', 'Directive', 'Pipe']);

interface BuildTarget {
  readonly options: { readonly browser: string; readonly index: string; readonly outputPath: string };
  readonly configurations: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly defaultConfiguration: string;
}

/**
 * Lee el target `build` de angular.json.
 *
 * @returns El target `build` del proyecto `dbmigrator`, con sus configuraciones.
 * @throws {SyntaxError} Si angular.json no es JSON válido.
 * @throws {TypeError} Si falta el proyecto `dbmigrator` o su target `build`.
 * Efectos: lee angular.json del disco; no escribe nada.
 */
function buildTarget(): BuildTarget {
  const config = JSON.parse(readFileSync(join(REPO_ROOT, 'angular.json'), 'utf8')) as {
    projects: { dbmigrator: { architect: { build: BuildTarget } } };
  };
  return config.projects.dbmigrator.architect.build;
}

/**
 * Si una clase está exportada y lleva `@Component(…)`, `@Directive(…)` o `@Pipe(…)`.
 *
 * @param node - Clase de nivel superior.
 * @returns `true` si es una pieza de shared-ui.
 */
function isExportedPiece(node: ts.ClassDeclaration): boolean {
  const exported = ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true;
  const decorated = (ts.getDecorators(node) ?? []).some(
    ({ expression }) =>
      ts.isCallExpression(expression) &&
      ts.isIdentifier(expression.expression) &&
      DECORATORS.has(expression.expression.text),
  );
  return exported && decorated;
}

/**
 * Nombres de las clases exportadas con `@Component`, `@Directive` o `@Pipe` de los archivos de una carpeta.
 *
 * @param dir - Carpeta absoluta.
 * @returns Pares archivo relativo → nombre de la clase.
 * Complejidad: O(b); b = bytes de los archivos de la carpeta.
 */
function decoratedClasses(dir: string): [string, string][] {
  const found: [string, string][] = [];
  for (const file of walkFiles(dir)) {
    if (!SOURCE.test(file)) {
      continue;
    }
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    for (const statement of source.statements) {
      if (ts.isClassDeclaration(statement) && statement.name !== undefined && isExportedPiece(statement)) {
        found.push([toPosixPath(REPO_ROOT, file), statement.name.text]);
      }
    }
  }
  return found;
}

/**
 * Imports con nombre de una sentencia (`import { A, B as C } from '…'`).
 *
 * @param statement - Sentencia de nivel superior; cualquier otra cosa devuelve vacío.
 * @returns Pares especificador → nombre exportado (en `B as C`, el nombre es `B`); vacío si no es un import con nombres.
 */
function namedImports(statement: ts.Statement): [string, string][] {
  if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
    return [];
  }
  const specifier = statement.moduleSpecifier.text;
  const bindings = statement.importClause?.namedBindings;
  if (bindings === undefined || !ts.isNamedImports(bindings)) {
    return [];
  }
  return bindings.elements.map((element) => [specifier, (element.propertyName ?? element.name).text]);
}

/**
 * Lo que importan los archivos de la galería desde shared-ui, como `<archivo de shared-ui sin extensión>#<nombre>`.
 *
 * @returns Las claves importadas.
 * Complejidad: O(b); b = bytes de los archivos de la galería.
 */
function galleryImports(): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const file of walkFiles(GALLERY)) {
    if (!SOURCE.test(file)) {
      continue;
    }
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const from = posix.dirname(toPosixPath(REPO_ROOT, file));
    for (const statement of source.statements) {
      for (const [specifier, name] of namedImports(statement)) {
        keys.add(`${posix.join(from, specifier)}#${name}`);
      }
    }
  }
  return keys;
}

afterAll(removeTrees);

describe('galería de componentes (010 T016)', () => {
  it('el build de la app compila src/frontend/main.ts a dist/frontend, sin la galería', () => {
    const build = buildTarget();

    expect(build.defaultConfiguration).toBe('production');
    expect(build.options).toMatchObject({
      browser: 'src/frontend/main.ts',
      index: 'src/frontend/index.html',
      outputPath: 'dist/frontend',
    });
    // Ninguna configuración salvo la de la galería cambia la entrada, el index o la salida.
    for (const [name, overrides] of Object.entries(build.configurations)) {
      const moved = ['browser', 'index', 'outputPath'].filter((key) => key in overrides);
      expect(moved, `la configuración ${name}`).toEqual(name === 'gallery' ? ['browser', 'index', 'outputPath'] : []);
    }
    expect(build.configurations['gallery']).toMatchObject({
      browser: 'src/frontend/gallery/main.ts',
      index: 'src/frontend/gallery/index.html',
      outputPath: 'dist/gallery',
    });
  });

  it('dependency-cruiser rechaza importar la galería desde la app y deja que la galería importe shared-ui', () => {
    const root = makeTree({
      'src/frontend/gallery/gallery.ts': "import { b } from '../shared-ui/atoms/button/button';\nexport const g = b;\n",
      'src/frontend/shared-ui/atoms/button/button.ts': 'export const b = 1;\n',
      'src/frontend/main.ts': "import { g } from './gallery/gallery';\nexport const m = g;\n",
      'src/frontend/app/app.ts': "import { g } from '../gallery/gallery';\nexport const a = g;\n",
    });
    copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
    const run = runNode(DEPCRUISE, ['src', '--config', join(REPO_ROOT, '.dependency-cruiser.cjs'), '--output-type', 'json'], root);
    expect(run.stderr).toBe('');
    const output = JSON.parse(run.stdout) as { summary: { violations: { from: string; rule: { name: string } }[] } };
    const violations = output.summary.violations.map((v) => `${v.from} ${v.rule.name}`).sort();

    expect(violations).toEqual(['src/frontend/app/app.ts gallery-dev-only', 'src/frontend/main.ts gallery-dev-only']);
  });

  it('la galería importa cada componente, directiva y pipe de shared-ui', () => {
    const classes = decoratedClasses(SHARED_UI);
    const imported = galleryImports();
    const missing = classes
      .filter(([file, name]) => !imported.has(`${file.replace(/\.ts$/u, '')}#${name}`))
      .map(([file, name]) => `${file}#${name}`);

    // Control positivo: el recorrido encontró los componentes de cada nivel.
    expect(classes.map(([, name]) => name)).toEqual(expect.arrayContaining(['Button', 'FocusFallback', 'AppShell']));
    expect(missing, 'componentes de shared-ui que la galería no muestra').toEqual([]);
  });
});
