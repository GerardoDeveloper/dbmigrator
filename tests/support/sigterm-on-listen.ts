// Precarga de prueba (001 T043, §26.6): apenas el proceso engancha su manejador de SIGTERM, se manda la señal a sí mismo.
// Así la señal llega de forma determinista durante el arranque de `core` (mientras carga el resto de la app), sin
// depender de cuánto tarda en arrancar. Corre también en `engine` (hereda el `--import`), que no engancha SIGTERM. No
// entra en el producto.
const on = process.on.bind(process);
let sent = false;
process.on = ((event: string | symbol, listener: (...args: unknown[]) => void) => {
  const result = on(event, listener);
  if (event === 'SIGTERM' && !sent) {
    sent = true;
    process.kill(process.pid, 'SIGTERM');
  }
  return result;
}) as typeof process.on;
