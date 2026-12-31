// Pruebas adversariales del contrato IPC (001 T031, test-breaker): `z.toJSONSchema` descarta en silencio los
// `refine`/`superRefine`/`check`, así que el comando de Tauri generado aceptaría lo que core rechaza. Esta prueba
// recorre el mapa y falla si algún esquema trae una validación que JSON Schema no exporta.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { BigIntString, IPC_CONTRACT } from '@shared/contracts/ipc';

import { PROPERTY_PARAMS } from '../../../support/property';

/** Devuelve cuántos esquemas, de los que visita z.toJSONSchema, traen una validación `custom` que se pierde. */
function silentlyDroppedChecks(schema: z.ZodType, io: 'input' | 'output'): number {
  let dropped = 0;
  z.toJSONSchema(schema, {
    io,
    override: (ctx) => {
      const checks = (ctx.zodSchema._zod.def as { checks?: readonly z.core.$ZodCheck[] }).checks ?? [];
      dropped += checks.filter((check) => check._zod.def.check === 'custom').length;
    },
  });
  return dropped;
}

describe('IPC_CONTRACT adversarial', () => {
  it.each(Object.entries(IPC_CONTRACT))('%s carries no refine that JSON Schema drops', (_channel, entry) => {
    expect(silentlyDroppedChecks(entry.request, 'input')).toBe(0);
    expect(silentlyDroppedChecks(entry.response, 'output')).toBe(0);
  });

  it('detects a nested refine, superRefine and check (control)', () => {
    const nested = z.strictObject({
      a: z.string().refine((value) => value !== 'x'),
      b: z.array(z.number().superRefine(() => undefined)),
      c: z.strictObject({ d: z.string().check(() => undefined) }).optional(),
    });

    expect(silentlyDroppedChecks(nested, 'input')).toBe(3);
  });
});

describe('BigIntString adversarial', () => {
  it('is canonical: every accepted string equals BigInt(s).toString() (property)', async () => {
    await fc.assert(
      fc.property(fc.stringMatching(/^-?[0-9]{1,21}$/u), (text) => {
        return !BigIntString.safeParse(text).success || BigInt(text).toString() === text;
      }),
      PROPERTY_PARAMS,
    );
  });

  it.each(['1\n', '\n1', '1\u0000', '\uFEFF1', '1\u200B', '１', '−1', '-\u00301'])(
    'rejects the disguised %j',
    (value) => {
      expect(BigIntString.safeParse(value).success).toBe(false);
    },
  );

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -0, 1, null, undefined, { toString: () => '1' }, new String('1')])(
    'rejects the non-string %s',
    (value) => {
      expect(BigIntString.safeParse(value).success).toBe(false);
    },
  );
});
