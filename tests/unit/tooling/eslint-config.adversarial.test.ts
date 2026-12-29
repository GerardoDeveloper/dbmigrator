// Pruebas adversariales de ESLint (001 T004, test-breaker ronda 1): los límites exactos de Clean Code (el último valor
// permitido pasa y el siguiente falla), las extensiones .mts/.cts de TypeScript y la configuración en línea que
// apaga una regla sin escribir la directiva de desactivación. Las directivas se arman con escapes para que
// check:forbidden no marque este archivo.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });

async function ruleIds(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

const FILE = 'src/backend/domain/limits.ts';

// Función de exactamente `total` líneas (de la firma a la llave de cierre).
function functionOfLines(total: number): string {
  const body = Array.from({ length: total - 4 }, (_, i) => `  sum += ${String(i)};`).join('\n');
  return `export function f(): number {\n  let sum = 0;\n${body}\n  return sum;\n}\n`;
}

// Función con `ifs` decisiones en secuencia: complejidad ciclomática = ifs + 1, cognitiva = ifs.
function functionWithIfs(ifs: number): string {
  const branches = Array.from({ length: ifs }, (_, i) => `  if (x === ${String(i)}) { y += 1; }`).join('\n');
  return `export function f(x: number): number {\n  let y = 0;\n${branches}\n  return y;\n}\n`;
}

// Anidamiento de `depth` bloques if.
function functionWithDepth(depth: number): string {
  const open = Array.from({ length: depth }, (_, i) => 'if (x > ' + String(i) + ') {').join(' ');
  const close = '}'.repeat(depth);
  return 'export function f(x: number): number {\n  let y = 0;\n  ' + open + ' y += 1; ' + close + '\n  return y;\n}\n';
}

// Función con `count` parámetros numéricos.
function params(count: number): string {
  const names = Array.from({ length: count }, (_, i) => 'p' + String(i));
  const list = names.map((name) => name + ': number').join(', ');
  return 'export function f(' + list + '): number { return ' + names.join(' + ') + '; }\n';
}

const fileOfLines = (count: number): string =>
  Array.from({ length: count }, (_, i) => 'export const v' + String(i) + ' = ' + String(i) + ';\n').join('');

describe('ESLint clean code limits at the boundary', () => {
  it.each([
    ['max-lines-per-function', functionOfLines(40), functionOfLines(41)],
    ['max-params', params(3), params(4)],
    ['complexity', functionWithIfs(9), functionWithIfs(10)],
    ['sonarjs/cognitive-complexity', functionWithIfs(15), functionWithIfs(16)],
    ['max-depth', functionWithDepth(3), functionWithDepth(4)],
    ['max-lines', fileOfLines(300), fileOfLines(301)],
  ])('%s allows the limit and rejects limit + 1', async (rule, atLimit, overLimit) => {
    expect(await ruleIds(FILE, atLimit)).not.toContain(rule);
    expect(await ruleIds(FILE, overLimit)).toContain(rule);
  });
});

describe('ESLint on every TypeScript extension', () => {
  // .mts y .cts son TypeScript válido (Node 24 los ejecuta con type stripping): no pueden quedar fuera de las capas.
  it.each(['src/backend/domain/a.mts', 'src/backend/domain/a.cts'])(
    'applies the layer import rules to %s',
    async (file) => {
      expect(await ruleIds(file, "import 'node:fs';\n")).toContain('no-restricted-imports');
    },
  );

  it.each(['src/backend/domain/a.mts', 'src/backend/application/a.cts'])(
    'applies the clean code limits to %s',
    async (file) => {
      expect(await ruleIds(file, params(4))).toContain('max-params');
    },
  );
});

describe('ESLint accepts Spanish comments', () => {
  // Los comentarios van en es-AR (Art. XIII-XX): «todo» en minúscula es una palabra común, no un marcador de
  // pendiente; check:forbidden ya lo distingue a propósito (solo marca la palabra en mayúsculas).
  it.each([
    '// revisa todo el lote antes de confirmar\n',
    '// sobre todo, sin cargar la tabla entera\n',
    '// todo, menos la tabla de control\n',
    '// Todo el código de la app vive en src/\n',
  ])(
    'does not flag the word «todo» in %s',
    async (comment) => {
      expect(await ruleIds(FILE, comment + 'export const a = 1;\n')).toEqual([]);
    },
  );
});

describe('ESLint inline configuration cannot switch rules off', () => {
  // «/* eslint regla: off */» apaga la regla igual que una directiva de desactivación, sin pasar por la exigencia de
  // justificación de check:forbidden (T007) ni por reportUnusedDisableDirectives. ESLint no puede prohibirla sin
  // apagar también las desactivaciones justificadas (noInlineConfig), así que el control es check:forbidden: tiene que
  // rechazar el mismo código que ESLint dejaría pasar.
  const INLINE = '/* eslint max-params: "\u006Fff" */\n';

  afterEach(removeTrees);

  const forbidden = (file: string, code: string): { status: number | null; stderr: string } =>
    runNode('scripts/check-forbidden.ts', ['--root', makeTree({ [file]: code })]);

  it('keeps max-params active despite an inline configuration comment (check:forbidden rejects it)', () => {
    const result = forbidden(FILE, `${INLINE}${params(4)}`);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${FILE}:1: [inline-lint-config]`);
  });

  it('keeps no-console active despite an inline configuration comment (check:forbidden rejects it)', () => {
    const code = '/* eslint no-console: 0 */\nconsole.error("x");\n';

    const result = forbidden('src/backend/main/a.ts', code);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/main/a.ts:1: [inline-lint-config]');
  });
});
