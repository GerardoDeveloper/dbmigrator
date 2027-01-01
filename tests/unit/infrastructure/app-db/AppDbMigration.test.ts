// Lista de migraciones de la App DB (001 T042, §26.3): 1, 2, 3… sin huecos, repetidos ni desorden; la última versión
// es la máxima que soporta la app. Con propiedades (§16.2 técnica 10) sobre listas de versiones al azar.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { latestVersion, type AppDbMigration } from '@infrastructure/app-db/AppDbMigration';

import { PROPERTY_PARAMS } from '../../../support/property.ts';

const withVersions = (versions: readonly number[]): AppDbMigration[] =>
  versions.map((version) => ({ version, name: 'm', up: () => undefined }));

describe('latestVersion', () => {
  it('returns 0 for an empty list and the count for 1, 2, 3', () => {
    expect(latestVersion([])).toEqual({ ok: true, value: 0 });
    expect(latestVersion(withVersions([1, 2, 3]))).toEqual({ ok: true, value: 3 });
  });

  it.each([
    ['starts at 0', [0, 1], 0],
    ['has a gap', [1, 3], 1],
    ['repeats a version', [1, 1], 1],
    ['is out of order', [2, 1], 0],
    ['has a fractional version', [1, 1.5], 1],
    ['has NaN', [1, Number.NaN], 1],
  ])('rejects a list that %s, pointing at the first bad position', (_case, versions, index) => {
    expect(latestVersion(withVersions(versions))).toEqual({ ok: false, error: { code: 'invalid_migrations', index } });
  });

  it('accepts a list exactly when every position i holds version i + 1', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: -2, max: 12 }), { maxLength: 10 }), (versions) => {
        const contiguous = versions.every((version, index) => version === index + 1);
        expect(latestVersion(withVersions(versions)).ok).toBe(contiguous);
      }),
      PROPERTY_PARAMS,
    );
  });
});
