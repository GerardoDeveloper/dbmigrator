// Puerto Logger (001 T011, logging.md §13): los campos que aporta quien registra son exactamente los estándar de §13,
// menos los que pone el adaptador (ts, level, process, msg), y no hay un objeto libre por donde pase un secreto.
import { describe, expectTypeOf, it } from 'vitest';

import type { LogFields, Logger } from '@application/ports/Logger';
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

describe('Logger', () => {
  it('offers the four levels with a fixed message and optional fields', () => {
    expectTypeOf<Logger['debug']>().toEqualTypeOf<(msg: string, fields?: LogFields) => void>();
    expectTypeOf<Logger['info']>().toEqualTypeOf<(msg: string, fields?: LogFields) => void>();
    expectTypeOf<Logger['warn']>().toEqualTypeOf<(msg: string, fields?: LogFields) => void>();
    expectTypeOf<Logger['error']>().toEqualTypeOf<(msg: string, fields?: LogFields) => void>();
  });
});
