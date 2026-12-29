// check:docs, parte TS (011 T010, 015 T008, documentation-standard.md): exige documentación TSDoc en toda función,
// método, constructor, función flecha con nombre y clase de src/, scripts/ y los .js/.cjs/.mjs de la raíz, también
// privados y anidados. Corre aparte de `lint` (eslint.config.js) para que el árbol de un experto pase lint sin la
// documentación, que escribe después doc-writer (NC-015.9). Solo trae las reglas de documentación: el resto lo revisa
// `lint`, así este comando no repite sus avisos.
//
// «Con nombre» es lo que toma un nombre de su declaración o de donde se guarda: declaraciones de función y de clase,
// métodos, getters, setters y constructores de clase, métodos de objeto literal, y funciones flecha o expresiones de
// función asignadas a una variable, a una propiedad de objeto o de clase, a un `export default` o a una asignación. Un
// callback pasado como argumento (`items.map((x) => …)`) es anónimo y no cuenta.
import { defineConfig, globalIgnores } from 'eslint/config';
import vitest from '@vitest/eslint-plugin';
import jsdoc from 'eslint-plugin-jsdoc';
import sonarjs from 'eslint-plugin-sonarjs';
import tsdoc from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';

import { BASE_IGNORES } from './eslint.config.js';
import { createThrowsTypeProcessor } from './scripts/eslint/throws-type-processor.ts';

const TS_FILES = ['**/*.{ts,mts,cts}'];
const ALL_FILES = ['**/*.{ts,mts,cts,js,mjs,cjs}'];

// Fuera del alcance: las pruebas (sus nombres y comentarios no son documentación, NC-015.9), los modelos de tla-ts
// (FR-043: su propio estilo y su README) y los .ts de la raíz, que son configuración de herramientas.
const DOCS_IGNORES = ['tests/', 'src/**/*.spec.ts', 'src/backend/tla-tsTest/', '*.{ts,mts,cts}'];

const REQUIRE = {
  FunctionDeclaration: true,
  FunctionExpression: true,
  ArrowFunctionExpression: true,
  MethodDefinition: true,
  ClassDeclaration: true,
  ClassExpression: true,
};

// El estándar pide documentar también los constructores sin parámetros y las funciones vacías: el plugin los exime
// por defecto.
const REQUIRE_JSDOC = {
  publicOnly: false,
  require: REQUIRE,
  checkConstructors: true,
  checkGetters: true,
  checkSetters: true,
  exemptEmptyConstructors: false,
  exemptEmptyFunctions: false,
};

// Etiquetas de TSDoc que eslint-plugin-jsdoc no conoce. La sintaxis completa la revisa tsdoc/syntax.
const TSDOC_TAGS = ['remarks', 'privateRemarks', 'typeParam', 'defaultValue', 'packageDocumentation', 'label'];

// TSDoc no admite nombres con punto (`@param options.limit`): un parámetro desestructurado se documenta por su raíz.
const DESTRUCTURED = { checkDestructured: false };

const DOC_RULES = {
  'jsdoc/require-jsdoc': ['error', REQUIRE_JSDOC],
  'jsdoc/require-description': 'error',
  'jsdoc/require-param': ['error', DESTRUCTURED],
  'jsdoc/require-param-description': 'error',
  'jsdoc/require-param-name': 'error',
  'jsdoc/check-param-names': ['error', DESTRUCTURED],
  'jsdoc/require-returns': 'error',
  'jsdoc/require-returns-description': 'error',
  'jsdoc/require-throws': 'error',
  'jsdoc/check-tag-names': ['error', { definedTags: TSDOC_TAGS }],
  'tsdoc/syntax': 'error',
};

// Se registran los plugins de `lint` sin activar sus reglas, para que ESLint conozca las reglas que nombran los
// comentarios. Igual, `check:docs` corre con --no-inline-config: ningún comentario del código apaga estas reglas. Una
// excepción va en este archivo, con su motivo, y pasa por la revisión. En `lint` una directiva que nombra una regla de
// jsdoc o de tsdoc falla, porque ahí esos plugins no están: tampoco por ese lado se apaga.
export default defineConfig([
  globalIgnores([...BASE_IGNORES, ...DOCS_IGNORES]),
  tseslint.configs.base,
  { plugins: { sonarjs, vitest } },
  {
    files: ALL_FILES,
    plugins: { jsdoc, tsdoc },
    processor: createThrowsTypeProcessor(),
    settings: { jsdoc: { mode: 'typescript' } },
    rules: DOC_RULES,
  },
  { files: TS_FILES, rules: { 'jsdoc/no-types': 'error' } },
]);
