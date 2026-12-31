// Precarga de prueba (012 T002, FR-008): mide con el reloj monótono del propio sidecar cuánto pasa desde que leyó el
// último byte que le mandó el shell hasta que termina, y lo escribe en stderr al salir. Así la prueba del plazo de 2 s
// no cuenta lo que tarda el proceso de la prueba en enterarse ni en lanzar nada, que en un CI cargado varía mucho.
// Corre también en `engine` (hereda el `--import`): la línea lleva el pid para que la prueba lea solo la de `core`.
// No entra en el producto.
import { writeSync } from 'node:fs';

/** Prefijo de la línea que escribe esta precarga: `exit-clock <pid> <ms>`. */
export const EXIT_CLOCK = 'exit-clock';

let lastInput: number | undefined;
const stdin = process.stdin;
const read = stdin.read.bind(stdin);
// El iterador asíncrono del flujo lee con `read()`: lo último que devuelve con datos es el último byte que leyó core.
stdin.read = (size?: number): unknown => {
  const chunk: unknown = read(size);
  if (chunk !== null) lastInput = performance.now();
  return chunk;
};

process.on('exit', () => {
  // Sin entrada leída no hay plazo que medir; la prueba falla al no encontrar la línea.
  if (lastInput === undefined) return;
  // Síncrono: en `exit` ya no corre el bucle de eventos.
  writeSync(2, `${EXIT_CLOCK} ${String(process.pid)} ${String(performance.now() - lastInput)}\n`);
});
