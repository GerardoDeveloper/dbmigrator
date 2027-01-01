// Código instrumentado por Stryker (ODD 001 T034): Stryker pone todos los mutantes de un archivo en el mismo texto,
// detrás de interruptores, así que un solo mutante que no es JavaScript válido (por ejemplo `\v` → `\V` en una
// expresión regular con la bandera `u`) rompe el archivo entero y la corrida inicial falla sin mutar nada. Esta prueba
// instrumenta cada archivo que Stryker muta con su propio instrumentador y hace que V8 lo compile como módulo, sin
// correr Stryker ni las pruebas. Se compila en un proceso aparte porque `vm.SourceTextModule` pide una bandera de Node.
import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Instrumenter } from '@stryker-mutator/instrumenter';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { REPO_ROOT } from './fixture-tree.ts';

type StrykerLogger = ConstructorParameters<typeof Instrumenter>[0];

interface SourceFile {
  readonly name: string;
  readonly content: string;
}

// Opciones por defecto del mutador de Stryker 10.2.0 (esquema de @stryker-mutator/api): stryker.config.mjs no las
// cambia, así que el texto instrumentado es el mismo que arma `stryker run`.
const INSTRUMENTER_OPTIONS = { plugins: null, excludedMutations: [], legacyDecorators: true, ignorers: [] };
// Tope del proceso que compila: un centenar de módulos tarda menos de un segundo.
const COMPILE_TIMEOUT_MS = 60_000;

// Proceso hijo: lee la lista de archivos, compila cada uno como módulo ES sin enlazarlo ni evaluarlo y escribe en
// stdout, como JSON, los que V8 rechaza con su mensaje.
const COMPILE_SCRIPT = `
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const failures = [];
for (const { name, path } of JSON.parse(readFileSync(process.argv[1], 'utf8'))) {
  try {
    new vm.SourceTextModule(readFileSync(path, 'utf8'), { identifier: name });
  } catch (error) {
    failures.push(name + ': ' + String(error));
  }
}
process.stdout.write(JSON.stringify(failures));
`;

const silentLogger: StrykerLogger = {
  isTraceEnabled: () => false,
  isDebugEnabled: () => false,
  isInfoEnabled: () => false,
  isWarnEnabled: () => false,
  isErrorEnabled: () => false,
  isFatalEnabled: () => false,
  trace: () => undefined,
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  fatal: () => undefined,
};

/** Devuelve, relativos a la raíz, los archivos que Stryker muta según los patrones `mutate` de stryker.config.mjs. */
async function mutatedFiles(): Promise<string[]> {
  const stryker = (await import(join(REPO_ROOT, 'stryker.config.mjs'))) as { default: { mutate: string[] } };
  const include = stryker.default.mutate.filter((pattern) => !pattern.startsWith('!'));
  const exclude = stryker.default.mutate.filter((pattern) => pattern.startsWith('!')).map((p) => p.slice(1));
  return [...new Set(include.flatMap((pattern) => globSync(pattern, { cwd: REPO_ROOT, exclude })))].sort();
}

/** Instrumenta los archivos como `stryker run` y quita los tipos, para que queden módulos de JavaScript. */
async function instrumentToJavaScript(files: readonly SourceFile[]): Promise<SourceFile[]> {
  const result = await new Instrumenter(silentLogger).instrument(
    files.map((file) => ({ ...file, mutate: true })),
    INSTRUMENTER_OPTIONS,
  );
  const compilerOptions = { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext };
  return result.files.map((file) => ({
    name: file.name,
    content: ts.transpileModule(file.content, { fileName: file.name, compilerOptions }).outputText,
  }));
}

/** Compila los módulos con V8 en un solo proceso hijo y devuelve los que no compilan, con el mensaje de V8. */
function syntaxErrors(modules: readonly SourceFile[]): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'dbm-stryker-syntax-'));
  try {
    const manifest = modules.map((module, index) => {
      const path = join(dir, `${String(index)}.mjs`);
      writeFileSync(path, module.content);
      return { name: module.name, path };
    });
    const manifestPath = join(dir, 'manifest.json');
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const run = runBounded(process.execPath, ['--experimental-vm-modules', '-e', COMPILE_SCRIPT, manifestPath], {
      timeoutMs: COMPILE_TIMEOUT_MS,
    });
    expect({ status: run.status, stderr: run.stderr }).toMatchObject({ status: 0 });
    return JSON.parse(run.stdout) as string[];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Instrumenta y compila; devuelve los archivos cuyo texto instrumentado V8 rechaza. */
async function instrumentedSyntaxErrors(files: readonly SourceFile[]): Promise<string[]> {
  return syntaxErrors(await instrumentToJavaScript(files));
}

describe('Stryker-instrumented source', () => {
  it('compiles as an ES module for every file that Stryker mutates', async () => {
    const names = await mutatedFiles();
    const files = names.map((name) => ({ name, content: readFileSync(join(REPO_ROOT, name), 'utf8') }));

    expect(names.length).toBeGreaterThan(0);
    expect(await instrumentedSyntaxErrors(files)).toEqual([]);
  });

  // Control del control: la falla sembrada es la de 001 T034 (`\v` con la bandera `u`, que Stryker vuelve `\V`); el
  // mismo carácter escrito `\cK`, y un módulo con `await` de nivel superior e `import.meta`, compilan.
  it.each([
    ['export const NOISE = /^[ \\t\\v]+/u;', 1],
    ['export const NOISE = /^[ \\t\\cK]+/u;', 0],
    ['const here = import.meta.url;\nexport const value = await Promise.resolve(here);', 0],
  ])('reports %s as %i file that does not compile once instrumented', async (content, expected) => {
    const found = await instrumentedSyntaxErrors([{ name: 'src/backend/sample.ts', content }]);

    expect(found).toHaveLength(expected);
  });
});
