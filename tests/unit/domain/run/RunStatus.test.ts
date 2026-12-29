// Estados del Run (001 T013): contenido exacto contra 001 data-model.md §6.3 y NC-007.1 (22 estados, 7 terminales),
// sin duplicados, de solo lectura y cerrados a nivel de tipos.
import { describe, expect, expectTypeOf, it } from 'vitest';

import { RUN_STATUSES, TERMINAL_STATUSES, type RunStatus } from '@domain/run/RunStatus';

// Copia literal de §6.3, en su orden. Sacar, agregar o renombrar un estado en la fuente pone roja esta prueba.
const SPEC_RUN_STATUSES = [
  'draft',
  'validated',
  'confirmed',
  'preflight',
  'ready_to_run',
  'running',
  'throttled',
  'paused',
  'cancelling',
  'cancelled',
  'validating',
  'completed',
  'completed_with_warnings',
  'failed',
  'commit_uncertain',
  'recovery_required',
  'resuming',
  'rollback_pending',
  'rolling_back',
  'rolled_back',
  'rollback_failed',
  'manual_intervention_required',
];

const SPEC_TERMINAL_STATUSES = [
  'cancelled',
  'completed',
  'completed_with_warnings',
  'failed',
  'rolled_back',
  'rollback_failed',
  'manual_intervention_required',
];

// Estados que NC-007.1 deja fuera de los terminales: tienen trabajo en curso o salen solos (supervisor, preflight).
const SPEC_NON_TERMINAL_EXAMPLES = ['running', 'paused', 'commit_uncertain', 'recovery_required', 'rollback_pending'];

describe('RUN_STATUSES', () => {
  it('holds exactly the 22 statuses of §6.3, in order', () => {
    expect(RUN_STATUSES).toStrictEqual(SPEC_RUN_STATUSES);
    expect(RUN_STATUSES).toHaveLength(22);
  });

  it('has no duplicates', () => {
    expect(new Set(RUN_STATUSES).size).toBe(RUN_STATUSES.length);
  });
});

describe('TERMINAL_STATUSES', () => {
  it('holds exactly the 7 terminal statuses of §6.3', () => {
    expect([...TERMINAL_STATUSES].sort()).toStrictEqual([...SPEC_TERMINAL_STATUSES].sort());
    expect(TERMINAL_STATUSES.size).toBe(SPEC_TERMINAL_STATUSES.length);
  });

  it('only contains statuses from RUN_STATUSES', () => {
    const all = new Set<string>(RUN_STATUSES);

    for (const status of TERMINAL_STATUSES) {
      expect(all.has(status)).toBe(true);
    }
  });

  it('answers has() for terminal and non-terminal statuses', () => {
    for (const status of SPEC_TERMINAL_STATUSES) {
      expect(TERMINAL_STATUSES.has(status as RunStatus)).toBe(true);
    }
    for (const status of SPEC_NON_TERMINAL_EXAMPLES) {
      expect(TERMINAL_STATUSES.has(status as RunStatus)).toBe(false);
    }
  });
});

describe('RunStatus type', () => {
  it('is the closed union of the 22 statuses', () => {
    expectTypeOf<RunStatus>().toEqualTypeOf<
      | 'draft'
      | 'validated'
      | 'confirmed'
      | 'preflight'
      | 'ready_to_run'
      | 'running'
      | 'throttled'
      | 'paused'
      | 'cancelling'
      | 'cancelled'
      | 'validating'
      | 'completed'
      | 'completed_with_warnings'
      | 'failed'
      | 'commit_uncertain'
      | 'recovery_required'
      | 'resuming'
      | 'rollback_pending'
      | 'rolling_back'
      | 'rolled_back'
      | 'rollback_failed'
      | 'manual_intervention_required'
    >();
  });

  it('rejects unknown statuses and plain strings at compile time', () => {
    expectTypeOf<'unknown_status'>().not.toExtend<RunStatus>();
    expectTypeOf<'scheduled'>().not.toExtend<RunStatus>();
    expectTypeOf<string>().not.toExtend<RunStatus>();
  });

  it('exposes read-only collections without mutators', () => {
    expectTypeOf(RUN_STATUSES).toExtend<readonly RunStatus[]>();
    expectTypeOf(TERMINAL_STATUSES).toEqualTypeOf<ReadonlySet<RunStatus>>();
    // La inmutabilidad la da el tipo (§6.3): ni el Set ni la tupla exponen mutadores.
    expectTypeOf(TERMINAL_STATUSES).not.toHaveProperty('add');
    expectTypeOf(TERMINAL_STATUSES).not.toHaveProperty('delete');
    expectTypeOf(TERMINAL_STATUSES).not.toHaveProperty('clear');
    expectTypeOf(RUN_STATUSES).not.toHaveProperty('push');
    expectTypeOf(RUN_STATUSES).not.toHaveProperty('pop');
    expectTypeOf(RUN_STATUSES).not.toHaveProperty('splice');
  });
});
