// Saneamiento de nombres de archivo (001 T060, FR-003, §3.3; 015 FR-042). Módulo genérico: no conoce la app ni mira la
// plataforma, así que el mismo texto da el mismo nombre en Linux y en Windows. Sanea un solo componente de ruta, no
// una ruta: `/` y `\` se reemplazan como cualquier otro carácter prohibido.
//
// Orden de las reglas (cada una deja intacto lo que garantizó la anterior, y por eso sanear dos veces da lo mismo):
//   0. Se toman a lo sumo las primeras `MAX_INPUT_UNITS` unidades UTF-16 (ver la constante).
//   1. NFC, para que el mismo nombre escrito compuesto o descompuesto dé los mismos bytes.
//   2. Cada punto de código prohibido, de control, bidi o sustituto suelto pasa a `_`, y se corta al llegar al límite
//      de bytes UTF-8 sin partir un carácter.
//   3. Se quitan los puntos y espacios finales, que Windows descarta.
//   4. Un nombre reservado de Windows recibe `_` delante (y vuelve a pasar por 2 y 3 por si ese byte lo pasa del límite).
//   5. Un nombre vacío (también `.` y `..`, que el paso 3 vacía) pasa a `_`.
// No promete unicidad: entradas distintas pueden dar el mismo nombre (`a<b` y `a>b`); quien necesita nombres únicos los
// distingue antes o después, por ejemplo con un sufijo.

/** Carácter que reemplaza a cada punto de código no admitido y que se antepone a un nombre reservado. */
export const FILE_NAME_REPLACEMENT = '_';

/**
 * Largo máximo del nombre saneado, en bytes UTF-8: el tope de un componente en ext4, APFS y NTFS (NTFS cuenta
 * unidades UTF-16, y un nombre nunca tiene más unidades UTF-16 que bytes UTF-8).
 */
export const MAX_FILE_NAME_BYTES = 255;

/**
 * Unidades UTF-16 de la entrada que llegan a NFC. Acota el costo: el reordenamiento canónico de una tira de marcas es
 * cuadrático en su largo, y la salida nunca pasa de `MAX_FILE_NAME_BYTES`.
 *
 * Por qué este tope: NFC puede agrandar (U+0958 pasa de 1 a 2 unidades) o achicar el texto. Al achicarlo, cada punto
 * de código de la salida viene de a lo sumo 4 de la entrada (el largo máximo de una descomposición canónica), es decir
 * de 8 unidades, y si es compuesto ocupa al menos 2 bytes; si no se compone, ocupa al menos un byte por unidad. Así
 * cada byte de la salida consume a lo sumo 4 unidades de la entrada (el `4`), y con el doble (el `2`) el corte de 255
 * bytes cae siempre dentro de lo normalizado, lejos del final: lo que queda afuera solo cambia el resultado si una misma
 * secuencia de marcas cruza las dos zonas, algo que un nombre real no tiene; por lo mismo, un par sustituto partido en
 * el tope queda fuera de la salida. Una salida tiene a lo sumo 255 unidades (nunca más unidades UTF-16 que bytes
 * UTF-8), menos que el tope, así que sanear dos veces no corta nada y da lo mismo.
 */
const MAX_INPUT_UNITS = MAX_FILE_NAME_BYTES * 2 * 4;

// Prohibidos en Windows (y `/` también en Linux) y controles de formato bidi que pueden disfrazar la extensión
// (Trojan Source, CVE-2021-42574): ALM, LRM, RLM, LRE, RLE, PDF, LRO, RLO, LRI, RLI, FSI y PDI.
const REPLACED_CODES: ReadonlySet<number> = new Set([
  0x22, 0x2a, 0x2f, 0x3a, 0x3c, 0x3e, 0x3f, 0x5c, 0x7c, 0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e,
  0x2066, 0x2067, 0x2068, 0x2069,
]);

// Controles C0, DEL y C1, y el rango de los sustitutos UTF-16 (un par válido llega como un solo punto de código).
const C0_LAST = 0x1f;
const DEL = 0x7f;
const C1_LAST = 0x9f;
const SURROGATE_FIRST = 0xd800;
const SURROGATE_LAST = 0xdfff;

// Topes de los puntos de código que UTF-8 escribe en 1, 2 y 3 bytes; los demás ocupan 4.
const ONE_BYTE_LAST = 0x7f;
const TWO_BYTES_LAST = 0x7ff;
const THREE_BYTES_LAST = 0xffff;
const FOUR_BYTES = 4;
// `FILE_NAME_REPLACEMENT` es ASCII.
const REPLACEMENT_BYTES = 1;

// Lo que Windows descarta al final de un nombre, y al final de la parte que compara con los nombres reservados.
const TRAILING_DROPPED: ReadonlySet<string> = new Set(['.', ' ']);
const SPACE: ReadonlySet<string> = new Set([' ']);

// Nombres de dispositivo de Windows: valen con cualquier extensión y en cualquier caja; Windows trata los
// superíndices ¹²³ como los dígitos 1 a 3.
const PORT_SUFFIXES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '¹', '²', '³'];
const RESERVED_STEMS: ReadonlySet<string> = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'CONIN$',
  'CONOUT$',
  ...PORT_SUFFIXES.flatMap((suffix) => [`COM${suffix}`, `LPT${suffix}`]),
]);
const LONGEST_RESERVED = 'CONOUT$'.length;

/**
 * Convierte un texto cualquiera en un nombre de archivo válido en Linux y en Windows.
 *
 * Complejidad: O(1) en tiempo y memoria respecto de n = unidades UTF-16 de `name`: solo se mira un prefijo de a lo
 * sumo `MAX_INPUT_UNITS` unidades, y NFC sobre él cuesta a lo sumo O(MAX_INPUT_UNITS²) (una tira de marcas que hay que
 * reordenar); el resto trabaja sobre a lo sumo `MAX_FILE_NAME_BYTES` puntos de código.
 *
 * @param name - Un solo componente de ruta, sin validar. Puede venir vacío o con cualquier punto de código.
 * @returns Un nombre no vacío, en NFC, de hasta `MAX_FILE_NAME_BYTES` bytes UTF-8, sin caracteres prohibidos, de
 * control, bidi ni sustitutos sueltos, sin punto ni espacio final y que no es un nombre reservado de Windows. Un
 * nombre que ya cumple todo eso vuelve igual, así que la función es idempotente. No es inyectiva.
 */
export function sanitizeFileName(name: string): string {
  const fitted = fit(name.slice(0, MAX_INPUT_UNITS).normalize('NFC'));
  const named = isReservedName(fitted) ? fit(FILE_NAME_REPLACEMENT + fitted) : fitted;
  return named === '' ? FILE_NAME_REPLACEMENT : named;
}

/**
 * Reemplaza los puntos de código no admitidos, corta en el límite de bytes y quita los puntos y espacios finales.
 *
 * Complejidad: O(min(n, MAX_FILE_NAME_BYTES)); n = unidades UTF-16 de `text`.
 *
 * @param text - Texto ya normalizado en NFC.
 * @returns El texto saneado; puede quedar vacío.
 */
function fit(text: string): string {
  let out = '';
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const kept = isReplaced(char, code) ? FILE_NAME_REPLACEMENT : char;
    bytes += kept === char ? utf8Bytes(code) : REPLACEMENT_BYTES;
    if (bytes > MAX_FILE_NAME_BYTES) break;
    out += kept;
  }
  return trimTrailing(out, TRAILING_DROPPED);
}

/**
 * Indica si un punto de código no puede ir en un nombre de archivo.
 *
 * @param char - El punto de código como texto: una o dos unidades UTF-16.
 * @param code - Su valor numérico.
 * @returns `true` para los prohibidos de Windows, los controles C0, DEL y C1, los bidi y los sustitutos sueltos.
 */
function isReplaced(char: string, code: number): boolean {
  if (code <= C0_LAST || (code >= DEL && code <= C1_LAST)) return true;
  if (char.length === 1 && code >= SURROGATE_FIRST && code <= SURROGATE_LAST) return true;
  return REPLACED_CODES.has(code);
}

/**
 * Bytes que ocupa un punto de código en UTF-8.
 *
 * @param code - Punto de código que no es un sustituto suelto.
 * @returns 1, 2, 3 o 4.
 */
function utf8Bytes(code: number): number {
  if (code <= ONE_BYTE_LAST) return 1;
  if (code <= TWO_BYTES_LAST) return 2;
  return code <= THREE_BYTES_LAST ? 3 : FOUR_BYTES;
}

/**
 * Quita del final las unidades que están en `dropped`.
 *
 * Complejidad: O(m); m = largo de `text`.
 *
 * @param text - Texto saneado.
 * @param dropped - Unidades UTF-16 que se quitan; todas ASCII, así que nunca parten un par sustituto.
 * @returns El texto sin esas unidades al final; con puntos y espacios, `.` y `..` quedan vacíos.
 */
function trimTrailing(text: string, dropped: ReadonlySet<string>): string {
  let end = text.length;
  while (end > 0 && dropped.has(text.charAt(end - 1))) end -= 1;
  return text.slice(0, end);
}

/**
 * Indica si Windows trata el nombre como un dispositivo: la parte antes del primer punto, sin espacios finales y sin
 * importar la caja, es uno de los nombres reservados.
 *
 * Complejidad: O(m); m = largo de `name`.
 *
 * @param name - Nombre ya saneado por `fit`.
 * @returns `true` si hay que anteponerle el reemplazo.
 */
function isReservedName(name: string): boolean {
  const dot = name.indexOf('.');
  const stem = trimTrailing(dot === -1 ? name : name.slice(0, dot), SPACE);
  return stem.length <= LONGEST_RESERVED && RESERVED_STEMS.has(stem.toUpperCase());
}
