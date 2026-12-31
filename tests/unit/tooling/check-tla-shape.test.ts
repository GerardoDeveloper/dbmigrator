// Forma de los modelos de tla-ts (015 T034, FR-043): scripts/check-tla-shape.ts. Lista de lo permitido (L-020) leída
// con el parser (L-010), probada con lo que rechaza y con lo que permite (L-014): las formas que tla-ts 0.0.22
// interpreta (acciones, invariantes, vivacidad, @always, @constraint, @fair) y lo que saltearía en silencio. Sin correr
// tla: la regla se prueba con el parser solo, salvo un caso del comando entero.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { checkModelShape } from '../../../scripts/check-tla-shape/model-shape.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const STATE = "type W = 'a' | 'b';\nlet n: 0 | 1 = 0;\nconst step: Record<W, 0 | 1> = { a: 0, b: 0 };\n";
const ACTION = 'export const flip = (): void => {\n  n = n === 0 ? 1 : 0;\n};\n';
const INVARIANT = 'export const bounded = (): boolean => n <= 1;\n';

const problemsOf = (body: string): readonly string[] => checkModelShape('model.tla.ts', `${STATE}${body}`).problems;

afterAll(removeTrees);

describe('check-tla-shape accepts the forms tla-ts checks (FR-043)', () => {
  it.each(['invariant-violated', 'deadlock', 'unexpected-throw', 'invariant-holds'])(
    'accepts the fixture %s',
    (name) => {
      const path = join(REPO_ROOT, `src/backend/tla-tsTest/fixtures/${name}.tla.ts`);

      expect(checkModelShape(path, readFileSync(path, 'utf8')).problems).toEqual([]);
    },
  );

  it.each([
    ['an action and an invariant', `${ACTION}${INVARIANT}`],
    ['an action with a typed parameter', `export const tick = (w: W): void => {\n  step[w] = 1;\n};\n${INVARIANT}`],
    [
      'function declarations',
      'export function flip(): void {\n  n = 1;\n}\nexport function ok(): boolean {\n  return n <= 1;\n}\n',
    ],
    [
      'function expressions',
      'export const flip = function (): void {\n  n = 1;\n};\nexport const ok = function (): boolean {\n  return true;\n};\n',
    ],
    ['an action with @fair', `/** @fair */\n${ACTION}${INVARIANT}`],
    [
      'an action with @strongFair and a parameter',
      `/** @strongFair */\nexport const tick = (w: W): void => {\n  step[w] = 1;\n};\n${INVARIANT}`,
    ],
    ['@eventually as the only check', `${ACTION}/** @eventually */\nexport const done = (): boolean => n === 1;\n`],
    [
      '@eventually with a parameter (quantified)',
      `${ACTION}/** @eventually */\nexport const served = (w: W): boolean => step[w] === 1;\n`,
    ],
    [
      '@alwaysEventually and @eventuallyAlways',
      `${ACTION}/** @alwaysEventually */\nexport const a = (): boolean => n === 0;\n/** @eventuallyAlways */\nexport const b = (): boolean => n === 1;\n`,
    ],
    [
      '@leadsTo with a parameter',
      `${ACTION}const served = (w: W): boolean => step[w] === 1;\n/** @leadsTo served */\nexport const asked = (w: W): boolean => step[w] === 0;\n`,
    ],
    [
      '@always with the state before the step',
      `${ACTION}/** @always */\nexport const monotone = (before: { n: 0 | 1 }): boolean => n >= before.n;\n`,
    ],
    [
      '@constraint next to an invariant',
      `${ACTION}${INVARIANT}/** @constraint */\nexport const small = (): boolean => n < 2;\n`,
    ],
    [
      'TSDoc that names the FR',
      `${ACTION}/**\n * Nunca pasa de 1 (FR-043).\n *\n * @returns Si se cumple.\n */\n${INVARIANT}`,
    ],
    [
      'exported types and a type-only export list',
      `export type Worker = W;\nexport interface Box {\n  readonly n: number;\n}\ntype Local = 0;\nexport type { Local };\n${ACTION}${INVARIANT}`,
    ],
    [
      'a top-level process.exit() guard and helpers',
      `const WORKERS = ['a', 'b'] as const;\nif (n !== 0) process.exit();\nconst all = (): boolean => WORKERS.every((w) => step[w] <= 1);\n${ACTION}export const ok = (): boolean => all();\n`,
    ],
    [
      'an invariant per worker that walks the workers inside',
      `${ACTION}export const ok = (): boolean => (['a', 'b'] as const).every((w) => step[w] !== 2);\n`,
    ],
    [
      'properties named like CommonJS globals',
      `const box = { module: 1, exports: 2 };\n${ACTION}export const ok = (): boolean => box.module + box.exports === 3;\n`,
    ],
  ])('accepts %s', (_name, body) => {
    expect(problemsOf(body)).toEqual([]);
  });
});

describe('check-tla-shape rejects what tla-ts would skip or not check (FR-043)', () => {
  it.each([
    [
      'an invariant with a parameter',
      `${ACTION}export const never = (w: W): boolean => step[w] === 2;\n`,
      'recorré los trabajadores adentro',
    ],
    ['an async invariant', `${ACTION}export const zero = async (): Promise<boolean> => n === 0;\n`, 'es async'],
    ['an async action', `export async function flip(): Promise<void> {\n  n = 1;\n}\n${INVARIANT}`, 'es async'],
    ['a generator', `export function* flip(): Generator<void> {\n  n = 1;\n}\n${INVARIANT}`, 'generadora'],
    ['a missing return type', `export const flip = () => {\n  n = 1;\n};\n${INVARIANT}`, 'escribí el tipo de retorno'],
    ['a non boolean check', `${ACTION}export const value = (): number => n;\n`, 'escribí el tipo de retorno'],
    ['a literal return type', `${ACTION}export const yes = (): true => true;\n`, 'escribí el tipo de retorno'],
    ['an untyped parameter', `export const tick = (w): void => {\n  void w;\n};\n${INVARIANT}`, 'cada parámetro'],
    ['an optional parameter', `export const tick = (w?: W): void => {\n  void w;\n};\n${INVARIANT}`, 'cada parámetro'],
    ['a default value', `export const tick = (w: W = 'a'): void => {\n  void w;\n};\n${INVARIANT}`, 'cada parámetro'],
    ['a rest parameter', `export const tick = (...w: W[]): void => {\n  void w;\n};\n${INVARIANT}`, 'cada parámetro'],
    [
      'a destructured parameter',
      `export const tick = ({ w }: { w: W }): void => {\n  void w;\n};\n${INVARIANT}`,
      'cada parámetro',
    ],
    [
      'an overload without body',
      `export function flip(): void;\nexport function flip(): void {\n  n = 1;\n}\n${INVARIANT}`,
      'no tiene cuerpo',
    ],
    ['an exported let', `export let m = 0;\n${ACTION}${INVARIANT}`, 'export let/var'],
    ['an exported value', `export const LIMIT = 3;\n${ACTION}${INVARIANT}`, 'exportá solo funciones'],
    [
      'a function built by a call',
      `const make = (): (() => void) => () => {};\nexport const flip = make();\n${INVARIANT}`,
      'exportá solo funciones',
    ],
    [
      'a function behind a cast',
      `export const flip = (() => {}) as () => void;\n${INVARIANT}`,
      'exportá solo funciones',
    ],
    ['an exported class', `export class Box {}\n${ACTION}${INVARIANT}`, 'exportá solo funciones'],
    ['an exported enum', `export enum E { A }\n${ACTION}${INVARIANT}`, 'exportá solo funciones'],
    ['an export default', `${ACTION}export default (): boolean => true;\n`, 'export default'],
    [
      'an export default function',
      `${ACTION}export default function ok(): boolean {\n  return true;\n}\n`,
      'export default',
    ],
    ['an export list', `const ok = (): boolean => true;\n${ACTION}export { ok };\n`, 'export { … }'],
    ['a re-export', `${ACTION}${INVARIANT}export * from './other';\n`, 'export { … }'],
    ['an import', `import { other } from './other';\n${ACTION}${INVARIANT}void other;\n`, 'autocontenido'],
    ['a type import', `import type { Other } from './other';\n${ACTION}${INVARIANT}`, 'autocontenido'],
    ['a CommonJS export', `${ACTION}${INVARIANT}module.exports.extra = (): boolean => false;\n`, 'CommonJS'],
    ['an exports assignment', `${ACTION}${INVARIANT}exports.extra = (): boolean => false;\n`, 'CommonJS'],
    ['a require', `const fs = require('node:fs');\n${ACTION}${INVARIANT}void fs;\n`, 'CommonJS'],
    ['a globalThis property', `${ACTION}${INVARIANT}Reflect.set(globalThis, 'x', 1);\n`, 'globalThis'],
    ['the same name twice', `${ACTION}export function flip(): void {}\n${INVARIANT}`, 'se exporta dos veces'],
    [
      '@always without the state before',
      `${ACTION}/** @always */\nexport const p = (): boolean => true;\n`,
      '@always recibe exactamente un parámetro',
    ],
    [
      '@always with two parameters',
      `${ACTION}/** @always */\nexport const p = (a: W, b: W): boolean => a !== b;\n`,
      '@always recibe exactamente un parámetro',
    ],
    [
      '@constraint with a parameter',
      `${ACTION}${INVARIANT}/** @constraint */\nexport const c = (w: W): boolean => step[w] === 0;\n`,
      '@constraint no recibe parámetros',
    ],
    ['@eventually on an action', `/** @eventually */\n${ACTION}${INVARIANT}`, 'va en una función que devuelve boolean'],
    ['@fair on an invariant', `${ACTION}/** @fair */\n${INVARIANT}`, 'van en una acción'],
    ['@fair and @strongFair together', `/** @fair @strongFair */\n${ACTION}${INVARIANT}`, 'elegí @fair o @strongFair'],
    [
      'two property tags',
      `${ACTION}/** @eventually @alwaysEventually */\nexport const p = (): boolean => true;\n`,
      'más de una etiqueta',
    ],
    ['no action', INVARIANT, 'ninguna acción'],
    [
      'only a constraint as check',
      `${ACTION}/** @constraint */\nexport const small = (): boolean => n < 2;\n`,
      'ningún invariante ni propiedad',
    ],
    ['a syntax error', 'export const flip = (: void => {\n', 'error de sintaxis'],
  ])('rejects %s', (_name, body, message) => {
    expect(problemsOf(body).join('\n')).toContain(message);
  });

  it('reports both missing kinds when nothing is exported', () => {
    const problems = problemsOf('const flip = (): void => {\n  n = 1;\n};\nvoid flip;\n');

    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toMatch(/ninguna acción[\s\S]*ningún invariante/u);
  });
});

describe('check-tla-shape.ts as a command', () => {
  it('prints one tab-separated line per problem and exits 1, 0 for a good model and 2 without arguments', () => {
    const root = makeTree({ 'good.tla.ts': `${STATE}${ACTION}${INVARIANT}`, 'bad.tla.ts': `${STATE}${ACTION}` });
    const bad = join(root, 'bad.tla.ts');

    const failing = runNode('scripts/check-tla-shape.ts', [join(root, 'good.tla.ts'), bad]);
    const missing = runNode('scripts/check-tla-shape.ts', [join(root, 'absent.tla.ts')]);
    const usage = runNode('scripts/check-tla-shape.ts', []);

    expect(failing.status).toBe(1);
    expect(failing.stdout).toBe(
      `${bad}\tno exporta ningún invariante ni propiedad: \`export const ok = (): boolean => …\`\n`,
    );
    expect(runNode('scripts/check-tla-shape.ts', [join(root, 'good.tla.ts')]).status).toBe(0);
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain('no se puede leer');
    expect(usage.status).toBe(2);
  });
});
