// Privacidad del usuario (015 T026, FR-035): reconoce un email dentro de un User-Agent, de una cabecera HTTP o de una
// URL en texto plano. Lo usan la regla por línea (scripts, YAML, Dockerfile, Makefile) y la regla del árbol de TS y JS
// (privacy-rules.ts), que le pasa el texto ya decodificado de cada literal. Es un control contra descuidos: detecta
// literales, no datos armados en ejecución (limitación declarada de FR-035).

// Email: parte local, «@» y un dominio con al menos un punto y un sufijo de letras. «@2x.png» (imagen de densidad doble)
// y los paquetes con alcance («@angular/core») no coinciden.
const EMAIL = /[\w.%+-]+@(?!\d+x\.)[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*\.[a-z]{2,}/iu;
// Una URL con esquema: hasta el primer espacio, comilla o cierre que la corta en un script o en un literal.
const URL_PATTERN = /\b[a-z][\w+.-]*:\/\/[^\s'"`<>()[\]{}]+/giu;
// «User-Agent», «user_agent», «userAgent» y «--user-agent».
const USER_AGENT = /user[\s_-]?agent/iu;
// Cabecera en una línea de script: «-H»/«-A» de curl, «--header», un mapa «headers» o la cabecera «From:».
const HEADER = /(?:^|\s)-[HA](?=\s|['"])|--header\b|\bheaders?\b|\bFrom:\s/iu;
// «%40» es «@» codificado en una URL: se decodifica antes de buscar el email.
const ENCODED_AT = /%40/giu;

/**
 * Indica si un texto contiene un email.
 *
 * @param text - Texto a revisar, ya decodificado.
 * @returns `true` si hay al menos un email.
 *
 * Complejidad: O(c); c = caracteres del texto.
 */
export const hasEmail = (text: string): boolean => EMAIL.test(text);

/**
 * Indica si un texto menciona el User-Agent con cualquiera de sus grafías.
 *
 * @param text - Texto a revisar.
 * @returns `true` si aparece «user-agent», «user_agent», «userAgent» o «user agent».
 */
export const mentionsUserAgent = (text: string): boolean => USER_AGENT.test(text);

/**
 * Indica si alguna URL del texto lleva un email en su ruta, su consulta o su fragmento.
 *
 * @param text - Texto a revisar.
 * @returns `true` si una URL con esquema trae un email (también como «%40») después de su autoridad.
 *
 * Por qué: la autoridad («ssh://git@host») nombra una cuenta del servidor, no un dato del usuario; un email en la
 * consulta («?contacto=…») sí viaja al servicio. Complejidad: O(c); c = caracteres del texto.
 */
export function emailInUrl(text: string): boolean {
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = match[0];
    const afterScheme = url.indexOf('://') + '://'.length;
    const pathStart = url.slice(afterScheme).search(/[/?#]/u);
    if (pathStart !== -1 && hasEmail(url.slice(afterScheme + pathStart).replace(ENCODED_AT, '@'))) {
      return true;
    }
  }
  return false;
}

/**
 * Indica si una línea de un script o de un archivo de configuración manda un email en una petición: en un User-Agent,
 * en una cabecera o en una URL.
 *
 * @param line - Línea sin el salto final.
 * @returns `true` si la línea tiene un email y además un User-Agent o una cabecera, o si el email va dentro de una URL.
 *
 * Por qué: «Co-Authored-By: … <noreply@…>», el autor de una licencia o un `git config user.email` tienen un email pero
 * no arman una petición, así que no se marcan. Complejidad: O(c); c = caracteres de la línea.
 */
export function lineSendsEmail(line: string): boolean {
  if (!hasEmail(line.replace(ENCODED_AT, '@'))) {
    return false;
  }
  return mentionsUserAgent(line) || HEADER.test(line) || emailInUrl(line);
}
