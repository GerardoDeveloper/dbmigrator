/**
 * Convierte el cuerpo de un marco de Go en lineas de `COPY ... FROM STDIN`
 * (formato texto de PostgreSQL), que es lo que escribe `pg-copy-streams`.
 */

const TAG_NULL = 0;
const TAG_BYTES = 2;
const LEN_BYTES = 4;
const BACKSLASH = 0x5c;
const TAB = 0x09;
const LF = 0x0a;
const CR = 0x0d;
const NULL_TEXT = Buffer.from('\\N');
const BYTEA_PREFIX = Buffer.from('\\\\x');

/**
 * Indica si un byte necesita escape en COPY texto.
 *
 * @param b - Byte a revisar.
 * @returns `true` para barra invertida, tab, salto de linea y retorno de carro.
 */
function needsEscape(b: number): boolean {
  return b === BACKSLASH || b === TAB || b === LF || b === CR;
}

/**
 * Escribe `src` escapado para COPY texto en `out`.
 *
 * @param out - Destino con espacio suficiente (2x la longitud de `src`).
 * @param pos - Posicion de escritura.
 * @param src - Texto UTF-8 de la celda.
 * @returns La nueva posicion de escritura.
 * @remarks Camino rapido: si no hay bytes especiales copia en bloque.
 */
function writeEscaped(out: Buffer, pos: number, src: Buffer): number {
  let at = pos;
  for (let i = 0; i < src.length; i++) {
    const b = src[i] as number;
    if (!needsEscape(b)) {
      out[at++] = b;
      continue;
    }
    out[at++] = BACKSLASH;
    out[at++] = b === TAB ? 0x74 : b === LF ? 0x6e : b === CR ? 0x72 : BACKSLASH;
  }
  return at;
}

/**
 * Convierte un cuerpo de marco en un Buffer de lineas COPY texto.
 *
 * @param body - Cuerpo del marco: u32 filas y luego las celdas de cada fila.
 * @param columns - Cantidad de columnas de la tabla.
 * @returns Buffer con una linea por fila, listo para `copyStream.write`.
 * @throws {RangeError} Si el marco esta truncado o corrupto.
 * @remarks Los binarios salen como `\\x<hex>` (bytea hexadecimal). El tamano de
 *   salida se acota en el peor caso: cada byte puede duplicarse y cada binario triplicarse.
 */
export function frameToCopyText(body: Buffer, columns: number): Buffer {
  const rows = body.readUInt32LE(0);
  const out = Buffer.allocUnsafe(body.length * 2 + rows * (columns * 2 + 1) + 16);
  let at = 0;
  let pos = LEN_BYTES;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      if (c > 0) out[at++] = TAB;
      const tag = body[pos++] as number;
      if (tag === TAG_NULL) {
        at += NULL_TEXT.copy(out, at);
        continue;
      }
      const len = body.readUInt32LE(pos);
      pos += LEN_BYTES;
      const cell = body.subarray(pos, pos + len);
      pos += len;
      if (tag === TAG_BYTES) {
        at += BYTEA_PREFIX.copy(out, at);
        at += out.write(cell.toString('hex'), at, 'ascii');
      } else {
        at = writeEscaped(out, at, cell);
      }
    }
    out[at++] = LF;
  }
  return out.subarray(0, at);
}
