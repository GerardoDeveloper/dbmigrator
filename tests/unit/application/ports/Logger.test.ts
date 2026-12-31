// Puerto Logger (001 T011, logging.md §13): los campos que aporta quien registra son exactamente los estándar de §13,
// menos los que pone el adaptador (ts, level, process, msg), y no hay un objeto libre por donde pase un secreto.
import { describe, expect, expectTypeOf, it } from 'vitest';

import type { ExactLogFields, LogFields, Logger } from '@application/ports/Logger';
import type { ChunkId, RunId } from '@domain/value-objects/Identifier';

describe('LogFields', () => {
  it('has exactly the caller fields of §13', () => {
    expectTypeOf<keyof LogFields>().toEqualTypeOf<
      'runId' | 'phase' | 'table' | 'chunkId' | 'durationMs' | 'rows' | 'correlationId'
    >();
  });

  it('types identifiers with their brands and row counts as bigint', () => {
    expectTypeOf<LogFields['runId']>().toEqualTypeOf<RunId | undefined>();
    expectTypeOf<LogFields['chunkId']>().toEqualTypeOf<ChunkId | undefined>();
    expectTypeOf<LogFields['rows']>().toEqualTypeOf<bigint | undefined>();
  });

  it('rejects free-form context', () => {
    // @ts-expect-error: un campo fuera de §13, como una configuración de conexión, no compila.
    const fields: LogFields = { connection: 'db://user:secret@host/app' };
    expectTypeOf(fields).toEqualTypeOf<LogFields>();
  });
});

/** Firma esperada de cada nivel: mensaje fijo, campos opcionales y un `this` que solo existe si los campos son exactos. */
type LogMethod = <F extends LogFields = LogFields>(
  this: [F extends unknown ? Exclude<keyof F, keyof LogFields> : never] extends [never] ? unknown : never,
  msg: string,
  fields?: F,
) => void;

/** Doble que implementa el puerto sin hacer nada: solo importa que compile. */
const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/** Un doble con forma de adaptador (clase sin `this` declarado) que recibe los parámetros también implementa el puerto. */
class RecordingLogger implements Logger {
  readonly lines: string[] = [];

  debug(msg: string, fields?: LogFields): void {
    this.lines.push(`${msg}:${String(fields?.table)}`);
  }

  info(msg: string, fields?: LogFields): void {
    this.lines.push(`${msg}:${String(fields?.table)}`);
  }

  warn(msg: string, fields?: LogFields): void {
    this.lines.push(`${msg}:${String(fields?.table)}`);
  }

  error(msg: string, fields?: LogFields): void {
    this.lines.push(`${msg}:${String(fields?.table)}`);
  }
}

describe('Logger', () => {
  it('offers the four levels with a fixed message and optional exact fields', () => {
    expectTypeOf<Logger['debug']>().toEqualTypeOf<LogMethod>();
    expectTypeOf<Logger['info']>().toEqualTypeOf<LogMethod>();
    expectTypeOf<Logger['warn']>().toEqualTypeOf<LogMethod>();
    expectTypeOf<Logger['error']>().toEqualTypeOf<LogMethod>();
  });

  it('stays comfortable for callers that respect §13', () => {
    const runId = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as RunId;
    const exact = { runId, phase: 'load', rows: 10n };
    const partial: LogFields = { table: 'users' };
    silentLogger.debug('started');
    silentLogger.info('chunk loaded', { runId, durationMs: 12, rows: 3n });
    silentLogger.warn('slow chunk', exact);
    silentLogger.error('load failed', partial);
    expectTypeOf(exact).toExtend<LogFields>();
  });

  it('accepts a union whose branches all stay inside §13', () => {
    type TableOrRun = { readonly table: string } | { readonly table: string; readonly phase: string };
    const pick = (withPhase: boolean): TableOrRun =>
      withPhase ? { table: 'users', phase: 'load' } : { table: 'users' };
    const fields = pick(true);
    silentLogger.warn('slow chunk', fields);
    expectTypeOf<ExactLogFields<TableOrRun>>().toEqualTypeOf<TableOrRun>();
  });

  it('lets a class adapter that takes the parameters implement the port', () => {
    const recorder = new RecordingLogger();
    const logger: Logger = recorder;
    logger.info('chunk loaded', { table: 'users' });
    logger.error('load failed');
    expect(recorder.lines).toEqual(['chunk loaded:users', 'load failed:undefined']);
  });

  it('rejects a literal with a field outside §13', () => {
    // @ts-expect-error: un literal con una clave fuera de §13 no compila.
    silentLogger.info('connection opened', { table: 'users', password: 'hunter2' });
    expectTypeOf<ExactLogFields<{ table: string; password: string }>['password']>().toEqualTypeOf<never>();
  });

  it('rejects a union where only one branch carries a field outside §13', () => {
    type FieldsOrConnection = { readonly table: string } | { readonly table: string; readonly password: string };
    const pick = (withSecret: boolean): FieldsOrConnection =>
      withSecret ? { table: 'users', password: 'hunter2' } : { table: 'users' };
    const fields = pick(false);
    // @ts-expect-error: basta una rama con una clave fuera de §13 para que la unión no llegue al logger.
    silentLogger.info('connection opened', fields);
    expectTypeOf<ExactLogFields<FieldsOrConnection>>().toEqualTypeOf<never>();
  });

  it('rejects a variable with a field outside §13 that shares a standard one', () => {
    const connection = { table: 'users', connectionString: 'db://app:secret@host/app' };
    // @ts-expect-error: en una variable tampoco: la clave de más queda forzada a never.
    silentLogger.error('load failed', connection);
    expectTypeOf<ExactLogFields<typeof connection>['connectionString']>().toEqualTypeOf<never>();
  });
});
