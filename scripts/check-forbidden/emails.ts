// Privacidad del usuario (015 T026, FR-035): reconoce un email dentro de un User-Agent, de una cabecera HTTP o de una
// URL en texto plano. Lo usan la regla por línea (scripts, YAML, Dockerfile, Makefile, Rust, Python) y la regla del
// árbol de TS y JS (privacy-rules.ts), que le pasa el texto ya decodificado de cada literal. Es un control contra
// descuidos: detecta literales, no datos armados en ejecución (limitación declarada de FR-035).
//
// Diseño: se busca cada «@» con indexOf y se mira alrededor con el tope del RFC 5321 (64 caracteres de parte local,
// 255 de dominio), así cada «@» cuesta O(1) y el texto entero O(c); las URL se recorren una sola vez, de «://» al
// primer carácter que las corta. Sin expresiones regulares sin ancla sobre la línea, que eran O(c²).

// Topes de la parte local y del dominio (RFC 5321, 4.5.3.1.1 y 4.5.3.1.2).
const LOCAL_MAX = 64;
const DOMAIN_MAX = 255;
const LOCAL_CHAR = /^[\w.%+-]$/u;
const DOMAIN_CHAR = /^[a-z\d.-]$/iu;
const LABEL = /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/iu;
const TOP_LEVEL = /^[a-z]{2,}$/iu;
// «logo@2x.png»: imagen de densidad doble, no un email.
const DENSITY = /^\d+x$/iu;
const SCHEME_SEPARATOR = '://';
// Caracteres que cortan una URL en un script o en un literal.
const URL_STOP = /^[\s'"`<>()[\]{}]$/u;
const SCHEME_CHAR = /^[a-z\d+.-]$/iu;
const PATH_START = /[/?#]/u;
// «User-Agent», «user_agent», «userAgent» y «--user-agent».
const USER_AGENT = /user[\s_-]?agent/iu;
// Cabecera por nombre: «--header», un mapa «headers», «.header(» de Rust o la cabecera «From:».
const HEADER = /--header\b|\bheaders?\b|\bFrom:\s/iu;
// «-A» (User-Agent) y «-H» (cabecera) solo son de una petición en un cliente de descarga; en rsync, git o ssh son otra cosa.
const DOWNLOADER = /\b(?:curl|wget|aria2c)\b/u;
const CLIENT_FLAG = /(?:^|\s)-[AH](?=\s|['"])/u;
// «%40» es «@» codificado en una URL: se decodifica antes de buscar el email.
const ENCODED_AT = /%40/giu;
// Líneas que puede haber entre la que nombra la cabecera y la que trae el email: rustfmt parte «.header(», el nombre
// y el valor en tres líneas, y un diccionario de Python abre en una línea y sigue en las de abajo.
const REQUEST_WINDOW_LINES = 3;

/**
 * Devuelve dónde empieza la parte local que termina justo antes de una `@`, con el tope del RFC.
 *
 * @param text - Texto completo.
 * @param at - Posición de la `@`.
 * @returns La posición del primer carácter de la parte local; `at` si no hay ninguno.
 */
function localStart(text: string, at: number): number {
  let start = at;
  while (start > 0 && at - start < LOCAL_MAX && LOCAL_CHAR.test(text.charAt(start - 1))) {
    start -= 1;
  }
  return start;
}

/**
 * Devuelve dónde termina el dominio que empieza justo después de una `@`, con el tope del RFC.
 *
 * @param text - Texto completo.
 * @param at - Posición de la `@`.
 * @returns La posición siguiente al último carácter del dominio.
 */
function domainEnd(text: string, at: number): number {
  let end = at + 1;
  while (end < text.length && end - at <= DOMAIN_MAX && DOMAIN_CHAR.test(text.charAt(end))) {
    end += 1;
  }
  return end;
}

/**
 * Indica si un texto es un dominio de email: dos etiquetas o más, válidas, con un sufijo de letras.
 *
 * @param domain - Texto que sigue a la `@`; los puntos finales (fin de oración) se ignoran.
 * @returns `true` para «example.com»; `false` para «angular», «2x.png» o «a..b».
 */
function isDomain(domain: string): boolean {
  const labels = domain.replace(/\.+$/u, '').split('.');
  const last = labels.at(-1) ?? '';
  return (
    labels.length > 1 &&
    labels.every((label) => LABEL.test(label)) &&
    TOP_LEVEL.test(last) &&
    !DENSITY.test(labels[0] ?? '')
  );
}

/**
 * Indica si la `@` de una posición es la de un email del usuario.
 *
 * @param text - Texto completo, ya decodificado.
 * @param at - Posición de una `@`.
 * @returns `true` si hay parte local y dominio. `false` para una cuenta de un servidor: la que sigue a `://`
 * (`postgres://app@db…`) o la que deja un `:` justo después del dominio (`git@github.com:org/repo`, `deploy@host:/srv`).
 *
 * Complejidad: O(1); a lo sumo LOCAL_MAX + DOMAIN_MAX caracteres.
 */
function userEmailAt(text: string, at: number): boolean {
  const start = localStart(text, at);
  const end = domainEnd(text, at);
  if (start === at || text.charAt(end) === ':') {
    return false;
  }
  const afterScheme =
    start >= SCHEME_SEPARATOR.length && text.startsWith(SCHEME_SEPARATOR, start - SCHEME_SEPARATOR.length);
  return !afterScheme && isDomain(text.slice(at + 1, end));
}

/**
 * Indica si un texto contiene un email del usuario.
 *
 * @param text - Texto a revisar, ya decodificado.
 * @returns `true` si hay al menos uno; las cuentas de un servidor (ver `userEmailAt`) no cuentan.
 *
 * Complejidad: O(c); c = caracteres del texto (cada `@` mira un entorno acotado).
 */
export function hasEmail(text: string): boolean {
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    if (userEmailAt(text, at)) {
      return true;
    }
  }
  return false;
}

/**
 * Indica si un texto menciona el User-Agent con cualquiera de sus grafías.
 *
 * @param text - Texto a revisar.
 * @returns `true` si aparece «user-agent», «user_agent», «userAgent» o «user agent».
 */
export const mentionsUserAgent = (text: string): boolean => USER_AGENT.test(text);

/**
 * Devuelve dónde termina la URL que sigue a un «://».
 *
 * @param text - Texto completo.
 * @param from - Posición siguiente al «://».
 * @returns La posición del primer carácter que corta la URL, o el largo del texto.
 */
function urlEnd(text: string, from: number): number {
  let end = from;
  while (end < text.length && !URL_STOP.test(text.charAt(end))) {
    end += 1;
  }
  return end;
}

/**
 * Indica si alguna URL del texto lleva un email en su ruta, su consulta o su fragmento.
 *
 * @param text - Texto a revisar.
 * @returns `true` si una URL con esquema trae un email (también como «%40») después de su autoridad.
 *
 * Por qué: la autoridad (`ssh://git@host`) nombra una cuenta del servidor, no un dato del usuario; un email en la
 * consulta («?contacto=…») sí viaja al servicio. Complejidad: O(c); c = caracteres del texto (la búsqueda sigue
 * después del final de cada URL, así ningún carácter se recorre dos veces).
 */
export function emailInUrl(text: string): boolean {
  let sep = text.indexOf(SCHEME_SEPARATOR);
  while (sep !== -1) {
    const start = sep + SCHEME_SEPARATOR.length;
    const end = urlEnd(text, start);
    const url = text.slice(start, end);
    const pathStart = url.search(PATH_START);
    const hasScheme = sep > 0 && SCHEME_CHAR.test(text.charAt(sep - 1));
    if (hasScheme && pathStart !== -1 && hasEmail(url.slice(pathStart).replace(ENCODED_AT, '@'))) {
      return true;
    }
    sep = text.indexOf(SCHEME_SEPARATOR, end);
  }
  return false;
}

/**
 * Indica si una línea nombra una petición: un User-Agent, una cabecera, o «-A»/«-H» de curl, wget o aria2c.
 *
 * @param line - Línea sin el salto final.
 * @returns `true` si la línea arma o empieza a armar una cabecera.
 */
const namesRequest = (line: string): boolean =>
  mentionsUserAgent(line) || HEADER.test(line) || (DOWNLOADER.test(line) && CLIENT_FLAG.test(line));

/**
 * Indica si una línea con un email lo manda: por estar en una petición o dentro de una URL.
 *
 * @param line - Línea sin el salto final.
 * @param inRequest - `true` si la línea o una de las anteriores cercanas nombra una petición.
 * @returns `true` si la línea trae un email y está en una petición, o si el email va dentro de una URL.
 */
const sendsEmail = (line: string, inRequest: boolean): boolean =>
  hasEmail(line.replace(ENCODED_AT, '@')) && (inRequest || emailInUrl(line));

/**
 * Indica si una línea de un script o de un archivo de configuración manda un email en una petición: en un User-Agent,
 * en una cabecera o en una URL.
 *
 * @param line - Línea sin el salto final.
 * @returns `true` si la línea tiene un email y además un User-Agent o una cabecera, o si el email va dentro de una URL.
 *
 * Por qué: `Co-Authored-By: … <noreply@…>`, el autor de una licencia o un `git config user.email` tienen un email pero
 * no arman una petición, así que no se marcan. Complejidad: O(c); c = caracteres de la línea.
 */
export const lineSendsEmail = (line: string): boolean => sendsEmail(line, namesRequest(line));

/**
 * Crea un revisor de líneas consecutivas que recuerda la última línea que nombró una petición.
 *
 * @returns Una función que recibe cada línea y su número, en orden, y dice si esa línea manda un email: como
 * `lineSendsEmail`, pero también si la línea que nombró la petición está a lo sumo REQUEST_WINDOW_LINES líneas por
 * encima, o es esa misma línea. La ventana mira solo hacia abajo: un email anterior a la cabecera no entra.
 *
 * Por qué: rustfmt parte «.header("X-Contact", "…")» en varias líneas y un diccionario de cabeceras de Python va una
 * clave por línea. Una ventana corta los cubre sin un analizador por lenguaje. Complejidad: O(c) por línea; memoria
 * O(1) (solo el número de la última línea con petición).
 */
export function requestWindow(): (line: string, number: number) => boolean {
  let lastRequest = Number.NEGATIVE_INFINITY;
  return (line, number) => {
    if (namesRequest(line)) {
      lastRequest = number;
    }
    return sendsEmail(line, number - lastRequest <= REQUEST_WINDOW_LINES);
  };
}
