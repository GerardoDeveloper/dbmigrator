// Texto que dibuja la propiedad `content` de CSS (010 FR-003, NC-001.6): `content: 'Sin datos'` muestra ese texto en
// pantalla y el lector de pantalla lo lee, así que también sale del catálogo. Lo usa la regla `dbm/no-literal-text` en
// los `styles` en línea de un `@Component`. Límite: las hojas .css y .scss no pasan por ESLint, y el control de estilos
// (tests/unit/tooling/style-tokens.ts) solo mira tokens y permite cadenas en `content`. El CSS es texto plano: se lee con
// expresiones regulares, no con un parser (L-010).
import { hasLetters, type LiteralText } from './template-text.ts';

// Un comentario o una cadena de CSS, en el orden en que aparecen: así un «;» o un «}» dentro de una cadena no corta la
// declaración, y una comilla dentro de un comentario no abre una cadena.
const COMMENT_OR_STRING = /\/\*[\s\S]*?(?:\*\/|$)|'(?:[^'\\\n]|\\[\s\S])*'?|"(?:[^"\\\n]|\\[\s\S])*"?/gu;
// Escape de CSS: hasta seis dígitos hexadecimales con un blanco opcional, o cualquier otro carácter tal cual.
const ESCAPE = /\\(?:([0-9a-f]{1,6})[ \t\n]?|([\s\S]))/giu;
// Fin de una declaración o de un bloque.
const DECLARATION_END = /[{};]/u;
// Último punto de código válido; un escape mayor vale U+FFFD, como en CSS.
const MAX_CODE_POINT = 0x10_ff_ff;
const REPLACEMENT = '\uFFFD';
const HEX = 16;

/** Una cadena de CSS: dónde empieza (en la comilla) y su texto ya sin escapes. */
interface CssString {
  readonly offset: number;
  readonly text: string;
}

/**
 * Texto de una cadena de CSS sin comillas ni escapes (`'\2014'` es «—»).
 *
 * @param raw - La cadena con sus comillas (la de cierre puede faltar si el archivo termina antes).
 * @returns El texto que dibuja.
 */
function decodeString(raw: string): string {
  const inner = raw.slice(1, raw.length > 1 && raw.endsWith(raw.charAt(0)) ? -1 : undefined);
  return inner.replace(ESCAPE, (_escape, hex: string | undefined, char: string | undefined) => {
    if (hex === undefined) {
      return char === '\n' ? '' : (char ?? '');
    }
    const code = Number.parseInt(hex, HEX);
    return code === 0 || code > MAX_CODE_POINT ? REPLACEMENT : String.fromCodePoint(code);
  });
}

/**
 * Separa las cadenas del resto del CSS: devuelve el CSS con comentarios y cadenas tapados por blancos del mismo largo
 * (los inicios no cambian) y las cadenas aparte.
 *
 * @param css - Texto CSS.
 * @returns El CSS tapado y las cadenas en orden.
 * Complejidad: O(c); c = largo del texto.
 */
function maskStrings(css: string): { masked: string; strings: CssString[] } {
  const strings: CssString[] = [];
  const masked = css.replace(COMMENT_OR_STRING, (piece: string, offset: number) => {
    if (!piece.startsWith('/*')) {
      strings.push({ offset, text: decodeString(piece) });
    }
    return ' '.repeat(piece.length);
  });
  return { masked, strings };
}

/**
 * Dónde empieza el valor de una declaración `content`.
 *
 * @param piece - Declaración, con comentarios y cadenas tapados.
 * @returns El índice de sus «:» dentro de `piece`, o `undefined` si la declaración no es `content`.
 */
function contentColon(piece: string): number | undefined {
  const colon = piece.indexOf(':');
  return colon >= 0 && piece.slice(0, colon).trim().toLowerCase() === 'content' ? colon : undefined;
}

/**
 * Textos con letras que dibujan las declaraciones `content` de un texto CSS.
 *
 * @param css - Texto CSS.
 * @returns Cada cadena con letras de un `content`, con el inicio de su comilla en `css`.
 * Complejidad: O(c) en tiempo y memoria; c = largo del texto (las cadenas se recorren una vez, en orden).
 */
export function cssContentTexts(css: string): LiteralText[] {
  const { masked, strings } = maskStrings(css);
  const texts: LiteralText[] = [];
  let next = 0;
  let start = 0;
  for (const piece of masked.split(DECLARATION_END)) {
    const end = start + piece.length;
    const colon = contentColon(piece);
    for (let found = strings[next]; found !== undefined && found.offset < end; found = strings[next]) {
      if (colon !== undefined && found.offset > start + colon && hasLetters(found.text)) {
        texts.push(found);
      }
      next += 1;
    }
    start = end + 1;
  }
  return texts;
}
