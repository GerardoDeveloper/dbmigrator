// check:forbidden y los singletons globales en TypeScript (015 T029, FR-037): getInstance, un campo estático mutable o
// estado mutable de módulo fallan en el código de producto; lo legítimo pasa, con casos tomados del código real
// (mapas const de solo lectura, InjectionToken, inyectables con providedIn: 'root', cachés locales a una función) y la
// instancia única creada en el composition root e inyectada. Go, Java y Rust se suman con su primer manifiesto.
import { afterEach, describe, expect, it } from 'vitest';

import type { RuleId } from '../../../scripts/check-forbidden/rules.ts';
import { scanScript } from '../../../scripts/check-forbidden/script-scan.ts';
import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const RULE = 'global-singleton';
const PRODUCT = 'src/backend/infrastructure/clock/SystemClock.ts';

// Líneas en las que un archivo rompe la regla de singletons.
function singletonLines(text: string, path = PRODUCT): number[] {
  const lines: number[] = [];
  scanScript({ path, extension: '.ts', text, engines: undefined }, (rule: RuleId, line: number) => {
    if (rule === RULE) {
      lines.push(line);
    }
  });
  return lines;
}

afterEach(removeTrees);

describe('check:forbidden rejects global singletons in product code', () => {
  it.each([
    [
      'a classic getInstance',
      'export class Clock {\n  static getInstance(): Clock {\n    return new Clock();\n  }\n}\n',
      2,
    ],
    ['an exported getInstance function', 'export function getInstance(): number {\n  return 1;\n}\n', 1],
    ['a static mutable instance', 'export class Clock {\n  private static instance?: Clock;\n}\n', 2],
    ['a static counter', 'export class Ids {\n  static next = 0;\n}\n', 2],
    ['a static private field', 'export class Ids {\n  static #next = 0;\n}\n', 2],
    ['a static readonly cache', 'export class Cache {\n  static readonly byKey = new Map<string, number>();\n}\n', 2],
    ['a module let', 'let current: Clock | undefined;\nexport const clock = (): Clock | undefined => current;\n', 1],
    ['an exported module let', 'export let ready = false;\n', 1],
    ['a module var', 'var count = 0;\nexport { count };\n', 1],
    ['a module cache Map', 'const cache = new Map<string, number>();\nexport { cache };\n', 1],
    ['a module WeakMap', 'const owners = new WeakMap<object, string>();\nexport { owners };\n', 1],
    ['a module accumulator', 'const seen: string[] = [];\nexport { seen };\n', 1],
    ['a module empty object', 'const registry: Record<string, number> = {};\nexport { registry };\n', 1],
    ['a Map with satisfies', 'const m = new Map([[1, 2]]) satisfies Map<number, number>;\nexport { m };\n', 1],
    ['a module signal', "import { signal } from '@angular/core';\n\nexport const theme = signal('light');\n", 3],
    ['a module BehaviorSubject', 'export const events = new BehaviorSubject<number>(0);\n', 1],
    ['a let inside a namespace', 'export namespace State {\n  export let value = 0;\n}\n', 2],
  ])('reports %s', (_label, text, line) => {
    expect(singletonLines(text)).toEqual([line]);
  });

  it('reports getInstance also in the composition root', () => {
    const text = 'export const getInstance = (): number => 1;\nlet built = false;\nexport { built };\n';

    expect(singletonLines(text, 'src/backend/main/composition-root.ts')).toEqual([1]);
  });
});

describe('check:forbidden allows what is not shared mutable state', () => {
  it.each([
    ['a ReadonlyMap constant', "const PLATFORMS: ReadonlyMap<string, string> = new Map([['linux', 'linux']]);\n"],
    ['a ReadonlySet constant', "const NATIVE_KINDS: ReadonlySet<string> = new Set(['TypeError']);\n"],
    ['a Readonly record', "const KEYS: Readonly<Record<string, string>> = { a: 'b' };\n"],
    ['a readonly array type', 'const EMPTY: readonly string[] = [];\n'],
    ['a Map cast to ReadonlyMap', 'const M = new Map([[1, 2]]) as ReadonlyMap<number, number>;\n'],
    ['an as const list', "const LEVELS = ['a', 'b'] as const;\n"],
    ['a list with elements', "const STEPS = ['plan', 'run'];\n"],
    ['a plain constant', 'const MAX_LISTED = 1000;\n'],
    [
      'an InjectionToken',
      "import { InjectionToken } from '@angular/core';\n\n" +
        "export const SHORTCUTS = new InjectionToken<string[]>('shortcuts', { providedIn: 'root', factory: () => [] });\n",
    ],
    [
      "an Injectable with providedIn: 'root'",
      "@Injectable({ providedIn: 'root' })\nexport class TabShortcuts {\n  private readonly pending = new Map<string, number>();\n}\n",
    ],
    ['a static readonly constant', "export class Ids {\n  static readonly PREFIX = 'run-';\n}\n"],
    ['a static method', 'export class Ids {\n  static of(value: string): string {\n    return value;\n  }\n}\n'],
    [
      'a cache local to a function',
      'export function count(words: readonly string[]): number {\n  const seen = new Set<string>();\n' +
        '  let total = 0;\n  for (const word of words) {\n    if (!seen.has(word)) {\n      seen.add(word);\n' +
        '      total += 1;\n    }\n  }\n  return total;\n}\n',
    ],
    [
      'a for loop counter',
      'export const sum = (n: number): number => {\n  let s = 0;\n  for (let i = 0; i < n; i += 1) s += i;\n  return s;\n};\n',
    ],
    ['an ambient declaration', 'declare let __APP_VERSION__: string;\nexport const v = __APP_VERSION__;\n'],
    ['an instance field', 'export class Store {\n  private items = new Map<string, number>();\n}\n'],
  ])('allows %s', (_label, text) => {
    expect(singletonLines(text)).toEqual([]);
  });

  it.each([
    ['a test file', 'tests/unit/a.test.ts'],
    ['a component spec', 'src/frontend/app/app.spec.ts'],
    ['a tla-ts model', 'src/backend/tla-tsTest/lock.tla.ts'],
    ['a script', 'scripts/check-forbidden.ts'],
  ])('does not apply to %s', (_label, path) => {
    expect(singletonLines('let lines: string[] = [];\nexport { lines };\n', path)).toEqual([]);
  });

  const ROOT_STATE =
    'let clock: SystemClock | undefined;\nexport function compose(): App {\n  clock ??= new SystemClock();\n  return new App(clock);\n}\n';

  it.each(['src/backend/main/composition-root.ts', 'src/backend/engine-host/composition-root.ts'])(
    'allows the single instance created and kept in the composition root %s',
    (path) => {
      expect(singletonLines(ROOT_STATE, path)).toEqual([]);
    },
  );

  it('rejects module state in a file named composition-root outside main and engine-host', () => {
    expect(singletonLines(ROOT_STATE, 'src/backend/infrastructure/composition-root.ts')).toEqual([1]);
  });
});

describe('check:forbidden CLI applies the singleton rule', () => {
  it('fails with a getInstance fixture and passes with the injected instance', () => {
    const bad = runNode('scripts/check-forbidden.ts', [
      '--root',
      makeTree({ [PRODUCT]: 'export class C {\n  static getInstance(): C {\n    return new C();\n  }\n}\n' }),
    ]);
    const good = runNode('scripts/check-forbidden.ts', [
      '--root',
      makeTree({
        [PRODUCT]: 'export class C {\n  now(): number {\n    return 1;\n  }\n}\n',
        'src/backend/main/composition-root.ts':
          "import { C } from '../infrastructure/clock/SystemClock.ts';\n\nexport const compose = (): C => new C();\n",
      }),
    ]);

    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain(`${PRODUCT}:2: [${RULE}]`);
    expect(good.stderr).toBe('');
    expect(good.status).toBe(0);
  });
});
