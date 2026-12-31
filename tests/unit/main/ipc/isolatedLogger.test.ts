// Logger aislado del borde IPC (001 T031): reenvía cada aviso tal cual y se traga la falla del adaptador, que puede citar
// lo que recibió.
import { describe, expect, it } from 'vitest';

import type { Logger } from '@application/ports/Logger';
import { isolateLogger } from '@main/ipc/isolatedLogger';

import { RecordingLogger } from '../../../support/logger';

const SECRET = 'hunter2-S3cr3t!';
const LEVELS = ['debug', 'info', 'warn', 'error'] as const;

describe('isolateLogger', () => {
  it.each(LEVELS)('forwards %s with its message and fields', (level) => {
    const inner = new RecordingLogger();
    isolateLogger(inner)[level]('ipc test', { correlationId: 'r-1' });

    expect(inner.entries).toStrictEqual([{ level, msg: 'ipc test', fields: { correlationId: 'r-1' } }]);
  });

  it.each(LEVELS)('does not throw when %s of the adapter throws', (level) => {
    const throwing: Logger = {
      debug: () => {
        throw new Error(SECRET);
      },
      info: () => {
        throw new Error(SECRET);
      },
      warn: () => {
        throw new Error(SECRET);
      },
      error: () => {
        throw new Error(SECRET);
      },
    };

    expect(() => {
      isolateLogger(throwing)[level]('ipc test');
    }).not.toThrow();
  });

  it('does not throw when reading the level itself throws (hostile Proxy)', () => {
    const hostile = new Proxy({} as Logger, {
      get: () => {
        throw new Error(SECRET);
      },
    });

    expect(() => {
      isolateLogger(hostile).warn('ipc test');
    }).not.toThrow();
  });
});
