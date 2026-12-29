// ESLint (001 T004, §25.2, §28.3): typescript-eslint strict-type-checked, sonarjs y los límites de Clean Code, más
// límites de imports por capa para el aviso temprano en el editor. La matriz completa de §4.2 la hace cumplir
// dependency-cruiser (.dependency-cruiser.cjs); acá van las reglas que piden quickstart escenario 2 y §28.3 #17.
// Excepciones de configuración (§25.2): en las pruebas no rige max-lines-per-function. Ninguna otra sin ADR.
import { builtinModules } from 'node:module';

import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

const TS_FILES = ['**/*.ts'];
const JS_FILES = ['**/*.js', '**/*.mjs', '**/*.cjs'];
const TEST_FILES = ['tests/**/*.ts', 'src/**/*.spec.ts'];

// Paquetes de drivers de motores: solo en src/backend/plugins (Art. II). better-sqlite3 además en infrastructure
// (App DB y TraceStore, §14 y feature 002).
const DRIVER_PACKAGES = ['pg', 'pg-*', 'postgres', 'mysql', 'mysql2', 'mariadb', 'mssql', 'tedious', 'oracledb'];
const MORE_DRIVERS = ['mongodb', 'sqlite3', 'ibm_db', 'odbc'];
const NATIVE_SQLITE = 'better-sqlite3';
const NODE_BUILTINS = ['node:*', ...builtinModules];

const restrict = (group, message) => ({ group, message });
const TAURI = restrict(['@tauri-apps/*'], 'La API de Tauri solo se usa en src/frontend/app/tauri-bridge.ts.');
const DRIVERS = restrict([...DRIVER_PACKAGES, ...MORE_DRIVERS], 'Los drivers solo se importan en src/backend/plugins.');
const SQLITE = restrict([NATIVE_SQLITE], 'better-sqlite3 solo en src/backend/infrastructure y src/backend/plugins.');
const NODE = restrict(NODE_BUILTINS, 'Esta capa no usa APIs de Node (§4.2): falta un puerto.');
const FRONTEND_LAYERS = {
  regex: '^@(domain|application|infrastructure|plugins|engine-host|main|lib)/',
  message: 'El renderer solo importa src/backend/shared (§4.2).',
};
// domain no importa nada (Art. II): solo rutas relativas dentro de la capa o el alias @domain/*.
const DOMAIN_ONLY = { regex: String.raw`^(?!\.{1,2}/|@domain/)`, message: 'domain no importa nada externo (Art. II).' };

// Un bloque por capa con la lista completa: en la configuración plana, el último bloque que coincide reemplaza las
// opciones de la regla, no las suma. Por eso los bloques van de lo general a lo particular.
const layerImports = (files, patterns) => ({ files, rules: { 'no-restricted-imports': ['error', { patterns }] } });
const LAYER_IMPORTS = [
  layerImports(['src/**/*.ts'], [TAURI, DRIVERS, SQLITE]),
  layerImports(['src/backend/infrastructure/**/*.ts'], [TAURI, DRIVERS]),
  layerImports(['src/backend/plugins/**/*.ts'], [TAURI]),
  layerImports(['src/backend/application/**/*.ts', 'src/backend/shared/**/*.ts'], [TAURI, DRIVERS, SQLITE, NODE]),
  layerImports(['src/backend/domain/**/*.ts'], [DOMAIN_ONLY]),
  layerImports(['src/frontend/**/*.ts'], [TAURI, DRIVERS, SQLITE, NODE, FRONTEND_LAYERS]),
  layerImports(['src/frontend/app/tauri-bridge.ts'], [DRIVERS, SQLITE, NODE, FRONTEND_LAYERS]),
];

const CLEAN_CODE = {
  'sonarjs/cognitive-complexity': ['error', 15],
  complexity: ['error', 10],
  'max-depth': ['error', 3],
  'max-params': ['error', 3],
  'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
  'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
  // stdout es del protocolo en core, engine y drivers (012 FR-005); las herramientas escriben con process.stdout.
  'no-console': 'error',
};

export default defineConfig([
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    'reports/',
    'coverage/',
    '.claude/',
    '.specify/',
    'documentation/',
    'spikes/',
    'infra/',
    'docker/',
    '.github/',
  ]),
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  sonarjs.configs.recommended,
  {
    files: TS_FILES,
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  },
  {
    files: JS_FILES,
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { process: 'readonly' } },
  },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs', globals: { module: 'writable' } } },
  { rules: CLEAN_CODE },
  ...LAYER_IMPORTS,
  {
    files: TEST_FILES,
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
      'max-lines-per-function': 'off',
    },
  },
]);
