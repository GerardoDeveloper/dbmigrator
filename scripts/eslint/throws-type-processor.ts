// Procesador de ESLint para check:docs (011 T010). El estándar de documentación escribe el tipo del error entre llaves
// («@throws {SourceReadError} Si …»), y tsdoc/syntax lee esas llaves como una etiqueta en línea mal formada. Este
// procesador descarta solo esos dos avisos, en la posición exacta de las llaves que siguen a @throws; el resto de la
// sintaxis TSDoc se sigue revisando.
import type { Linter } from 'eslint';

// Un @throws seguido de un tipo entre llaves. Se busca en todo el texto: fuera de un comentario de documentación
// tsdoc/syntax no avisa nada, así que una coincidencia ahí no descarta ningún aviso.
const THROWS_TYPE = /@throws[ \t]*(\{[^{}]*\})/dgu;
// Los mismos cortes de línea que usa ESLint para numerar las líneas de los avisos.
const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/u;
const TYPE_MESSAGES: ReadonlySet<string> = new Set(['tsdoc-malformed-inline-tag', 'tsdoc-escape-right-brace']);
const TSDOC_RULE = 'tsdoc/syntax';

// Posiciones «línea:columna» (base 1, como en los avisos) de la llave que abre y la que cierra cada tipo de @throws.
// Complejidad: O(t) tiempo y O(l) memoria; t = largo del texto, l = líneas con @throws {…}.
function throwsTypeBraces(text: string): ReadonlySet<string> {
  const braces = new Set<string>();
  text.split(LINE_BREAK).forEach((line, index) => {
    for (const match of line.matchAll(THROWS_TYPE)) {
      const span = match.indices?.[1];
      if (span !== undefined) {
        braces.add(`${String(index + 1)}:${String(span[0] + 1)}`);
        braces.add(`${String(index + 1)}:${String(span[1])}`);
      }
    }
  });
  return braces;
}

// Un aviso de tsdoc/syntax sobre una de las llaves del tipo de un @throws.
function isThrowsType(message: Linter.LintMessage, braces: ReadonlySet<string>): boolean {
  const onBrace = braces.has(`${String(message.line)}:${String(message.column)}`);
  return message.ruleId === TSDOC_RULE && TYPE_MESSAGES.has(message.messageId ?? '') && onBrace;
}

// Crea el procesador. Guarda las posiciones de cada archivo entre preprocess y postprocess, y las suelta al terminar
// ese archivo, así el mapa no crece con la corrida.
export function createThrowsTypeProcessor(): Linter.Processor {
  const bracesByFile = new Map<string, ReadonlySet<string>>();
  return {
    meta: { name: 'throws-type' },
    supportsAutofix: true,
    preprocess(text, filename) {
      bracesByFile.set(filename, throwsTypeBraces(text));
      return [text];
    },
    postprocess(messages, filename) {
      const braces = bracesByFile.get(filename) ?? new Set<string>();
      bracesByFile.delete(filename);
      return messages.flat().filter((message) => !isThrowsType(message, braces));
    },
  };
}
