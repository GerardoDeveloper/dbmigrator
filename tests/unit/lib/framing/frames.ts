// Ayudas de las pruebas de lib/framing: armar tramas a mano, byte por byte, para no probar el módulo con él mismo.
import { FrameFormat } from '@lib/framing';

export const MAGIC = [0xff, 0x44, 0x42, 0x4d] as const;
export const MAX = 64;
export const format = new FrameFormat(MAGIC, MAX);

// Trama escrita a mano según el formato del README: marca, uint32 big-endian, carga.
export function frameBytes(payload: readonly number[], magic: readonly number[] = MAGIC): Uint8Array {
  const length = payload.length;
  // Desplazamientos del uint32 big-endian: byte más significativo primero.
  const prefix = [24, 16, 8, 0].map((shift) => (length >>> shift) & 0xff);
  return Uint8Array.from([...magic, ...prefix, ...payload]);
}

export function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export async function* chunksOf(bytes: Uint8Array, cuts: readonly number[]): AsyncGenerator<Uint8Array> {
  let start = 0;
  for (const cut of [...cuts].sort((a, b) => a - b)) {
    if (cut > start && cut < bytes.length) {
      yield await Promise.resolve(bytes.slice(start, cut));
      start = cut;
    }
  }
  if (start < bytes.length) yield await Promise.resolve(bytes.slice(start));
}
