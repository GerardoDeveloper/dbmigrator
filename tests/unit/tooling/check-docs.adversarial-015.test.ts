// test-breaker sobre check:docs (011 T010, 015 T008, documentation-standard.md): lo que sufriría el primer experto que
// escribe código de producto en TypeScript. Dos lados: código sin la documentación que exige el estándar que igual pasa
// (falso negativo) y código documentado según el estándar que falla (falso positivo, que termina con la regla apagada).
// Corre la configuración real con las mismas opciones que el script de package.json.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({
  cwd: REPO_ROOT,
  overrideConfigFile: join(REPO_ROOT, 'eslint.docs.config.js'),
  allowInlineConfig: false,
});
const FILE = 'src/backend/application/adversarial-docs.ts';

async function docRules(code: string, file = FILE): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

// Doc de clase que no aporta avisos, para probar solo el miembro.
const CLASS_DOC = '/** Lee lotes de una fuente. */\n';

describe('check:docs: documented code from the standard must pass', () => {
  it('accepts the literal TSDoc example of documentation-standard.md on an async method', async () => {
    // El ejemplo del estándar, tal cual, sobre la firma que describe.
    const code = [
      CLASS_DOC.trimEnd(),
      'export class Reader {',
      '  /**',
      '   * Lee el siguiente lote de filas del chunk usando paginación por clave (keyset).',
      '   *',
      '   * @param chunk - Rango de claves a leer; `lower` exclusivo, `upper` inclusivo.',
      '   * @param signal - Cancela la lectura; al abortar se libera el cursor del servidor.',
      '   * @returns El lote (máx. `batchSize` filas) o `null` si el chunk terminó.',
      '   * @throws {SourceReadError} Si el servidor corta la conexión (`retryable: false`).',
      '   *',
      '   * @remarks',
      '   * Memoria O(batchSize): nunca acumula filas entre llamadas (Art. IV).',
      '   * Los `bigint` viajan como `string` decimal (Art. III).',
      '   */',
      '  async readBatch(chunk: { lower: string }, signal: AbortSignal): Promise<string[] | null> {',
      "    if (signal.aborted) { throw new Error('x'); }",
      '    return chunk.lower === "" ? null : [];',
      '  }',
      '}',
    ].join('\n');

    expect(await docRules(`${code}\n`)).toEqual([]);
  });

  it('accepts a constructor with parameter properties documented with @param', async () => {
    // Inyección por constructor, el caso de todo Adapter y de todo servicio de application.
    const code =
      `${CLASS_DOC}export class Service {\n` +
      '  /**\n   * Crea el servicio.\n   *\n   * @param clock - Reloj inyectado.\n   * @param limit - Tope de filas.\n   */\n' +
      '  constructor(private readonly clock: () => bigint, readonly limit: number) {}\n}\n';

    expect(await docRules(code)).toEqual([]);
  });

  it('accepts an Angular component and a decorated method documented before their decorators', async () => {
    const code = [
      'declare function Component(o: object): ClassDecorator;',
      'declare function HostListener(e: string): MethodDecorator;',
      'declare function signal<T>(v: T): () => T;',
      '/** Muestra el estado de una corrida. */',
      "@Component({ selector: 'dbm-run' })",
      'export class RunComponent {',
      '  readonly count = signal(0);',
      '  /**',
      '   * Cierra el panel con Escape.',
      '   */',
      "  @HostListener('keydown.escape')",
      '  close(): void {}',
      '}',
    ].join('\n');

    expect(await docRules(`${code}\n`)).toEqual([]);
  });

  it('accepts a generator documented with @yields, the jsdoc tag for what it produces', async () => {
    // Un lector por streaming (Art. IV) se escribe como generador: lo que entrega se documenta con @yields.
    const code =
      '/**\n * Recorre las filas de a una.\n *\n * @param n - Cantidad de filas.\n * @yields Cada fila, en orden.\n */\n' +
      'export function* rows(n: number): Generator<number> {\n  for (let i = 0; i < n; i++) { yield i; }\n}\n';

    expect(await docRules(code)).toEqual([]);
  });

  it('accepts the TSDoc modifier @virtual on a documented method', async () => {
    // @virtual es una etiqueta estándar de TSDoc, como @sealed y @override, que sí se aceptan.
    const code = `${CLASS_DOC}export class A {\n  /**\n   * Calcula.\n   *\n   * @returns Uno.\n   * @virtual\n   */\n  m(): number { return 1; }\n}\n`;

    expect(await docRules(code)).toEqual([]);
  });

  it('accepts an implementation documented with {@inheritDoc} from its port', async () => {
    // TSDoc hereda el contrato del puerto con la etiqueta en línea {@inheritDoc}: es la forma documentada de no
    // repetir el contrato en cada Adapter.
    const code = [
      '/** Puerto de lectura. */',
      'export interface Source {',
      '  /**',
      '   * Lee un lote.',
      '   *',
      '   * @param limit - Filas.',
      '   * @returns El lote.',
      '   */',
      '  read(limit: number): string[];',
      '}',
      '/** Fuente en memoria. */',
      'export class MemorySource implements Source {',
      '  /** {@inheritDoc Source.read} */',
      '  read(limit: number): string[] { return new Array<string>(limit).fill(""); }',
      '}',
    ].join('\n');

    expect(await docRules(`${code}\n`)).toEqual([]);
  });
});

describe('check:docs: code without the documentation the standard asks for must fail', () => {
  it('rejects an abstract method without TSDoc', async () => {
    // Las clases abstractas son métodos de clase (el estándar: «todo método»); no son firmas de una interfaz.
    const code = `${CLASS_DOC}export abstract class Base {\n  abstract read(limit: number): Promise<string[]>;\n}\n`;

    expect(await docRules(code)).toContain('jsdoc/require-jsdoc');
  });

  it('rejects an async function that rejects without documenting the error', async () => {
    // Un pipeline es async: el error esperado sale por la promesa y el estándar pide documentarlo (punto 3).
    const code =
      '/**\n * Lee.\n *\n * @param limit - Filas.\n */\n' +
      "export async function read(limit: number): Promise<void> {\n  if (limit <= 0) { throw new RangeError('limit'); }\n  await Promise.resolve();\n}\n";

    expect(await docRules(code)).toContain('jsdoc/require-throws');
  });

  it('rejects a generator that does not say what it yields', async () => {
    const code =
      '/**\n * Recorre las filas.\n *\n * @param n - Cantidad.\n */\n' +
      'export function* rows(n: number): Generator<number> {\n  for (let i = 0; i < n; i++) { yield i; }\n}\n';

    expect(await docRules(code)).not.toEqual([]);
  });

  it('rejects an async generator, the streaming reader, that does not say what it yields', async () => {
    const code =
      '/**\n * Recorre las filas.\n *\n * @param n - Cantidad.\n */\n' +
      'export async function* rows(n: number): AsyncGenerator<number> {\n  for (let i = 0; i < n; i++) { yield await Promise.resolve(i); }\n}\n';

    expect(await docRules(code)).not.toEqual([]);
  });

  it.each([
    ['satisfies', 'export const handle = ((raw: unknown): string => String(raw)) satisfies (r: unknown) => string;'],
    ['as', 'export const handle = ((raw: unknown): string => String(raw)) as (r: unknown) => string;'],
  ])('rejects a named arrow wrapped in %s without TSDoc', async (_case, code) => {
    expect(await docRules(`${code}\n`)).toContain('jsdoc/require-jsdoc');
  });

  it.each([
    ['@inheritdoc', '/** @inheritdoc */'],
    ['@override', '/** @override */'],
  ])('does not accept a lone %s as the whole contract of a free function', async (_case, doc) => {
    // Evasión por comentario: una función suelta no sobrescribe nada, y una sola etiqueta no es resumen, ni
    // parámetros, ni retorno, ni errores.
    const code = `${doc}\nexport function f(limit: number): number {\n  if (limit < 0) { throw new RangeError('x'); }\n  return limit;\n}\n`;

    expect(await docRules(code)).not.toEqual([]);
  });

  it('rejects a getter documented without @returns', async () => {
    const code = `${CLASS_DOC}export class A {\n  /** Total de filas. */\n  get total(): number { return 1; }\n}\n`;

    expect(await docRules(code)).toContain('jsdoc/require-returns');
  });

  it('rejects a setter documented without @param', async () => {
    const code = `${CLASS_DOC}export class A {\n  #v = 0;\n  /** Fija el tope. */\n  set limit(v: number) { this.#v = v; }\n}\n`;

    expect(await docRules(code)).toContain('jsdoc/require-param');
  });
});
