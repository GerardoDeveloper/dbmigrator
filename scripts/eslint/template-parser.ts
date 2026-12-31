// Parser de ESLint para las plantillas `.html` de Angular (010 FR-003, NC-001.6): devuelve un programa vacío para que
// ESLint acepte el archivo y la regla `dbm/no-literal-text` lea el texto con el parser de @angular/compiler. Ninguna
// otra regla tiene qué revisar en un programa vacío.

/** Posición de ESLint: línea desde 1 y columna desde 0. */
interface Position {
  readonly line: number;
  readonly column: number;
}

/** El programa vacío que ve ESLint por cada plantilla. */
interface EmptyProgram {
  readonly type: 'Program';
  readonly sourceType: 'module';
  readonly body: readonly [];
  readonly comments: readonly [];
  readonly tokens: readonly [];
  readonly range: readonly [number, number];
  readonly loc: { readonly start: Position; readonly end: Position };
}

/**
 * Arma el programa vacío que cubre todo el texto de la plantilla.
 *
 * @param text - Texto del archivo.
 * @returns El AST de ESLint, sin sentencias.
 * Complejidad: O(c); c = largo del texto.
 */
function parseForESLint(text: string): { ast: EmptyProgram } {
  const lines = text.split('\n');
  const end = { line: lines.length, column: (lines.at(-1) ?? '').length };
  const loc = { start: { line: 1, column: 0 }, end };
  return {
    ast: { type: 'Program', sourceType: 'module', body: [], comments: [], tokens: [], range: [0, text.length], loc },
  };
}

/** Parser de las plantillas `.html`, para `languageOptions.parser`. */
export const TEMPLATE_PARSER = { meta: { name: 'dbm-angular-template' }, parseForESLint };
