// Precarga de prueba (001 T043, §26.6, 012 FR-008, test-breaker): mide con el reloj monótono del propio `core` cuánto
// pasa desde el primer SIGTERM que recibe hasta que termina, y lo escribe en stderr al salir. Así la prueba del tope
// total del cierre por SIGTERM no cuenta lo que tarda el proceso de la prueba en enterarse, que en un CI cargado varía
// mucho. Solo actúa en `core` (`engine` la hereda con el `--import`, pero lleva `--parent-pid` y no se toca: engancharle
// SIGTERM le cambiaría el comportamiento). No entra en el producto.
import { writeSync } from 'node:fs';

// Prefijo de la línea que escribe esta precarga: `sigterm-clock <pid> <ms>`. No se exporta a propósito: importar este
// archivo desde una prueba le engancharía SIGTERM al proceso del corredor; la prueba repite el texto.
const SIGTERM_CLOCK = 'sigterm-clock';

if (!process.argv.some((arg) => arg.startsWith('--parent-pid='))) {
  let firstSignal: number | undefined;
  process.on('SIGTERM', () => {
    firstSignal ??= performance.now();
  });
  process.on('exit', () => {
    // Sin señal recibida no hay plazo que medir; la prueba falla al no encontrar la línea.
    if (firstSignal === undefined) return;
    // Síncrono: en `exit` ya no corre el bucle de eventos.
    writeSync(2, `${SIGTERM_CLOCK} ${String(process.pid)} ${String(performance.now() - firstSignal)}\n`);
  });
}
