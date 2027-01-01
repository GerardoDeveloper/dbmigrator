// Configuración de la mutación (001 T034, 015 T010): Stryker corre con vitest.mutation.config.ts, que es la del
// repositorio sin tests/unit/tooling/. Esas pruebas revisan scripts/ y el repositorio entero (compilan el árbol, buscan
// docker/compose.yaml o tools.lock) y en el sandbox de Stryker ven una copia incompleta e instrumentada. Sacarlas no
// debilita la mutación solo si ninguna importa código que se muta: eso es lo que se comprueba acá, con el compilador.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

import ts from 'typescript';
import { configDefaults } from 'vitest/config';
import { describe, expect, it } from 'vitest';

import baseConfig from '../../../vitest.config.ts';
import mutationConfig from '../../../vitest.mutation.config.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const TOOLING_DIR = join(REPO_ROOT, 'tests/unit/tooling');
const EXCLUDED_TESTS = 'tests/unit/tooling/**';
// Marca de un import() cuya ruta se calcula al correr: el parser no puede saber qué carga.
const DYNAMIC = '<dinámico>';

/** Devuelve la ruta literal de un `import … from` o `export … from`, o `undefined` si no la tiene. */
function declarationSpecifier(node: ts.ImportDeclaration | ts.ExportDeclaration): string | undefined {
  const specifier = node.moduleSpecifier;
  return specifier !== undefined && ts.isStringLiteral(specifier) ? specifier.text : undefined;
}

/** Devuelve la ruta de un `import()`: la literal, o `DYNAMIC` si se calcula al correr. */
function dynamicSpecifier(node: ts.CallExpression): string {
  const [argument] = node.arguments;
  return argument !== undefined && ts.isStringLiteralLike(argument) ? argument.text : DYNAMIC;
}

/** Devuelve el módulo que carga un nodo de import, `DYNAMIC` si su ruta se calcula o `undefined` si no es un import. */
function specifierOf(node: ts.Node): string | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return declarationSpecifier(node);
  }
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return dynamicSpecifier(node);
  }
  return ts.isExternalModuleReference(node) && ts.isStringLiteral(node.expression) ? node.expression.text : undefined;
}

/**
 * Devuelve los módulos que un archivo importa de verdad: declaraciones `import`/`export … from`, `import()` e
 * `import x = require()`. Un texto con forma de import dentro de una cadena no cuenta.
 */
function importedModules(fileName: string, source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    const specifier = specifierOf(node);
    if (specifier !== undefined) {
      found.push(specifier);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true));
  return found;
}

// Opciones de tsconfig.tooling.json (con sus `paths` de @lib/, @main/…), para resolver los imports como el compilador.
const TOOLING_OPTIONS = ts.parseJsonConfigFileContent(
  ts.readConfigFile(join(REPO_ROOT, 'tsconfig.tooling.json'), (path) => ts.sys.readFile(path)).config,
  ts.sys,
  REPO_ROOT,
).options;
const ALIASES = Object.keys(TOOLING_OPTIONS.paths ?? {}).map((alias) => alias.replace('*', ''));
// Los únicos import() con ruta calculada de tests/unit/tooling/, y lo que cargan: ninguno es código que se muta.
const COMPUTED_IMPORTS: Readonly<Record<string, string>> = {
  'project-config.test.ts': 'stryker.config.mjs',
  'mutation-config.test.ts': 'stryker.config.mjs',
  'mutation-instrumented-syntax.test.ts': 'stryker.config.mjs',
  'style-tokens.ts': 'src/frontend/app/theme.ts, que Stryker no muta',
};

/** Indica si una ruta relativa a la raíz es código que Stryker muta (el backend, sin los modelos de tla-ts). */
const isMutated = (path: string): boolean =>
  path.startsWith('src/backend/') && !path.startsWith('src/backend/tla-tsTest/');

/**
 * Indica si un módulo importado desde `file` es código que Stryker muta. Resuelve con las reglas del compilador; si no
 * resuelve, un import relativo se mira por su ruta y un alias de `paths` cuenta como código de la app.
 */
function reachesSource(file: string, specifier: string): boolean {
  if (specifier === DYNAMIC) {
    return true;
  }
  const resolved = ts.resolveModuleName(specifier, file, TOOLING_OPTIONS, ts.sys).resolvedModule?.resolvedFileName;
  if (resolved !== undefined) {
    return isMutated(relative(REPO_ROOT, resolved));
  }
  if (specifier.startsWith('.')) {
    return isMutated(relative(REPO_ROOT, resolve(dirname(file), specifier)));
  }
  return ALIASES.some((alias) => specifier.startsWith(alias));
}

describe('vitest.mutation.config.ts', () => {
  it('is the config Stryker runs, over every mutable backend file', async () => {
    const stryker = (await import(join(REPO_ROOT, 'stryker.config.mjs'))) as {
      default: { vitest: { configFile: string }; mutate: string[] };
    };

    expect(stryker.default.vitest.configFile).toBe('vitest.mutation.config.ts');
    expect(stryker.default.mutate).toEqual([
      'src/**/*.{ts,mts,cts}',
      '!src/**/*.d.{ts,mts,cts}',
      '!src/**/*.spec.ts',
      '!src/frontend/**',
      '!src/backend/tla-tsTest/**',
    ]);
  });

  it('keeps the projects of the repository and leaves out only the tooling tests', () => {
    expect(mutationConfig.test?.projects).toEqual(baseConfig.test?.projects);
    expect(mutationConfig.test?.exclude).toEqual([...configDefaults.exclude, EXCLUDED_TESTS]);
  });

  it('leaves out no test that imports code that Stryker mutates', () => {
    const offenders = readdirSync(TOOLING_DIR, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.[mc]?ts$/.test(file))
      .flatMap((file) => {
        const path = join(TOOLING_DIR, file);
        return importedModules(path, readFileSync(path, 'utf8'))
          .filter((specifier) => !(specifier === DYNAMIC && basename(file) in COMPUTED_IMPORTS))
          .filter((specifier) => reachesSource(path, specifier))
          .map((specifier) => `${file}: ${specifier}`);
      });

    expect(offenders).toEqual([]);
  });

  // Control del control: detecta cada forma de import real hacia el código que se muta, también por alias, y no
  // confunde una cadena con un import ni cuenta el frontend o los modelos de tla-ts, que Stryker no muta.
  it.each([
    ["import { a } from '../../../src/backend/lib/a.ts';", true],
    ["import { a } from '@lib/uuid/index.ts';", true],
    ["import { a } from '@main/nothing-here.ts';", true],
    ["export { a } from '../../../src/backend/main/core.ts';", true],
    ["import type { A } from '../../../src/backend/domain/missing.ts';", true],
    ["const m = await import('../../../src/backend/lib/a.ts');", true],
    ['const m = await import(path);', true],
    ["import a = require('../../../src/backend/lib/a.ts');", true],
    ['const text = "import { a } from \'../../../src/backend/lib/a.ts\';";', false],
    ["import { theme } from '../../../src/frontend/app/theme.ts';", false],
    ["import { m } from '../../../src/backend/tla-tsTest/x.tla.ts';", false],
    ["import { makeTree } from './fixture-tree.ts';", false],
    ["import ts from 'typescript';", false],
  ])('classifies %s as importing mutated code: %s', (source, expected) => {
    const sample = join(TOOLING_DIR, 'sample.ts');
    const found = importedModules(sample, source);

    expect(found.some((specifier) => reachesSource(sample, specifier))).toBe(expected);
  });
});

describe('scripts/mutation-baseline.json', () => {
  it('exists, so the rule of never lowering the score cannot be turned off by deleting it', () => {
    const baseline: unknown = JSON.parse(readFileSync(join(REPO_ROOT, 'scripts/mutation-baseline.json'), 'utf8'));

    expect(typeof baseline === 'object' && baseline !== null && !Array.isArray(baseline)).toBe(true);
  });
});
