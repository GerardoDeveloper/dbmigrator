// Pruebas adversariales de las reglas de imports, ronda 2 (001 T004 y T005, devolución 1): la causa de la corrección
// de los drivers instalados (dependency-cruiser los ve como «node_modules/<paquete>/…») atacada con subrutas, paquetes
// con alcance, la familia pg-*, require desde .cts y createRequire, y los módulos de Node que se toman sin un import
// (process.getBuiltinModule), que ni ESLint ni dependency-cruiser ven como dependencia. Cada caso se mide contra el
// conjunto de las puertas de verify: ESLint, dependency-cruiser o check:forbidden (nombres de motores) lo rechaza.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

interface Violation {
  readonly from: string;
  readonly rule: { readonly name: string };
}

const DEPCRUISE = join(REPO_ROOT, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');

// Paquete npm instalado con subrutas reales (y un package.json con «exports» como los drivers modernos).
function installed(name: string, subpaths: readonly string[]): Record<string, string> {
  const files: Record<string, string> = {
    [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', main: 'index.js' }),
    [`node_modules/${name}/index.js`]: 'module.exports = {};\n',
  };
  for (const subpath of subpaths) {
    files[`node_modules/${name}/${subpath}`] = 'module.exports = {};\n';
  }
  return files;
}

// Casos: archivo → contenido. Todos rompen la matriz de §4.2 (drivers solo en plugins; SQLite solo en infrastructure
// y plugins; Tauri solo en el bridge; domain sin E/S ni Node; application sin APIs de Node).
const CASES: readonly (readonly [string, string])[] = [
  ['src/backend/engine-host/pg-sub.ts', "import 'pg/lib/client.js';\n"],
  ['src/backend/engine-host/pg-native.ts', "import 'pg-native';\n"],
  ['src/backend/engine-host/mysql-promise.ts', "import 'mysql2/promise.js';\n"],
  ['src/backend/main/tauri-core.ts', "import '@tauri-apps/api/core.js';\n"],
  ['src/backend/main/tauri-plugin.ts', "import '@tauri-apps/plugin-fs';\n"],
  ['src/backend/engine-host/sqlite-sub.ts', "import 'better-sqlite3/lib/database.js';\n"],
  ['src/backend/engine-host/dynamic-pg.ts', "export const load = async (): Promise<unknown> => import('pg');\n"],
  ['src/backend/engine-host/require-pg.cts', "const pg = require('pg');\nmodule.exports = pg;\n"],
  [
    'src/backend/engine-host/create-require.ts',
    "import { createRequire } from 'node:module';\n\nconst load = createRequire(import.meta.url);\nexport const pg: unknown = load('pg');\n",
  ],
  // Módulos de Node sin import: el mismo efecto que «import 'node:sqlite'» o «import 'node:fs'».
  ['src/backend/engine-host/builtin-sqlite.ts', "export const sqlite = process.getBuiltinModule('node:sqlite');\n"],
  ['src/backend/domain/builtin-fs.ts', "export const fs = process.getBuiltinModule('node:fs');\n"],
  ['src/backend/application/builtin-fs.ts', "export const fs = process.getBuiltinModule('fs');\n"],
];

let violations: readonly Violation[] = [];
let forbiddenStderr = '';
const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });

async function eslintImportRules(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? [])
    .map((message) => message.ruleId ?? 'fatal')
    .filter((rule) => rule === 'no-restricted-imports' || rule === 'no-restricted-properties' || rule === 'fatal');
}

beforeAll(() => {
  const files: Record<string, string> = {
    ...installed('pg', ['lib/client.js']),
    ...installed('pg-native', []),
    ...installed('mysql2', ['promise.js']),
    ...installed('better-sqlite3', ['lib/database.js']),
    ...installed('@tauri-apps/api', ['core.js']),
    ...installed('@tauri-apps/plugin-fs', []),
  };
  for (const [file, content] of CASES) {
    files[file] = content;
  }
  const root = makeTree(files);
  copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
  const config = join(REPO_ROOT, '.dependency-cruiser.cjs');
  const run = runNode(DEPCRUISE, ['src', '--config', config, '--output-type', 'json'], root);
  violations = (JSON.parse(run.stdout) as { summary: { violations: Violation[] } }).summary.violations;
  forbiddenStderr = runNode('scripts/check-forbidden.ts', ['--root', root]).stderr;
});

afterAll(removeTrees);

describe('import rules on installed packages and imports without an import statement', () => {
  it.each(CASES)('ESLint, dependency-cruiser or check:forbidden rejects %s', async (file, code) => {
    const cruised = violations.filter((violation) => violation.from === file).map((v) => v.rule.name);
    const linted = await eslintImportRules(file, code);
    const forbidden = forbiddenStderr.split('\n').filter((line) => line.startsWith(`${file}:`));

    expect([...cruised, ...linted, ...forbidden]).not.toEqual([]);
  });
});
