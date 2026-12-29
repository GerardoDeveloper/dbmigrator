// Pruebas adversariales de dependency-cruiser (001 T005, test-breaker ronda 1): formas de importar que la prueba de
// la matriz no cubre (dinámicos, solo tipos, reexportaciones, require, .mts/.cts, alias, rutas con «..») y, en especial,
// paquetes de drivers INSTALADOS en node_modules: la prueba original solo los usa sin instalar.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

interface Violation {
  readonly from: string;
  readonly rule: { readonly name: string };
}

const DEPCRUISE = join(REPO_ROOT, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');

// Paquete npm mínimo instalado en node_modules del árbol temporal, como quedará cuando 002/004/012 los agreguen.
function fakePackage(name: string): Record<string, string> {
  return {
    [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', main: 'index.js' }),
    [`node_modules/${name}/index.js`]: 'module.exports = {};\n',
    [`node_modules/${name}/lib/client.js`]: 'module.exports = {};\n',
  };
}

const TARGET = 'export const target = 1;\nexport interface Target { readonly x: number }\n';

// Casos: archivo → contenido → regla que tiene que saltar (undefined = tiene que pasar sin violaciones).
const CASES: readonly (readonly [string, string, string | undefined])[] = [
  // Formas de importar.
  [
    'src/backend/application/dyn.ts',
    "export const f = () => import('../infrastructure/x/target.ts');\n",
    'application-only-domain-shared-lib',
  ],
  [
    'src/backend/domain/type-only.ts',
    "import type { Target } from '../application/target.ts';\nexport type T = Target;\n",
    'domain-imports-nothing',
  ],
  [
    'src/backend/application/reexport.ts',
    "export * from '../infrastructure/x/target.ts';\n",
    'application-only-domain-shared-lib',
  ],
  [
    'src/backend/application/named-reexport.ts',
    "export { target } from '../infrastructure/x/target.ts';\n",
    'application-only-domain-shared-lib',
  ],
  ['src/backend/domain/module.mts', "import '../application/target.ts';\n", 'domain-imports-nothing'],
  [
    'src/backend/domain/common.cts',
    "const x = require('../application/target.ts');\nmodule.exports = x;\n",
    'domain-imports-nothing',
  ],
  ['src/backend/application/bare-crypto.ts', "import 'crypto';\n", 'application-only-domain-shared-lib'],
  [
    'src/backend/application/node-fs.ts',
    "import { readFileSync } from 'node:fs';\nexport const r = readFileSync;\n",
    'application-only-domain-shared-lib',
  ],
  // Alias y rutas que dan la vuelta.
  [
    'src/backend/engine-host/alias-vault.ts',
    "import '@infrastructure/vault/target.ts';\n",
    'engine-host-closed-infrastructure',
  ],
  [
    'src/backend/engine-host/dotdot.ts',
    "import '../infrastructure/crypto/../vault/target.ts';\n",
    'engine-host-closed-infrastructure',
  ],
  ['src/backend/engine-host/barrel.ts', "import '../infrastructure/index.ts';\n", 'engine-host-closed-infrastructure'],
  ['src/backend/plugins/alpha/alias-beta.ts', "import '@plugins/beta/target.ts';\n", 'plugins-not-each-other'],
  ['src/backend/plugins/alpha/prefix.ts', "import '../alpha-two/target.ts';\n", 'plugins-not-each-other'],
  ['src/frontend/app/lib-relative.ts', "import '../../backend/lib/target.ts';\n", 'frontend-only-shared'],
  ['src/frontend/app/lib-alias.ts', "import '@lib/target.ts';\n", 'frontend-only-shared'],
  ['src/backend/shared/alias-lib.ts', "import '@lib/target.ts';\n", 'shared-imports-no-layer'],
  ['src/backend/lib/alias-shared.ts', "import '@shared/target.ts';\n", 'lib-imports-no-layer'],
  // Drivers y Tauri ya instalados en node_modules (el caso real de las tareas que siguen).
  ['src/backend/engine-host/installed-pg.ts', "import 'pg';\n", 'drivers-only-in-plugins'],
  ['src/backend/engine-host/installed-pg-sub.ts', "import 'pg/lib/client.js';\n", 'drivers-only-in-plugins'],
  ['src/backend/infrastructure/installed-mongodb.ts', "import 'mongodb';\n", 'drivers-only-in-plugins'],
  ['src/backend/main/installed-sqlite.ts', "import 'better-sqlite3';\n", 'native-sqlite-only-infrastructure-plugins'],
  ['src/backend/engine-host/installed-tauri.ts', "import '@tauri-apps/api';\n", 'tauri-only-in-bridge'],
  ['src/backend/lib/installed-tauri.ts', "import '@tauri-apps/api';\n", 'lib-no-tauri-or-drivers'],
  ['src/backend/lib/installed-pg.ts', "import 'pg';\n", 'lib-no-tauri-or-drivers'],
  ['src/frontend/app/installed-tauri.ts', "import '@tauri-apps/api';\n", 'tauri-only-in-bridge'],
  // SQLite nativo de Node 24: es un driver de SQLite igual que better-sqlite3 (Art. II, regla de better-sqlite3).
  ['src/backend/engine-host/node-sqlite.ts', "import 'node:sqlite';\n", 'native-sqlite-only-infrastructure-plugins'],
  // Código legítimo de las tareas que siguen: no tiene que bloquearse.
  ['src/backend/plugins/alpha/legit-pg.ts', "import 'pg';\nimport 'pg/lib/client.js';\n", undefined],
  ['src/backend/infrastructure/trace-store/legit-sqlite.ts', "import 'better-sqlite3';\n", undefined],
  ['src/frontend/app/tauri-bridge.ts', "import '@tauri-apps/api';\n", undefined],
  ['src/backend/plugins/registry.ts', "import './alpha/target.ts';\nimport './beta/target.ts';\n", undefined],
  ['src/backend/engine-host/legit-crypto.ts', "import '@infrastructure/crypto/target.ts';\n", undefined],
];

function buildTree(): string {
  const files: Record<string, string> = {
    ...fakePackage('pg'),
    ...fakePackage('mongodb'),
    ...fakePackage('better-sqlite3'),
    ...fakePackage('@tauri-apps/api'),
  };
  for (const target of [
    'src/backend/application/target.ts',
    'src/backend/infrastructure/x/target.ts',
    'src/backend/infrastructure/index.ts',
    'src/backend/infrastructure/vault/target.ts',
    'src/backend/infrastructure/crypto/target.ts',
    'src/backend/plugins/alpha/target.ts',
    'src/backend/plugins/beta/target.ts',
    'src/backend/plugins/alpha-two/target.ts',
    'src/backend/lib/target.ts',
    'src/backend/shared/target.ts',
  ]) {
    files[target] = TARGET;
  }
  for (const [file, content] of CASES) {
    files[file] = content;
  }
  const root = makeTree(files);
  copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
  return root;
}

let violations: readonly Violation[] = [];

beforeAll(() => {
  const root = buildTree();
  const config = join(REPO_ROOT, '.dependency-cruiser.cjs');
  const run = runNode(DEPCRUISE, ['src', '--config', config, '--output-type', 'json'], root);
  const output = JSON.parse(run.stdout) as { summary: { violations: Violation[] } };
  violations = output.summary.violations;
});

afterAll(removeTrees);

const rulesFrom = (file: string): string[] => violations.filter((v) => v.from === file).map((v) => v.rule.name);

describe('dependency-cruiser adversarial imports', () => {
  it.each(CASES.filter(([, , rule]) => rule !== undefined))('rejects %s with %s', (file, _content, rule) => {
    expect(rulesFrom(file)).toContain(rule);
  });

  it.each(CASES.filter(([, , rule]) => rule === undefined))('allows legitimate %s', (file) => {
    expect(rulesFrom(file)).toEqual([]);
  });
});
