// test-breaker sobre los controles de eficiencia y de lib (015 T036a (a) y (b), T033a (f), FR-042, FR-045): copias
// acumulativas O(n²) que se escriben en código real y pasan, código legítimo que la regla marca, la prueba de escala
// con funciones asincrónicas (un pipeline lo es) y módulos de lib cuyas pruebas no prueban el módulo.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterEach, describe, expect, it } from 'vitest';

import { assertScale, MIN_SCALE_SIZE, type OperationCounter } from '../../support/scale.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const FILE = 'src/backend/application/efficiency.ts';
const SPREAD = /^Spread o concat acumulativo/u;
const SHIFT = /^shift\(\) en un bucle/u;

async function restrictedMessages(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, FILE) });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages.filter((message) => message.ruleId === 'no-restricted-syntax').map((message) => message.message);
}

describe('T036a (a): accumulative O(n²) copies that real code writes', () => {
  it.each([
    // Filtrar dentro de reduce: el acumulado se copia en la rama del ternario.
    ['a spread in a ternary returned by reduce', 'xs.reduce((acc, x) => (x.ok ? [...acc, x] : acc), []);'],
    // Estilo inmutable con colecciones: el acumulado se copia dentro del constructor.
    [
      'a Set rebuilt with the accumulated values in a loop',
      'let seen = new Set(); for (const k of keys) { seen = new Set([...seen, k]); }',
    ],
    ['a Map rebuilt by reduce', 'xs.reduce((m, x) => new Map([...m, [x.id, x]]), new Map());'],
    [
      'Object.assign onto a fresh object in reduce',
      'xs.reduce((acc, x) => Object.assign({}, acc, { [x.id]: x }), {});',
    ],
    // Angular signals / NgRx: el acumulado se copia en el valor nuevo de la señal, una vez por elemento.
    ['a signal update in a loop', 'for (const row of rows) { items.update((list) => [...list, row]); }'],
    ['a signal set in a loop', 'for (const row of rows) { items.set([...items(), row]); }'],
    // Streaming de Node: un evento por fila es un bucle aunque no lo parezca.
    ["a spread in a stream 'data' handler", "let rows = []; stream.on('data', (row) => { rows = [...rows, row]; });"],
  ])('rejects %s', async (_case, code) => {
    expect(await restrictedMessages(`${code}\n`)).toEqual([expect.stringMatching(SPREAD)]);
  });

  it.each([
    // Encolar adelante mueve todo el arreglo igual que shift().
    ['unshift in a loop', 'for (const x of xs) { out.unshift(x); }'],
    // splice(0, 1) es la cola de shift() con otro nombre.
    ['splice(0, 1) as a queue', 'while (queue.length > 0) { use(queue.splice(0, 1)[0]); }'],
  ])('rejects %s, which moves the whole array like shift()', async (_case, code) => {
    expect(await restrictedMessages(`${code}\n`)).toEqual([expect.stringMatching(SHIFT)]);
  });
});

// Espera una vuelta del bucle de eventos: lo que viene después corre fuera de la llamada sincrónica.
const nextTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('T036a (b): the scale test with asynchronous code', () => {
  it('does not accept an O(n²) async function measured only up to its first await', async () => {
    // Un pipeline lee la fuente (O(n), sincrónico) y después, tras un await, compara todo contra todo (O(n²)).
    // `run` es `void`: TypeScript acepta una función async ahí y nadie la espera.
    let pending: Promise<void> = Promise.resolve();
    const quadratic = async (n: number, counter: OperationCounter): Promise<void> => {
      counter.tick(n);
      await nextTurn();
      for (let i = 0; i < n; i++) {
        counter.tick(n);
      }
    };
    const measure = (): unknown =>
      assertScale({
        size: MIN_SCALE_SIZE,
        growth: 'linear',
        run: (n, counter) => {
          pending = quadratic(n, counter);
        },
      });

    expect(measure).toThrow();
    await pending;
  });

  it('measures a linear async function that counts after an await', async () => {
    // El caso legítimo: un iterador asincrónico que cuenta cada fila que entrega. Si la prueba de escala no lo
    // soporta, el experto no puede probar la complejidad de un pipeline.
    const linear = async (n: number, counter: OperationCounter): Promise<void> => {
      for (let i = 0; i < n; i++) {
        await Promise.resolve();
        counter.tick();
      }
    };
    const scaleCase = { size: MIN_SCALE_SIZE, growth: 'linear' as const, run: linear };

    await expect(Promise.resolve().then(() => assertScale(scaleCase))).resolves.toMatchObject({ ratio: 10 });
  });
});

const README = '# frame\n\nCodificador de tramas genérico.\n';

function checkLib(files: Readonly<Record<string, string>>): { status: number | null; stderr: string } {
  const { status, stderr } = runNode('scripts/check-forbidden.ts', ['--root', makeTree(files)]);
  return { status, stderr };
}

describe('T033a (f): the tests of a lib module have to test the module', () => {
  afterEach(removeTrees);

  it('rejects a placeholder test that never imports the module', () => {
    const placeholder =
      "import { expect, it } from 'vitest';\n\nit('works', () => {\n  expect(true).toBe(true);\n});\n";
    const result = checkLib({
      'src/backend/lib/frame/index.ts': 'export const frameSize = (p: Uint8Array): number => p.length + 4;\n',
      'src/backend/lib/frame/README.md': README,
      'tests/unit/lib/frame/frame.test.ts': placeholder,
    });

    expect(result.stderr).toContain('lib-module-without-tests');
    expect(result.status).not.toBe(0);
  });

  it('accepts a case whose body is a named function passed by reference', () => {
    // Un caso cuyo cuerpo es una función declarada y pasada por nombre es tan real como una flecha en línea.
    const byReference =
      "import { expect, it } from 'vitest';\nimport { frameSize } from '../../../../src/backend/lib/frame/index.ts';\n\n" +
      'function addsTheHeader(): void {\n  expect(frameSize(new Uint8Array(1))).toBe(5);\n}\n\n' +
      "it('adds the header', addsTheHeader);\n";
    const result = checkLib({
      'src/backend/lib/frame/index.ts': 'export const frameSize = (p: Uint8Array): number => p.length + 4;\n',
      'src/backend/lib/frame/README.md': README,
      'tests/unit/lib/frame/frame.test.ts': byReference,
    });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
