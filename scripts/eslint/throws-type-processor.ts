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

/**
 * Busca las llaves de cada `@throws {Tipo}` del texto y devuelve sus posiciones.
 *
 * @param text - Contenido completo del archivo, tal como lo recibe el procesador.
 * @returns Posiciones «línea:columna» (base 1, como en los avisos) de la llave que abre y de la que cierra cada tipo.
 *
 * Por qué: tsdoc/syntax toma esas llaves por una etiqueta en línea mal formada. Solo se descartan los avisos que caen
 * exactamente sobre ellas, así que el resto de la sintaxis TSDoc se sigue revisando.
 * Complejidad: O(t) tiempo y O(m) memoria; t = largo del texto, m = `@throws` con tipo entre llaves.
 */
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
