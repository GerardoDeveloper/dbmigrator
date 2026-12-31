// dependency-cruiser y Atomic Design (015 T032 (a), FR-041, SC-011): shared-ui no importa features (páginas, Facades,
// stores), ni app (tauri-bridge, servicios), ni NgRx; y cada nivel compone solo su nivel y los de abajo (átomo →
// molécula → organismo → template). Cada caso corre dos veces (L-011): con los paquetes de npm instalados en
// node_modules del árbol y sin instalar. Los permitidos imitan lo que escribe Angular: Material, CDK, una molécula
// que usa un átomo, imports sin extensión y por el alias @renderer.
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
  readonly dependencies: readonly { readonly resolved: string; readonly couldNotResolve: boolean }[];
}

interface Case {
  readonly from: string;
  readonly to: string;
  readonly rule: string | undefined;
}

const DEPCRUISE = join(REPO_ROOT, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const UI = 'src/frontend/shared-ui';
const PACKAGES = ['@angular/core', '@angular/material', '@angular/cdk', '@ngrx/signals', '@ngrx/store'];
// Archivos de destino del árbol: un componente por nivel, un archivo suelto de shared-ui y lo que shared-ui no conoce.
const TARGETS = [
  `${UI}/atoms/icon/icon.ts`,
  `${UI}/atoms/button/button-variant.ts`,
  `${UI}/molecules/field/field.ts`,
  `${UI}/organisms/tabs/tabs.ts`,
  `${UI}/templates/shell/shell.ts`,
  `${UI}/loose.ts`,
  'src/frontend/features/runs/pages/runs-page.ts',
  'src/frontend/features/runs/runs.facade.ts',
  'src/frontend/features/runs/runs.store.ts',
  'src/frontend/app/tauri-bridge.ts',
  'src/frontend/app/i18n/translate.ts',
  'src/backend/shared/result.ts',
  'src/backend/shared/contracts/ipc.ts',
  `${UI}/atoms/button/button.testing.ts`,
];

const allowed = (from: string, to: string): Case => ({ from, to, rule: undefined });
const denied = (from: string, to: string, rule: string): Case => ({ from, to, rule });
const ATOM = `${UI}/atoms/button/button.ts`;
const MOLECULE = `${UI}/molecules/form/form.ts`;
const ORGANISM = `${UI}/organisms/grid/grid.ts`;
const TEMPLATE = `${UI}/templates/page/page.ts`;

const CASES: readonly Case[] = [
  // Cada nivel hacia uno superior, y hacia un archivo de shared-ui que no es de ningún nivel.
  denied(ATOM, `${UI}/molecules/field/field`, 'shared-ui-atoms-only-lower-levels'),
  denied(ATOM, `${UI}/organisms/tabs/tabs`, 'shared-ui-atoms-only-lower-levels'),
  denied(ATOM, `${UI}/templates/shell/shell`, 'shared-ui-atoms-only-lower-levels'),
  denied(ATOM, `${UI}/loose`, 'shared-ui-atoms-only-lower-levels'),
  denied(MOLECULE, `${UI}/organisms/tabs/tabs`, 'shared-ui-molecules-only-lower-levels'),
  denied(MOLECULE, `${UI}/templates/shell/shell`, 'shared-ui-molecules-only-lower-levels'),
  denied(ORGANISM, `${UI}/templates/shell/shell`, 'shared-ui-organisms-only-lower-levels'),
  denied(TEMPLATE, `${UI}/loose`, 'shared-ui-templates-only-lower-levels'),
  // Lo que shared-ui no conoce, desde cualquier nivel y también por el alias @renderer.
  denied(ATOM, '@renderer/app/tauri-bridge', 'shared-ui-agnostic'),
  denied(MOLECULE, 'src/frontend/app/tauri-bridge', 'shared-ui-agnostic'),
  denied(ORGANISM, 'src/frontend/features/runs/runs.facade', 'shared-ui-agnostic'),
  denied(TEMPLATE, 'src/frontend/features/runs/pages/runs-page', 'shared-ui-agnostic'),
  denied(ATOM, 'src/frontend/features/runs/runs.store', 'shared-ui-agnostic'),
  denied(MOLECULE, '@renderer/app/i18n/translate', 'shared-ui-agnostic'),
  // Ni src/backend/shared: los contratos de IPC son del dominio de la migración y los textos llegan por input().
  denied(ATOM, '@shared/result', 'shared-ui-agnostic'),
  denied(ORGANISM, 'src/backend/shared/contracts/ipc', 'shared-ui-agnostic'),
  denied(ATOM, '@ngrx/signals', 'shared-ui-no-ngrx'),
  denied(TEMPLATE, '@ngrx/store', 'shared-ui-no-ngrx'),
  // Un helper de prueba solo lo importan pruebas, benchmarks y otros helpers; ni el componente ni una página.
  denied(ATOM, `${UI}/atoms/button/button.testing`, 'testing-helpers-only-in-tests'),
  denied(
    'src/frontend/features/runs/pages/list-page.ts',
    `${UI}/atoms/button/button.testing`,
    'testing-helpers-only-in-tests',
  ),
  allowed(`${UI}/atoms/button/button.spec.ts`, `${UI}/atoms/button/button.testing`),
  allowed(`${UI}/atoms/button/button.adversarial.spec.ts`, `${UI}/atoms/button/button.testing`),
  allowed(`${UI}/atoms/icon/icon.testing.ts`, `${UI}/atoms/button/button.testing`),
  allowed(`${UI}/atoms/button/button.bench.ts`, `${UI}/atoms/button/button.testing`),
  // Permitidos: su nivel y los de abajo, Angular, Material y CDK.
  allowed(ATOM, `${UI}/atoms/button/button-variant`),
  allowed(ATOM, `${UI}/atoms/icon/icon`),
  allowed(ATOM, '@angular/core'),
  allowed(ATOM, '@angular/material/button'),
  allowed(ATOM, '@angular/cdk/a11y'),
  allowed(MOLECULE, `${UI}/atoms/icon/icon`),
  allowed(MOLECULE, `${UI}/molecules/field/field`),
  allowed(ORGANISM, `${UI}/molecules/field/field`),
  allowed(ORGANISM, `${UI}/atoms/icon/icon`),
  allowed(TEMPLATE, `${UI}/organisms/tabs/tabs`),
  allowed(TEMPLATE, '@renderer/shared-ui/atoms/icon/icon'),
  // Una página sí conecta el store, la Facade y los componentes de shared-ui.
  allowed('src/frontend/features/runs/pages/list-page.ts', '@ngrx/signals'),
  allowed('src/frontend/features/runs/pages/list-page.ts', 'src/frontend/features/runs/runs.facade'),
  allowed('src/frontend/features/runs/pages/list-page.ts', `${UI}/templates/shell/shell`),
];

// Archivo propio de cada caso, junto al que importa, para que cada import tenga su línea de resultados. El número va
// antes del primer punto del nombre, para no romper sufijos como .spec.ts o .testing.ts.
const caseFile = (c: Case, index: number): string => c.from.replace(/([^/.]+)(\.[^/]*)$/u, `$1-${String(index)}$2`);

// Especificador como lo escribe Angular: paquete o alias tal cual, y ruta relativa sin extensión.
function specifier(c: Case, index: number): string {
  if (!c.to.startsWith('src/')) {
    return c.to;
  }
  const relative = posix.relative(posix.dirname(caseFile(c, index)), c.to);
  return relative.startsWith('.') ? relative : `./${relative}`;
}

// Paquete npm mínimo, con las subrutas que usan los casos (@angular/material/button, @angular/cdk/a11y).
function fakePackage(name: string): Record<string, string> {
  return {
    [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', main: 'index.js' }),
    [`node_modules/${name}/index.js`]: 'module.exports = {};\n',
    [`node_modules/${name}/button/index.js`]: 'module.exports = {};\n',
    [`node_modules/${name}/a11y/index.js`]: 'module.exports = {};\n',
  };
}

interface Cruise {
  readonly violations: readonly Violation[];
  readonly modules: readonly CruisedModule[];
}

function cruise(installed: boolean): Cruise {
  const files: Record<string, string> = {};
  for (const name of installed ? PACKAGES : []) {
    Object.assign(files, fakePackage(name));
  }
  for (const target of TARGETS) {
    files[target] = 'export const target = 1;\n';
  }
  CASES.forEach((c, index) => {
    files[caseFile(c, index)] = `import { target } from '${specifier(c, index)}';\nexport const used = target;\n`;
  });
  const root = makeTree(files);
  copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
  const config = join(REPO_ROOT, '.dependency-cruiser.cjs');
  const run = runNode(DEPCRUISE, ['src', '--config', config, '--output-type', 'json'], root);
  const output = JSON.parse(run.stdout) as { modules: CruisedModule[]; summary: { violations: Violation[] } };
  return { violations: output.summary.violations, modules: output.modules };
}

const runs: Record<'installed' | 'absent', Cruise> = {
  installed: { violations: [], modules: [] },
  absent: { violations: [], modules: [] },
};

beforeAll(() => {
  runs.installed = cruise(true);
  runs.absent = cruise(false);
});

afterAll(removeTrees);

const indexed = CASES.map((c, index) => ({ ...c, file: caseFile(c, index) }));

describe.each(['installed', 'absent'] as const)(
  'dependency-cruiser keeps shared-ui agnostic (npm packages %s)',
  (mode) => {
    const rulesFrom = (file: string): string[] =>
      runs[mode].violations.filter((v) => v.from === file).map((v) => v.rule.name);

    it.each(indexed.filter((c) => c.rule !== undefined))('rejects $file → $to with $rule', ({ file, rule }) => {
      expect(rulesFrom(file)).toEqual([rule]);
    });

    it.each(indexed.filter((c) => c.rule === undefined))('allows $file → $to', ({ file }) => {
      expect(rulesFrom(file)).toEqual([]);
    });
  },
);

describe('dependency-cruiser resolves every case of the shared-ui tree', () => {
  // Control: una regla que no salta porque el import no se resolvió pasaría por la razón equivocada. Con los paquetes
  // instalados se resuelve todo; sin instalar, solo quedan sin resolver los paquetes de npm.
  it.each(['installed', 'absent'] as const)('resolves the source files with npm packages %s', (mode) => {
    const files = new Set(indexed.map((c) => c.file));
    const cruised = runs[mode].modules.filter((m) => files.has(m.source));
    const unresolved = cruised.flatMap((m) => m.dependencies.filter((d) => d.couldNotResolve).map((d) => d.resolved));

    expect(cruised).toHaveLength(CASES.length);
    expect(unresolved.filter((name) => mode === 'installed' || !PACKAGES.some((p) => name.startsWith(p)))).toEqual([]);
    // Sin instalar, NgRx de verdad queda sin resolver: si no, la corrida «absent» probaría lo mismo que la otra.
    expect(unresolved.includes('@ngrx/signals')).toBe(mode === 'absent');
  });
});
