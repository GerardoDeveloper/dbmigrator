// Escritor JSON de los logs (001 FR-018, §13): escapa como `\uXXXX` DEL, los C1 y todas las marcas bidi, de modo que
// la línea siga siendo JSON con el mismo valor; deja igual el resto del texto no ASCII. Reloj falso.
import { describe, expect, it } from 'vitest';

import { PinoLogWriter } from '@infrastructure/logging/PinoLogWriter';

import { FakeClock } from '../../../support/clock.ts';

function write(table: string): string {
  const lines: string[] = [];
  const writer = new PinoLogWriter({
    process: 'core',
    clock: new FakeClock(0),
    level: 'info',
    main: { write: (line) => lines.push(line) },
  });
  writer.write({ level: 'info', msg: 'm', fields: { table }, also: undefined });
  return lines.join('');
}

describe('PinoLogWriter control escaping', () => {
  it.each([
    ['DEL', '\u007f', '\\u007f'],
    ['C1 NEL', '\u0085', '\\u0085'],
    ['arabic letter mark', '\u061c', '\\u061c'],
    ['left-to-right mark', '\u200e', '\\u200e'],
    ['right-to-left mark', '\u200f', '\\u200f'],
    ['pop directional isolate', '\u2069', '\\u2069'],
  ])('writes %s as a JSON escape and reads back the same value', (_name, char, escaped) => {
    const line = write(`a${char}b`);

    expect(line).toContain(`a${escaped}b`);
    expect(line).not.toContain(char);
    expect(JSON.parse(line)).toMatchObject({ table: `a${char}b` });
  });

  it('leaves other non-ASCII text as it is', () => {
    const line = write('café 👍 נתונים');

    expect(line).toContain('café 👍 נתונים');
  });
});
