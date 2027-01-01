// Proceso de prueba que simula un corte de luz en la k-ésima llamada de la apertura de la App DB al sistema de archivos
// (001 T042, §26.1 paso 4): reemplaza las funciones de `node:fs` que dejan algo en disco, publica el cambio a los
// imports ESM con `syncBuiltinESMExports` y, al llegar a la llamada k, se mata con SIGKILL antes de ejecutarla.
// Termina con código 0 si la apertura hizo menos de k llamadas. No entra en el producto.
// Uso: node --import tests/support/sidecar-hooks.ts <este archivo> <ruta> <k>.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

const NAMES = ['openSync', 'closeSync', 'fsyncSync', 'renameSync', 'rmSync', 'chmodSync'] as const;

const [path, nth] = process.argv.slice(2);
if (path === undefined || nth === undefined) throw new Error('usage: app-db-kill-at-fs-call.ts <path> <k>');
const target = Number.parseInt(nth, 10);
let calls = 0;
const writable = fs as unknown as Record<string, (...args: unknown[]) => unknown>;
for (const name of NAMES) {
  const original = writable[name];
  if (original === undefined) throw new Error(`missing fs.${name}`);
  /**
   * Cuenta la llamada y, si es la k-ésima, se mata con SIGKILL antes de ejecutarla; si no, delega en la original.
   *
   * @param args - Argumentos de la función original, sin cambios.
   * @returns Lo que devuelve la función original.
   * @throws {Error} Lo que lance la función original.
   */
  writable[name] = (...args: unknown[]): unknown => {
    calls += 1;
    if (calls === target) process.kill(process.pid, 'SIGKILL');
    return original(...args);
  };
}
syncBuiltinESMExports();
const opened = openAppDb({
  path,
  migrations: [
    ...FOUNDATION_MIGRATIONS,
    {
      version: 2,
      name: 'table-2',
      /**
       * Crea una tabla sin datos: basta para que la migración tenga un paso que puede fallar.
       *
       * @param connection - Capacidad de la migración: una sentencia por llamada.
       * @returns `undefined`.
       * @throws {Error} Si la sentencia falla.
       */
      up: (connection) => {
        connection.exec('CREATE TABLE t2 (x)');
      },
    },
  ],
});
if (opened.ok) opened.value.connection.close();
process.exitCode = opened.ok ? 0 : 3;
