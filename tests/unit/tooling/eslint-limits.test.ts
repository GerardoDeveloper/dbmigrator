// Límites de FR-002 (015 T006) en cada extensión que revisa ESLint: la configuración real del repositorio, con el
// límite exacto (pasa) y el siguiente (falla). El código de los fixtures no lleva tipos, así vale igual como JS y como
// TS, y no usa export, así también se analiza como CommonJS en .cjs.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });

async function ruleIds(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

// Función de exactamente `total` líneas, de la firma a la llave de cierre.
function functionOfLines(total: number): string {
  const body = Array.from({ length: total - 4 }, (_, i) => `  sum += ${String(i)};`).join('\n');
  return `function f() {\n  let sum = 0;\n${body}\n  return sum;\n}\n`;
}

function functionWithParams(count: number): string {
  const names = Array.from({ length: count }, (_, i) => `p${String(i)}`);
  return `function f(${names.join(', ')}) {\n  return ${names.join(' + ')};\n}\n`;
}

// Complejidad ciclomática = decisiones + 1.
function functionWithDecisions(decisions: number): string {
  const branches = Array.from({ length: decisions }, (_, i) => `  if (x === ${String(i)}) { y += 1; }`).join('\n');
  return `function f(x) {\n  let y = 0;\n${branches}\n  return y;\n}\n`;
}

function functionWithDepth(depth: number): string {
  const open = Array.from({ length: depth }, (_, i) => `if (x > ${String(i)}) {`).join(' ');
  return `function f(x) {\n  let y = 0;\n  ${open} y += 1; ${'}'.repeat(depth)}\n  return y;\n}\n`;
}

const fileOfLines = (count: number): string =>
  Array.from({ length: count }, (_, i) => `globalThis.v${String(i)} = ${String(i)};\n`).join('');

// FR-002: 40 líneas por función, 3 parámetros, complejidad 10, 300 líneas por archivo y 3 niveles de anidamiento.
const LIMITS: readonly (readonly [string, string, string])[] = [
  ['max-lines-per-function', functionOfLines(40), functionOfLines(41)],
  ['max-params', functionWithParams(3), functionWithParams(4)],
  ['complexity', functionWithDecisions(9), functionWithDecisions(10)],
  ['max-lines', fileOfLines(300), fileOfLines(301)],
  ['max-depth', functionWithDepth(3), functionWithDepth(4)],
];

const EXTENSIONS = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs'];
const CASES = EXTENSIONS.flatMap((extension) =>
  LIMITS.map(([rule, atLimit, over]) => ({ rule, extension, atLimit, over })),
);

describe('FR-002 limits on every extension', () => {
  it.each(CASES)('$rule allows the limit and rejects the next value in .$extension', async (limitCase) => {
    const { rule, extension, atLimit, over } = limitCase;
    const file = `src/backend/application/limits.${extension}`;

    const allowed = await ruleIds(file, atLimit);
    const rejected = await ruleIds(file, over);

    expect(allowed).not.toContain('fatal');
    expect(allowed).not.toContain(rule);
    expect(rejected).toContain(rule);
  });

  it('applies the limits to the JavaScript files of the root and of scripts/', async () => {
    expect(await ruleIds('lint-limits.config.mjs', functionWithParams(4))).toContain('max-params');
    expect(await ruleIds('scripts/limits.js', functionWithDepth(4))).toContain('max-depth');
  });
});
