// dependency-cruiser y los módulos genéricos de lib (015 T033a (a), FR-042): lib no importa ninguna capa de la app, ni
// shared, ni el renderer, ni otra carpeta de src/ que no sea una capa (drivers/proto, tla-tsTest), y domain, shared y src/frontend no importan lib. Cada dirección se prueba con las cuatro formas
// de importar que pide la tarea: ruta relativa, alias @capa/*, import type e import dinámico. Árbol temporal, una sola
// corrida de depcruise con la configuración real.
import { copyFileSync } from 'node:fs';
import { join, posix } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

interface Violation {
  readonly from: string;
  readonly rule: { readonly name: string };
}

interface CruisedModule {
  readonly source: string;
  readonly dependencies: readonly { readonly couldNotResolve: boolean }[];
}

const DEPCRUISE = join(REPO_ROOT, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const TARGET = 'export const target = 1;\nexport interface Target { readonly x: number }\n';

// Carpeta de cada capa, con el alias de tsconfig.base.json que apunta a ella. Las carpetas de src/ que no son capas
// no tienen alias: se prueban sin esa forma.
interface Layer {
  readonly dir: string;
  readonly alias?: string;
}

const LAYERS: Readonly<Record<string, Layer>> = {
  domain: { dir: 'src/backend/domain', alias: '@domain' },
  application: { dir: 'src/backend/application', alias: '@application' },
  infrastructure: { dir: 'src/backend/infrastructure', alias: '@infrastructure' },
  plugins: { dir: 'src/backend/plugins', alias: '@plugins' },
  'engine-host': { dir: 'src/backend/engine-host', alias: '@engine-host' },
  main: { dir: 'src/backend/main', alias: '@main' },
  shared: { dir: 'src/backend/shared', alias: '@shared' },
  frontend: { dir: 'src/frontend', alias: '@renderer' },
  lib: { dir: 'src/backend/lib', alias: '@lib' },
  proto: { dir: 'src/backend/drivers/proto' },
  'tla-ts': { dir: 'src/backend/tla-tsTest' },
};

type Form = 'relative' | 'alias' | 'type' | 'dynamic';
const FORMS: readonly Form[] = ['relative', 'alias', 'type', 'dynamic'];

interface Case {
  readonly file: string;
  readonly content: string;
  readonly rule: string | undefined;
}

const layerOf = (name: string): Layer => {
  const layer = LAYERS[name];
  if (layer === undefined) {
    throw new Error(`capa desconocida: ${name}`);
  }
  return layer;
};

// Contenido de un archivo que importa la capa `to` con la forma pedida.
function importLine(file: string, to: string, form: Form): string {
  const { dir, alias } = layerOf(to);
  const relative = posix.relative(posix.dirname(file), `${dir}/target/target.ts`);
  const specifier = form === 'alias' && alias !== undefined ? `${alias}/target/target.ts` : relative;
  if (form === 'type') {
    return `import type { Target } from '${specifier}';\nexport type T = Target;\n`;
  }
  if (form === 'dynamic') {
    return `export const load = () => import('${specifier}');\n`;
  }
  return `import '${specifier}';\n`;
}

function edge(from: string, to: string, rule: string | undefined): Case[] {
  const forms = layerOf(to).alias === undefined ? FORMS.filter((form) => form !== 'alias') : FORMS;
  return forms.map((form) => {
    const file = `${layerOf(from).dir}/edge/${to}-${form}.ts`;
    return { file, content: importLine(file, to, form), rule };
  });
}

const CASES: readonly Case[] = [
  // lib no importa ninguna capa de la app, ni el renderer, ni otra carpeta de src/.
  ...['domain', 'application', 'infrastructure', 'plugins', 'engine-host', 'main', 'shared', 'frontend'].flatMap((to) =>
    edge('lib', to, 'lib-imports-no-layer'),
  ),
  ...['proto', 'tla-ts'].flatMap((to) => edge('lib', to, 'lib-imports-no-layer')),
  // domain, shared y el renderer no importan lib.
  ...edge('domain', 'lib', 'domain-imports-nothing'),
  ...edge('shared', 'lib', 'shared-imports-no-layer'),
  ...edge('frontend', 'lib', 'frontend-only-shared'),
  // Controles positivos: un módulo de lib usa otro módulo de lib, y las capas de afuera usan lib.
  ...edge('lib', 'lib', undefined),
  ...['application', 'infrastructure', 'plugins', 'engine-host', 'main'].flatMap((from) =>
    edge(from, 'lib', undefined),
  ),
];

let violations: readonly Violation[] = [];
let modules: readonly CruisedModule[] = [];

beforeAll(() => {
  const files: Record<string, string> = {};
  for (const { dir } of Object.values(LAYERS)) {
    files[`${dir}/target/target.ts`] = TARGET;
  }
  for (const { file, content } of CASES) {
    files[file] = content;
  }
  const root = makeTree(files);
  copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
  const config = join(REPO_ROOT, '.dependency-cruiser.cjs');
  const run = runNode(DEPCRUISE, ['src', '--config', config, '--output-type', 'json'], root);
  const output = JSON.parse(run.stdout) as { modules: CruisedModule[]; summary: { violations: Violation[] } };
  violations = output.summary.violations;
  modules = output.modules;
});

afterAll(removeTrees);

const rulesFrom = (file: string): string[] => violations.filter((v) => v.from === file).map((v) => v.rule.name);

describe('dependency-cruiser keeps lib generic (FR-042)', () => {
  it.each(CASES.filter((c) => c.rule !== undefined))('rejects $file with $rule', ({ file, rule }) => {
    expect(rulesFrom(file)).toContain(rule);
  });

  it.each(CASES.filter((c) => c.rule === undefined))('allows $file', ({ file }) => {
    expect(rulesFrom(file)).toEqual([]);
  });

  // Control: una regla que no salta porque el import no se resolvió pasaría por la razón equivocada.
  it('resolves the import of every case to its target', () => {
    const cases = new Set(CASES.map((c) => c.file));
    const cruised = modules.filter((m) => cases.has(m.source));

    expect(cruised).toHaveLength(CASES.length);
    expect(cruised.filter((m) => m.dependencies.some((d) => d.couldNotResolve)).map((m) => m.source)).toEqual([]);
  });
});
