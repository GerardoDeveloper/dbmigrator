// Ataque al puerto Logger (001 T011, logging.md §13): LogFields promete ser un conjunto cerrado para que ningún
// llamador vuelque un objeto con un secreto. La prueba existente solo mira un literal, donde TypeScript chequea
// propiedades de más; acá el objeto llega en una variable, que es como lo pasaría un llamador real. Estas pruebas
// fallan en `npm run typecheck` (tsconfig.tooling.json), no en Vitest, porque los tipos se borran al correr.
// No se exige que la variable deje de extender `LogFields`: en TypeScript un objeto con claves de más siempre extiende
// una interfaz de claves opcionales con la que comparte una, así que ningún diseño lo cumple. Se exige el rechazo de
// la llamada (`@ts-expect-error`) y que `ExactLogFields` rechace la variable.
import { describe, expectTypeOf, it } from 'vitest';

import type { ExactLogFields, Logger } from '@application/ports/Logger';
import type { RunId } from '@domain/value-objects/Identifier';

/** Logger que no hace nada: solo importa si la llamada compila. */
const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

describe('LogFields (adversarial)', () => {
  it('rejects a non-literal object that shares one standard field and carries a secret', () => {
    const runId = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as RunId;
    // Un perfil de conexión con el runId al lado: comparte una clave con LogFields y por eso pasa el chequeo de
    // tipo débil (TS2559 solo salta cuando no hay ninguna clave en común).
    const connection = { runId, password: 'hunter2', host: 'db.internal' };
    // @ts-expect-error: un objeto con un campo fuera de §13 no puede llegar al logger, aunque venga en una variable.
    silentLogger.info('connection opened', connection);
    expectTypeOf(connection).not.toExtend<ExactLogFields<typeof connection>>();
  });

  it('rejects a driver error object that happens to have a `table` field', () => {
    const driverError = { table: 'users', connectionString: 'db://app:secret@host/app' };
    // @ts-expect-error: el error del driver con la cadena de conexión no puede pasar como campos de log.
    silentLogger.error('load failed', driverError);
    expectTypeOf(driverError).not.toExtend<ExactLogFields<typeof driverError>>();
  });

  it('rejects a union-typed value whose secret lives in only one branch', () => {
    // `keyof` de una unión da solo las claves comunes, así que una rama con `password` no deja clave de más que
    // forzar a `never`. Es el tipo que declara, por ejemplo, una función que devuelve el contexto o la conexión.
    type FieldsOrConnection = { readonly table: string } | { readonly table: string; readonly password: string };
    // Llega como retorno de función: una asignación directa estrecharía la unión a la rama del literal.
    const pick = (withSecret: boolean): FieldsOrConnection =>
      withSecret ? { table: 'users', password: 'hunter2' } : { table: 'users' };
    const fields = pick(true);
    // @ts-expect-error: una unión con una rama que lleva un secreto no puede llegar al logger.
    silentLogger.warn('slow chunk', fields);
    expectTypeOf(fields).not.toExtend<ExactLogFields<typeof fields>>();
  });
});
