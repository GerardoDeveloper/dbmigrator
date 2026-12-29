// Estados del Run (001 T013): contenido exacto contra 001 data-model.md §6.3 y NC-007.1 (22 estados, 7 terminales),
// sin duplicados, inmutables en tiempo de ejecución y cerrados a nivel de tipos.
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

  it('does not include the statuses that feature 016 adds later', () => {
    for (const status of ['scheduled', 'missed', 'SCHEDULE_INVALIDATED']) {
      expect(RUN_STATUSES).not.toContain(status);
    }
  });

  it('is frozen: pushing, replacing or removing a status throws', () => {
    expect(Object.isFrozen(RUN_STATUSES)).toBe(true);
    // Un `as` que le saca el readonly al tipo no alcanza: el arreglo está congelado.
    const mutable = RUN_STATUSES as unknown as string[];
    expect(() => mutable.push('scheduled')).toThrow(TypeError);
    expect(() => mutable.pop()).toThrow(TypeError);
    expect(Reflect.set(RUN_STATUSES, 0, 'renamed')).toBe(false);
    expect(RUN_STATUSES).toStrictEqual(SPEC_RUN_STATUSES);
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

  it('exposes the ReadonlySet iteration API with the same members', () => {
    const viaForEach: RunStatus[] = [];
    let receivedSet: ReadonlySet<RunStatus> | undefined;
    TERMINAL_STATUSES.forEach((value, value2, set) => {
      expect(value2).toBe(value);
      receivedSet = set;
      viaForEach.push(value);
    });

    expect(receivedSet).toBe(TERMINAL_STATUSES);
    expect(viaForEach).toStrictEqual([...TERMINAL_STATUSES]);
    expect([...TERMINAL_STATUSES.keys()]).toStrictEqual(viaForEach);
    expect([...TERMINAL_STATUSES.values()]).toStrictEqual(viaForEach);
    expect([...TERMINAL_STATUSES.entries()]).toStrictEqual(viaForEach.map((value) => [value, value]));
  });

  it('passes thisArg to the forEach callback', () => {
    const context = { calls: 0 };
    TERMINAL_STATUSES.forEach(function (this: typeof context) {
      this.calls += 1;
    }, context);

    expect(context.calls).toBe(SPEC_TERMINAL_STATUSES.length);
  });

  it('cannot be mutated at run time, not even through Set.prototype', () => {
    expect(Object.isFrozen(TERMINAL_STATUSES)).toBe(true);
    expect(TERMINAL_STATUSES).not.toBeInstanceOf(Set);
    // Un `as Set` no alcanza: no es un Set, así que los métodos de Set.prototype rechazan el receptor.
    const asSet = TERMINAL_STATUSES as Set<RunStatus>;
    expect(() => Set.prototype.add.call(asSet, 'running')).toThrow(TypeError);
    expect(() => Set.prototype.delete.call(asSet, 'failed')).toThrow(TypeError);
    expect(() => {
      Set.prototype.clear.call(asSet);
    }).toThrow(TypeError);
    expect(Reflect.set(TERMINAL_STATUSES, 'has', () => true)).toBe(false);
    expect(TERMINAL_STATUSES.has('running')).toBe(false);
    expect(TERMINAL_STATUSES.size).toBe(SPEC_TERMINAL_STATUSES.length);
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
    expectTypeOf(TERMINAL_STATUSES).not.toHaveProperty('add');
    expectTypeOf(RUN_STATUSES).not.toHaveProperty('push');
  });
});
