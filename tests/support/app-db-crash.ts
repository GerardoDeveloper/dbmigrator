// Proceso de prueba que simula un corte de luz a mitad de una migración de la App DB (001 T042): abre la base con una
// migración que escribe muchas páginas y, antes de que termine la transacción, se mata con SIGKILL (ni `finally` ni
// el cierre de SQLite llegan a correr). Uso: node --import tests/support/sidecar-hooks.ts <este archivo> <ruta>.
// No entra en el producto.
import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';

// Filas y tamaño de cada una: suficientes para que la transacción derrame páginas al -wal antes del corte.
const ROWS = 2000;
const ROW_BYTES = 4096;

const path = process.argv[2];
if (path === undefined) throw new Error('usage: app-db-crash.ts <path>');
openAppDb({
  path,
  migrations: [
    ...FOUNDATION_MIGRATIONS,
    {
      version: 2,
      name: 'killed-midway',
      /**
       * Escribe filas hasta llenar varias páginas y se mata con SIGKILL antes del `COMMIT`.
       *
       * @param connection - Capacidad de la migración: una sentencia por llamada.
       * @returns `undefined`; el proceso no llega a volver, muere antes.
       * @throws {Error} Si una sentencia falla antes del corte.
       */
      up: (connection) => {
        connection.exec('CREATE TABLE doomed (b BLOB)');
        const insert = connection.prepare('INSERT INTO doomed VALUES (?)');
        for (let row = 0; row < ROWS; row += 1) insert.run(Buffer.alloc(ROW_BYTES, row % 256));
        process.kill(process.pid, 'SIGKILL');
      },
    },
  ],
});
