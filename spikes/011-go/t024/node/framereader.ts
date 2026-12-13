/**
 * Lector de marcos con prefijo de longitud (ver `internal/pump/frames.go`).
 *
 * Un marco es: u32 LE longitud del cuerpo | cuerpo, y el cuerpo empieza con
 * u32 LE cantidad de filas. Los trozos de `stdout` se acumulan SIN concatenar
 * hasta tener el marco completo: concatenar en cada trozo haria cuadratico el
 * costo con marcos de varios MB (LOBs).
 */

const LEN_BYTES = 4;

export class FrameReader {
  private chunks: Buffer[] = [];
  private total = 0;

  /**
   * Agrega un trozo recibido del hijo.
   *
   * @param chunk - Bytes nuevos de `stdout`.
   */
  push(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.total += chunk.length;
  }

  /**
   * Extrae el siguiente marco completo, si ya llego entero.
   *
   * @returns El cuerpo del marco (sin la longitud) o `null` si faltan bytes.
   * @remarks Memoria: retiene como maximo un marco (acotado por el lote de Go).
   */
  next(): Buffer | null {
    if (this.total < LEN_BYTES) return null;
    const bodyLen = this.peekLength();
    if (this.total < LEN_BYTES + bodyLen) return null;
    const all = this.take(LEN_BYTES + bodyLen);
    return all.subarray(LEN_BYTES);
  }

  /**
   * Lee la longitud del cuerpo sin consumir bytes.
   *
   * @returns Longitud del cuerpo del proximo marco.
   */
  private peekLength(): number {
    const first = this.chunks[0] as Buffer;
    if (first.length >= LEN_BYTES) return first.readUInt32LE(0);
    return Buffer.concat(this.chunks).readUInt32LE(0);
  }

  /**
   * Consume exactamente `n` bytes del frente de la cola.
   *
   * @param n - Cantidad de bytes; no puede superar lo acumulado.
   * @returns Un Buffer con esos bytes (sin copia si caen en un solo trozo).
   */
  private take(n: number): Buffer {
    const first = this.chunks[0] as Buffer;
    if (first.length >= n) {
      this.chunks[0] = first.subarray(n);
      if (this.chunks[0].length === 0) this.chunks.shift();
      this.total -= n;
      return first.subarray(0, n);
    }
    const all = Buffer.concat(this.chunks, this.total);
    this.chunks = all.length > n ? [all.subarray(n)] : [];
    this.total -= n;
    return all.subarray(0, n);
  }
}
