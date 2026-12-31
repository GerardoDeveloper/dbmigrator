// ESLint (001 T004, §25.2, §28.3): typescript-eslint strict-type-checked y los límites de Clean Code, más
// límites de imports por capa para el aviso temprano en el editor. La matriz completa de §4.2 la hace cumplir
// dependency-cruiser (.dependency-cruiser.cjs); acá van las reglas que piden quickstart escenario 2 y §28.3 #17.
// Excepciones de configuración (§25.2): en las pruebas no rige max-lines-per-function. Ninguna otra sin ADR.
import { builtinModules } from 'node:module';

import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

import { DBM_PLUGIN } from './scripts/eslint/no-literal-text.ts';
import { ON_PUSH } from './scripts/eslint/on-push.ts';
import { RESTRICTED_SYNTAX } from './scripts/eslint/restricted-syntax.ts';
import { TEMPLATE_PARSER } from './scripts/eslint/template-parser.ts';

// TypeScript en todas sus extensiones: .mts y .cts son TS válido (Node 24 los corre con type stripping).
const TS_EXT = '{ts,mts,cts}';
const TS_FILES = [`**/*.${TS_EXT}`];
const JS_FILES = ['**/*.js', '**/*.mjs', '**/*.cjs'];
const TEST_FILES = [`tests/**/*.${TS_EXT}`, 'src/**/*.spec.ts'];
// Llamadas que cuentan como aserción para vitest/expect-expect, la única regla de aserción del lint: expect (con sus
// variantes), las de tipos, el assert de Vitest (chai, con sus métodos), el fc.assert de fast-check y el bench de
// Vitest 5, que llega por el contexto de la prueba. La regla compara el nombre completo de la llamada con cada patrón.
const ASSERT_FUNCTIONS = ['expect', 'expectTypeOf', 'assertType', 'assert', 'fc.assert', 'bench'];

// Paquetes de drivers de motores: solo en src/backend/plugins (Art. II). SQLite (better-sqlite3 y el node:sqlite de
// Node 24) además en infrastructure (App DB y TraceStore, §14 y feature 002).
const DRIVER_PACKAGES = ['pg', 'pg-*', 'postgres', 'mysql', 'mysql2', 'mariadb', 'mssql', 'tedious', 'oracledb'];
const MORE_DRIVERS = ['mongodb', 'sqlite3', 'ibm_db', 'odbc'];
const NATIVE_SQLITE = ['better-sqlite3', 'node:sqlite'];
const NODE_BUILTINS = ['node:*', ...builtinModules];

/**
 * Arma un patrón de `no-restricted-imports` con su mensaje.
 *
 * @param group - Globs de paquetes prohibidos.
 * @param message - Texto que ve el desarrollador al violar la regla.
 * @returns El patrón listo para la opción `patterns`.
 */
const restrict = (group, message) => ({ group, message });
const TAURI = restrict(['@tauri-apps/*'], 'La API de Tauri solo se usa en src/frontend/app/tauri-bridge.ts.');
const DRIVERS = restrict([...DRIVER_PACKAGES, ...MORE_DRIVERS], 'Los drivers solo se importan en src/backend/plugins.');
const SQLITE = restrict(NATIVE_SQLITE, 'SQLite solo en src/backend/infrastructure y src/backend/plugins.');
const NODE = restrict(NODE_BUILTINS, 'Esta capa no usa APIs de Node (§4.2): falta un puerto.');
const FRONTEND_LAYERS = {
  regex: '^@(domain|application|infrastructure|plugins|engine-host|main|lib)/',
  message: 'El renderer solo importa src/backend/shared (§4.2).',
};
// domain no importa nada (Art. II): solo rutas relativas dentro de la capa o el alias @domain/*.
const DOMAIN_ONLY = { regex: String.raw`^(?!\.{1,2}/|@domain/)`, message: 'domain no importa nada externo (Art. II).' };

// Un bloque por capa con la lista completa: en la configuración plana, el último bloque que coincide reemplaza las
// opciones de la regla, no las suma. Por eso los bloques van de lo general a lo particular.
/**
 * Arma un bloque de configuración que aplica `no-restricted-imports` a un conjunto de archivos.
 *
 * @param files - Globs de archivos a los que aplica el bloque.
 * @param patterns - Patrones prohibidos para esos archivos.
 * @returns Un bloque de configuración plano de ESLint.
 */
const layerImports = (files, patterns) => ({ files, rules: { 'no-restricted-imports': ['error', { patterns }] } });
/**
 * Glob de los archivos TypeScript de una carpeta, en todas sus subcarpetas.
 *
 * @param dir - Carpeta relativa a la raíz.
 * @returns El glob de esa carpeta y todo lo que tenga debajo, con las extensiones TypeScript.
 */
const inLayer = (dir) => `${dir}/**/*.${TS_EXT}`;
const LAYER_IMPORTS = [
  layerImports([inLayer('src')], [TAURI, DRIVERS, SQLITE]),
  layerImports([inLayer('src/backend/infrastructure')], [TAURI, DRIVERS]),
  layerImports([inLayer('src/backend/plugins')], [TAURI]),
  layerImports([inLayer('src/backend/application'), inLayer('src/backend/shared')], [TAURI, DRIVERS, SQLITE, NODE]),
  layerImports([inLayer('src/backend/domain')], [DOMAIN_ONLY]),
  layerImports([inLayer('src/frontend')], [TAURI, DRIVERS, SQLITE, NODE, FRONTEND_LAYERS]),
  layerImports(['src/frontend/app/tauri-bridge.ts'], [DRIVERS, SQLITE, NODE, FRONTEND_LAYERS]),
];

// Node sin import (§4.2): un global de Node o un módulo tomado con process.getBuiltinModule no pasa por ningún import,
// así que no lo ven no-restricted-imports ni dependency-cruiser. getBuiltinModule se prohíbe en todo src/ (en las capas
// que pueden usar Node, el módulo se importa); los globales de Node, en las capas que no usan Node.
const NO_NODE = 'Esta capa no usa APIs de Node (§4.2): falta un puerto.';
const BUILTIN_MODULE = {
  object: 'process',
  property: 'getBuiltinModule',
  message:
    'Un módulo de Node sin import escapa de las reglas de capas (§4.2): importalo, en una capa que pueda usarlo.',
};
const NODE_GLOBALS = ['process', 'Buffer', 'require', 'module', 'exports', '__dirname', '__filename', 'global'];
const NODE_TIMERS = ['setImmediate', 'clearImmediate'];
const GLOBAL_OBJECTS = ['globalThis', 'window', 'self', 'global'];
const NODE_GLOBAL_NAMES = [...NODE_GLOBALS, ...NODE_TIMERS].map((name) => ({ name, message: NO_NODE }));
const NODE_GLOBAL_PROPERTIES = GLOBAL_OBJECTS.flatMap((object) =>
  ['process', 'Buffer', 'require'].map((property) => ({ object, property, message: NO_NODE })),
);
// stdout de core y engine es solo del protocolo (012 FR-005 (a)): no-console no ve process.stdout.write, y la guarda de
// arranque recibe el proceso como parámetro (StdoutGuard.ts), así que ningún archivo de src/ nombra process.stdout.
const PROTOCOL_STDOUT = {
  object: 'process',
  property: 'stdout',
  message: 'stdout es solo del protocolo (012 FR-005): escribí diagnóstico en stderr o usá el Logger.',
};
const NODE_FREE_LAYERS = ['src/backend/domain', 'src/backend/application', 'src/backend/shared', 'src/frontend'];
const NODE_ACCESS = [
  { files: [inLayer('src')], rules: { 'no-restricted-properties': ['error', BUILTIN_MODULE, PROTOCOL_STDOUT] } },
  {
    files: NODE_FREE_LAYERS.map(inLayer),
    rules: {
      'no-restricted-globals': ['error', ...NODE_GLOBAL_NAMES],
      'no-restricted-properties': ['error', BUILTIN_MODULE, PROTOCOL_STDOUT, ...NODE_GLOBAL_PROPERTIES],
    },
  },
];

// Textos visibles solo del catálogo (010 FR-003, NC-001.6): `dbm/no-literal-text` en las plantillas en línea, los `.html`
// y los metadatos `host` del renderer, galería incluida. Quedan fuera, a la vista: las pruebas (sus anfitriones no son
// interfaz que vea el usuario) y los dos documentos de arranque que angular.json usa como `index`, que no son plantillas
// de Angular (Transloco no llega a ellos) y solo llevan el nombre del producto en <title> hasta que arranca la app.
const FRONTEND_TEMPLATES = ['src/frontend/**/*.html'];
const HOST_DOCUMENTS = ['src/frontend/index.html', 'src/frontend/gallery/index.html'];
const LITERAL_TEXT = [
  { files: FRONTEND_TEMPLATES, ignores: HOST_DOCUMENTS, languageOptions: { parser: TEMPLATE_PARSER } },
  {
    files: [inLayer('src/frontend'), ...FRONTEND_TEMPLATES],
    ignores: ['src/frontend/**/*.spec.ts', ...HOST_DOCUMENTS],
    plugins: { dbm: DBM_PLUGIN },
    rules: { 'dbm/no-literal-text': 'error' },
  },
];

// Carpetas que ningún control de ESLint revisa. La comparte eslint.docs.config.js (check:docs).
export const BASE_IGNORES = [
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
  // Caché de Angular (ng serve, ng build): dependencias que empaqueta Vite, no código del repositorio.
  '.angular/',
];

const CLEAN_CODE = {
  complexity: ['error', 10],
  'max-depth': ['error', 3],
  'max-params': ['error', 3],
  'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
  'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
  // stdout es del protocolo en core, engine y drivers (012 FR-005); las herramientas escriben con process.stdout.
  'no-console': 'error',
  // FR-005 (identificadores en ASCII) y T036a (a) (spread, concat y shift acumulativos, FR-045). Va solo acá: un bloque
  // posterior que nombre esta regla reemplazaría la lista entera en sus archivos. ON_PUSH: OnPush en todo componente
  // (015 T032 (b)).
  'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX, ...ON_PUSH],
};

/**
 * Configuración plana de ESLint del repositorio. ESLint la lee desde la raíz.
 *
 * Por qué: el orden importa. En la configuración plana, el último bloque que casa con un archivo reemplaza las
 * opciones de la regla y no las suma; por eso los bloques de capas van de lo general a lo particular.
 */
export default defineConfig([
  globalIgnores(BASE_IGNORES),
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  {
    files: TS_FILES,
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // En Angular la clase de un componente sin estado queda vacía y el contenido va en su decorador (@Component).
      // Solo se acepta la clase vacía con decorador; una clase vacía o solo estática sin decorador sigue fallando.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
  {
    files: JS_FILES,
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { process: 'readonly' } },
  },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs', globals: { module: 'writable' } } },
  { rules: CLEAN_CODE },
  ...LAYER_IMPORTS,
  ...NODE_ACCESS,
  ...LITERAL_TEXT,
  {
    files: TEST_FILES,
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      // Toda prueba necesita al menos una aserción: lo exige en `make verify` (lint) esta regla. No se usa el
      // `expect.requireAssertions` de Vitest porque cuenta solo `expect` en tiempo de ejecución y rompe las pruebas de
      // tipos (expectTypeOf), que son legítimas sin `expect`. Qué cuenta como aserción: ver ASSERT_FUNCTIONS.
      'vitest/expect-expect': ['error', { assertFunctionNames: ASSERT_FUNCTIONS }],
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
      'max-lines-per-function': 'off',
    },
  },
]);
