// Procesador de ESLint para check:docs (011 T010). El estándar de documentación escribe el tipo del error entre llaves
// («@throws {SourceReadError} Si …»), y tsdoc/syntax lee esas llaves como una etiqueta en línea mal formada. Este
// procesador descarta solo esos dos avisos, en la posición exacta de las llaves que siguen a @throws; el resto de la
// sintaxis TSDoc se sigue revisando.
import type { Linter } from 'eslint';

// Un @throws seguido de un tipo entre llaves, en una sola línea. Se busca en todo el texto: fuera de un comentario de
// documentación tsdoc/syntax no avisa nada, así que una coincidencia ahí no descarta ningún aviso.
const THROWS_TYPE = /@throws[ \t]*(\{[^{}\r\n\u2028\u2029]*\})/dgu;
// Los mismos cortes de línea que usa ESLint para numerar las líneas de los avisos: \n, \r, \r\n (uno solo), U+2028 y
// U+2029.
const LINE_BREAKS: ReadonlySet<string> = new Set(['\n', '\r', '\u2028', '\u2029']);
const TYPE_MESSAGES: ReadonlySet<string> = new Set(['tsdoc-malformed-inline-tag', 'tsdoc-escape-right-brace']);
const TSDOC_RULE = 'tsdoc/syntax';

/**
 * Posición de la búsqueda de `throwsTypeBraces`. `line` es la línea actual (base 1), `lineStart` el índice UTF-16 de su
 * primer carácter y `scanned` el índice hasta el que ya se contaron sus cortes.
 *
 * Por qué: las coincidencias salen en orden de texto, así que basta con avanzar. No hace falta partir el archivo en
 * líneas para convertir cada posición.
 */
interface Cursor {
  line: number;
  lineStart: number;
  scanned: number;
}

/**
 * Busca las llaves de cada `@throws {Tipo}` del texto y devuelve sus posiciones.
 *
 * @param text - Contenido completo del archivo, tal como lo recibe el procesador.
 * @returns Posiciones «línea:columna» (base 1, como en los avisos) de la llave que abre y de la que cierra cada tipo.
 *
 * Por qué: tsdoc/syntax toma esas llaves por una etiqueta en línea mal formada. Solo se descartan los avisos que caen
 * exactamente sobre ellas, así que el resto de la sintaxis TSDoc se sigue revisando. Las líneas no se materializan:
 * las coincidencias salen en orden y un cursor cuenta los cortes de línea hasta cada una.
 * Complejidad: O(t) tiempo y O(m) memoria; t = largo del texto, m = `@throws` con tipo entre llaves.
 */
function throwsTypeBraces(text: string): ReadonlySet<string> {
  const braces = new Set<string>();
  const cursor: Cursor = { line: 1, lineStart: 0, scanned: 0 };
  for (const match of text.matchAll(THROWS_TYPE)) {
    const span = match.indices?.[1];
    if (span !== undefined) {
      advanceTo(text, span[0], cursor);
      braces.add(`${String(cursor.line)}:${String(span[0] - cursor.lineStart + 1)}`);
      braces.add(`${String(cursor.line)}:${String(span[1] - cursor.lineStart)}`);
    }
  }
  return braces;
}

/**
 * Avanza el cursor hasta una posición, contando los cortes de línea que hay en el medio.
 *
 * @param text - Texto completo del archivo.
 * @param offset - Posición (índice UTF-16) hasta la que se cuentan cortes. No puede ser menor que `cursor.scanned`: el
 * cursor no retrocede.
 * @param cursor - Cursor de la búsqueda. Se modifica en el lugar.
 *
 * Por qué: un CR seguido de LF cuenta como un corte solo en el LF, y esa mirada hacia adelante no depende del punto
 * donde se corta la búsqueda. Por eso no hace falta una llamada alineada con los cortes.
 * Efectos: modifica `cursor`. Cada carácter se lee una sola vez en toda la búsqueda.
 * Complejidad: O(offset − cursor.scanned) por llamada; O(t) sumado sobre la búsqueda.
 */
function advanceTo(text: string, offset: number, cursor: Cursor): void {
  for (let index = cursor.scanned; index < offset; index++) {
    const char = text.charAt(index);
    // Un \r seguido de \n es un solo corte: se cuenta en el \n.
    if (LINE_BREAKS.has(char) && !(char === '\r' && text.charAt(index + 1) === '\n')) {
      cursor.line += 1;
      cursor.lineStart = index + 1;
    }
  }
  cursor.scanned = offset;
}

/**
 * Indica si un aviso de `tsdoc/syntax` cae sobre una llave del tipo de un `@throws`.
 *
 * @param message - Aviso de ESLint, con su regla, su identificador de mensaje, su línea y su columna.
 * @param braces - Posiciones de las llaves de `@throws` del archivo, tal como las devuelve `throwsTypeBraces`.
 * @returns `true` si el aviso es de `tsdoc/syntax`, es de llave malformada o escapada, y su posición está en `braces`.
 *
 * Por qué: el aviso tiene que coincidir en regla, mensaje y posición. Así un aviso ajeno en la misma línea sigue
 * saliendo.
 * Complejidad: O(1) por aviso: una búsqueda en el conjunto de posiciones.
 */
function isThrowsType(message: Linter.LintMessage, braces: ReadonlySet<string>): boolean {
  const onBrace = braces.has(`${String(message.line)}:${String(message.column)}`);
  return message.ruleId === TSDOC_RULE && TYPE_MESSAGES.has(message.messageId ?? '') && onBrace;
}

/**
 * Crea el procesador de ESLint que descarta los avisos de `tsdoc/syntax` sobre las llaves de `@throws {Tipo}`.
 *
 * @returns Procesador con `preprocess` y `postprocess`. Cada llamada crea su propio mapa de posiciones.
 *
 * Efectos: guarda las posiciones de cada archivo entre `preprocess` y `postprocess`, y las suelta al terminar ese
 * archivo, así el mapa no crece con la corrida.
 * Por qué: el estándar escribe el tipo del error entre llaves, y TSDoc no tiene una etiqueta para eso. El procesador
 * lo acepta sin apagar `tsdoc/syntax` en el resto del archivo.
 */
export function createThrowsTypeProcessor(): Linter.Processor {
  const bracesByFile = new Map<string, ReadonlySet<string>>();
  return {
    meta: { name: 'throws-type' },
    supportsAutofix: true,
    /**
     * Guarda las posiciones de las llaves de `@throws` del archivo antes de que ESLint lo analice.
     *
     * @param text - Contenido completo del archivo.
     * @param filename - Ruta del archivo, clave del mapa.
     * @returns El mismo texto como único bloque: el procesador no cambia el código que ESLint analiza.
     */
    preprocess(text, filename) {
      bracesByFile.set(filename, throwsTypeBraces(text));
      return [text];
    },
    /**
     * Descarta los avisos que caen sobre las llaves de `@throws` del archivo y suelta sus posiciones.
     *
     * @param messages - Avisos de ESLint del archivo, agrupados por bloque como los entrega ESLint.
     * @param filename - Ruta del archivo, para encontrar sus posiciones.
     * @returns Los avisos que quedan, en una sola lista.
     *
     * Efectos: borra la entrada del archivo en el mapa.
     */
    postprocess(messages, filename) {
      const braces = bracesByFile.get(filename) ?? new Set<string>();
      bracesByFile.delete(filename);
      return messages.flat().filter((message) => !isThrowsType(message, braces));
    },
  };
}
