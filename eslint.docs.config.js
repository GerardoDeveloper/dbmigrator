// check:docs, parte TS (011 T010, 015 T008, documentation-standard.md): exige documentación TSDoc en toda función,
// método, constructor, función flecha con nombre y clase de src/, scripts/ y los .ts/.js de la raíz, también
// privados y anidados. Corre aparte de `lint` (eslint.config.js) para que el árbol de un experto pase lint sin la
// documentación, que escribe después doc-writer (NC-015.9). Solo trae las reglas de documentación: el resto lo revisa
// `lint`, así este comando no repite sus avisos.
//
// «Con nombre» es lo que toma un nombre de su declaración o de donde se guarda: declaraciones de función y de clase,
// métodos, getters, setters y constructores de clase, métodos de objeto literal, y funciones flecha o expresiones de
// función asignadas a una variable, a una propiedad de objeto o de clase, a un `export default` o a una asignación. Un
// callback pasado como argumento (`items.map((x) => …)`) es anónimo y no cuenta.
import { defineConfig, globalIgnores } from 'eslint/config';
import jsdoc from 'eslint-plugin-jsdoc';
import tsdoc from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';

import { BASE_IGNORES } from './eslint.config.js';
import { withAsyncThrows } from './scripts/eslint/async-throws.ts';
import { createThrowsTypeProcessor } from './scripts/eslint/throws-type-processor.ts';

const TS_FILES = ['**/*.{ts,mts,cts}'];
const ALL_FILES = ['**/*.{ts,mts,cts,js,mjs,cjs}'];

// Fuera del alcance: las pruebas (sus nombres y comentarios no son documentación, NC-015.9) y los modelos de tla-ts
// (FR-043: su propio estilo y su README). Los .ts de la raíz (vitest.config.ts, playwright.config.ts) sí entran, como
// los .js de la raíz.
const DOCS_IGNORES = ['tests/', 'src/**/*.spec.ts', 'src/backend/tla-tsTest/'];

const REQUIRE = {
  FunctionDeclaration: true,
  FunctionExpression: true,
  ArrowFunctionExpression: true,
  MethodDefinition: true,
  ClassDeclaration: true,
  ClassExpression: true,
};

// Lo que el plugin no ve con `require`: los métodos abstractos (el estándar dice «todo método») y una flecha o una
// expresión de función con nombre envuelta en un `as` o un `satisfies`, que no cambian el valor.
const NAMED_HOLDER = ':matches(VariableDeclarator, PropertyDefinition, Property, AssignmentExpression)';
const WRAPPED_FUNCTION = `${NAMED_HOLDER} > :matches(TSAsExpression, TSSatisfiesExpression) > :function`;
const EXTRA_CONTEXTS = ['TSAbstractMethodDefinition', WRAPPED_FUNCTION];

// El estándar pide documentar también los constructores sin parámetros y las funciones vacías: el plugin los exime
// por defecto.
const REQUIRE_JSDOC = {
  publicOnly: false,
  require: REQUIRE,
  contexts: EXTRA_CONTEXTS,
  checkConstructors: true,
  checkGetters: true,
  checkSetters: true,
  exemptEmptyConstructors: false,
  exemptEmptyFunctions: false,
};

// Etiquetas de TSDoc que eslint-plugin-jsdoc no conoce. La sintaxis completa la revisa tsdoc/syntax.
const TSDOC_TAGS = [
  'remarks',
  'privateRemarks',
  'typeParam',
  'defaultValue',
  'packageDocumentation',
  'label',
  'virtual',
];

// `{@inheritDoc Puerto.metodo}` copia el contrato entero (TSDoc): ese bloque no repite parámetros, retorno ni errores.
// Las reglas de etiquetas se aplican a las mismas funciones que por defecto, más las abstractas, salvo a ese bloque.
const NOT_INHERITED = 'JsdocBlock:not(:has(JsdocInlineTag[tag="inheritDoc"]))';
const FUNCTIONS = [
  'ArrowFunctionExpression',
  'FunctionDeclaration',
  'FunctionExpression',
  'TSDeclareFunction',
  'TSEmptyBodyFunctionExpression',
];
const CONTRACT_CONTEXTS = FUNCTIONS.map((context) => ({ context, comment: NOT_INHERITED }));
const CONTRACT = { contexts: CONTRACT_CONTEXTS };

// TSDoc no admite nombres con punto (`@param options.limit`): un parámetro desestructurado se documenta por su raíz.
// Un setter recibe su valor como parámetro y lo documenta como cualquier otro.
const PARAMS = { ...CONTRACT, checkDestructured: false, checkSetters: true };

// Una etiqueta suelta (`@override`, `@implements`, `@ignore`) no reemplaza la documentación: el contrato heredado se
// escribe con `{@inheritDoc}`.
// `@virtual` es el modificador de TSDoc («se puede sobrescribir»), no el sinónimo de `@abstract` de JSDoc, y
// `@typeParam` es la etiqueta de TSDoc para un parámetro de tipo: el plugin preferiría `@template`, que es de JSDoc y
// tsdoc/syntax rechaza.
const JSDOC_SETTINGS = {
  mode: 'typescript',
  tagNamePreference: { virtual: 'virtual', typeParam: 'typeParam' },
  overrideReplacesDocs: false,
  implementsReplacesDocs: false,
  augmentsExtendsReplacesDocs: false,
  ignoreReplacesDocs: false,
};

const DOC_RULES = {
  'jsdoc/require-jsdoc': ['error', REQUIRE_JSDOC],
  'jsdoc/require-description': 'error',
  'jsdoc/require-param': ['error', PARAMS],
  'jsdoc/require-param-description': 'error',
  'jsdoc/require-param-name': 'error',
  'jsdoc/check-param-names': ['error', { checkDestructured: false }],
  'jsdoc/require-returns': ['error', CONTRACT],
  'jsdoc/require-returns-description': 'error',
  // Decorada para que también revise las funciones async (scripts/eslint/async-throws.ts).
  'jsdoc/require-throws': ['error', CONTRACT],
  // Un generador documenta lo que produce con @yields; tsdoc.json la define para tsdoc/syntax.
  'jsdoc/require-yields': ['error', CONTRACT],
  'jsdoc/check-tag-names': ['error', { definedTags: TSDOC_TAGS }],
  'tsdoc/syntax': 'error',
};

// `check:docs` corre con --no-inline-config: ESLint no lee las directivas del código, así que ningún comentario apaga
// estas reglas y tampoco hace falta registrar los plugins de `lint` cuyas reglas nombran. Una excepción va en este
// archivo, con su motivo, y pasa por la revisión. En `lint` una directiva que nombra una regla de jsdoc o de tsdoc
// falla, porque ahí esos plugins no están: tampoco por ese lado se apaga.
export default defineConfig([
  globalIgnores([...BASE_IGNORES, ...DOCS_IGNORES]),
  tseslint.configs.base,
  {
    files: ALL_FILES,
    plugins: { jsdoc: withAsyncThrows(jsdoc), tsdoc },
    processor: createThrowsTypeProcessor(),
    settings: { jsdoc: JSDOC_SETTINGS },
    rules: DOC_RULES,
  },
  { files: TS_FILES, rules: { 'jsdoc/no-types': 'error' } },
]);
