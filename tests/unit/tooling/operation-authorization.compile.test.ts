// Prueba de arquitectura de NC-001.9 (001 T059, salida de la tarea): un caso de uso que escribe sin pedir permiso a
// OperationAuthorizer no compila, y el mensaje del compilador nombra el permiso que falta; uno que lo pide y mira `ok`
// compila. Los fixtures se compilan con el TypeScript instalado y el tsconfig.node.json del repositorio, sobre una
// copia de src/backend con los puertos reales.
import { join } from 'node:path';

import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { lineOf, makeAuthorizationTree, removeAuthorizationTrees } from './authorization-tree.ts';

const USE_CASES = 'src/backend/application/use-cases/fixture';

const PORTS = `import type { DatabaseMutationPort } from '@application/ports/DatabaseMutationPort';
import type { Permit } from '@application/ports/OperationAuthorizer';

export interface TableWriter extends DatabaseMutationPort {
  insertRows(table: string, signal: AbortSignal, permit: Permit<'write'>): Promise<void>;
  truncate(table: string, permit: Permit<'truncate'>): Promise<void>;
}
export interface TableReader {
  countRows(table: string): Promise<bigint>;
}
`;

const HELPERS: Readonly<Record<string, string>> = {
  'helpers/Refill.ts':
    "import type { TableWriter } from '@application/ports/FixturePorts';\n\n" +
    'export async function refill(writer: TableWriter, signal: AbortSignal): Promise<void> {\n' +
    "  await writer.insertRows('t', signal);\n}\n",
  'helpers/RefillWith.ts':
    "import type { TableWriter } from '@application/ports/FixturePorts';\n" +
    "import type { Permit } from '@application/ports/OperationAuthorizer';\n\n" +
    "export async function refillWith(writer: TableWriter, signal: AbortSignal, permit: Permit<'write'>): Promise<void> {\n" +
    "  await writer.insertRows('t', signal, permit);\n}\n",
};

const HEADER = `import type { OperationAuthorizer } from '@application/ports/OperationAuthorizer';
import type { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { TableReader, TableWriter } from '@application/ports/FixturePorts';
import { refill } from '@application/use-cases/fixture/helpers/Refill';
import { refillWith } from '@application/use-cases/fixture/helpers/RefillWith';
import type { ProfileId } from '@domain/value-objects/Identifier';

export class UseCase {
  constructor(
    private readonly authorizer: OperationAuthorizer,
    private readonly concrete: RuleListAuthorizer,
    private readonly writer: TableWriter,
    private readonly reader: TableReader,
  ) {}

  async execute(profileId: ProfileId, signal: AbortSignal): Promise<unknown> {
    void [this.authorizer, this.concrete, this.writer, this.reader, refill, refillWith];
`;
const useCase = (body: string): string => `${HEADER}${body}  }\n}\n`;
const ask = (action: string, via = 'authorizer'): string =>
  `    const permit = await this.${via}.authorize(\n` +
  `      { action: '${action}', target: { profileId }, environment: 'staging', confirmations: {} },\n      signal,\n    );\n`;
const CHECK_OK = '    if (!permit.ok) {\n      return permit;\n    }\n';

const BODIES: Readonly<Record<string, string>> = {
  'WritesWithoutAuthorizer.ts': "    return this.writer.insertRows('t', signal);\n",
  'WritesWithAuthorizer.ts': `${ask('write')}${CHECK_OK}    return this.writer.insertRows('t', signal, permit.value);\n`,
  'ConcreteAuthorizer.ts': `${ask('write', 'concrete')}${CHECK_OK}    return this.writer.insertRows('t', signal, permit.value);\n`,
  'ReadsOnly.ts': "    return this.reader.countRows('t');\n",
  'OtherAction.ts': `${ask('write')}${CHECK_OK}    return this.writer.truncate('t', permit.value);\n`,
  'WritesBeforeOk.ts': `${ask('write')}    return this.writer.insertRows('t', signal, permit.value);\n`,
  'PassesResult.ts': `${ask('write')}    return this.writer.insertRows('t', signal, permit);\n`,
  'HelperWithoutPermit.ts': `${ask('write')}${CHECK_OK}    return refill(this.writer, signal);\n`,
  'HelperWithPermit.ts': `${ask('write')}${CHECK_OK}    return refillWith(this.writer, signal, permit.value);\n`,
  'AuthorizeInUncalledArrow.ts':
    `    const never = async (): Promise<unknown> => {\n${ask('truncate')}      return permit;\n    };\n` +
    "    void never;\n    return this.writer.truncate('t');\n",
  'CleanupWithoutPermit.ts':
    `${ask('write')}${CHECK_OK}    return this.writer.insertRows('t', signal, permit.value);\n  }\n\n` +
    "  async cleanup(): Promise<void> {\n    await this.writer.truncate('t');\n",
  'DestructuredWrite.ts': "    const { truncate } = this.writer;\n    return truncate('t');\n",
  'BracketWrite.ts': "    return this.writer['insertRows']('t', signal);\n",
  'CallWrite.ts': "    return this.writer.insertRows.call(this.writer, 't', signal);\n",
  'CallbackWrite.ts': "    return ['a', 'b'].map(this.writer.truncate);\n",
};

let root = '';
const sources: Record<string, string> = {};
let program: ts.Program | undefined;

/** Errores del compilador de un fixture, con su línea y el texto completo (mensaje e información relacionada). */
function errorsOf(file: string): { line: number; text: string }[] {
  const source = program?.getSourceFile(join(root, file));
  if (program === undefined || source === undefined) {
    throw new Error(`no se compiló ${file}`);
  }
  return ts
    .getPreEmitDiagnostics(program, source)
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
    .map((diagnostic) => ({
      line: source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1,
      text: [diagnostic, ...(diagnostic.relatedInformation ?? [])]
        .map((part) => ts.flattenDiagnosticMessageText(part.messageText, '\n'))
        .join('\n'),
    }));
}

const useCaseErrors = (file: string): { line: number; text: string }[] => errorsOf(`${USE_CASES}/${file}`);
const lineIn = (file: string, text: string): number => lineOf(sources[`${USE_CASES}/${file}`] ?? '', text);

beforeAll(() => {
  sources['src/backend/application/ports/FixturePorts.ts'] = PORTS;
  for (const [file, content] of Object.entries(HELPERS)) {
    sources[`${USE_CASES}/${file}`] = content;
  }
  for (const [file, body] of Object.entries(BODIES)) {
    sources[`${USE_CASES}/${file}`] = useCase(body);
  }
  root = makeAuthorizationTree(sources);
  const configPath = join(root, 'tsconfig.node.json');
  const config = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, undefined, configPath);
  program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
});

afterAll(() => {
  removeAuthorizationTrees();
});

describe('a use case that writes without the permit of OperationAuthorizer does not compile', () => {
  it('names the missing permit at the write', () => {
    const errors = useCaseErrors('WritesWithoutAuthorizer.ts');

    expect(errors).toHaveLength(1);
    expect(errors[0]?.line).toBe(lineIn('WritesWithoutAuthorizer.ts', 'this.writer.insertRows'));
    expect(errors[0]?.text).toContain("An argument for 'permit' was not provided.");
  });

  it('does not take the permit of another action', () => {
    const errors = useCaseErrors('OtherAction.ts');

    expect(errors.map((error) => error.line)).toStrictEqual([lineIn('OtherAction.ts', 'this.writer.truncate')]);
    expect(errors[0]?.text).toMatch(/Permit<"write">.*not assignable.*Permit<"truncate">/su);
  });

  it.each([
    ['WritesBeforeOk.ts', 'this.writer.insertRows'],
    ['PassesResult.ts', 'this.writer.insertRows'],
    ['AuthorizeInUncalledArrow.ts', 'this.writer.truncate'],
    ['CleanupWithoutPermit.ts', "await this.writer.truncate('t')"],
    ['DestructuredWrite.ts', "truncate('t')"],
    ['BracketWrite.ts', "this.writer['insertRows']"],
    ['CallWrite.ts', 'this.writer.insertRows.call'],
    ['CallbackWrite.ts', 'this.writer.truncate'],
  ])('rejects %s at the write', (file, write) => {
    expect(useCaseErrors(file).map((error) => error.line)).toContain(lineIn(file, write));
  });

  it('rejects a helper of another module that writes without receiving the permit', () => {
    const errors = errorsOf(`${USE_CASES}/helpers/Refill.ts`);

    expect(errors).toHaveLength(1);
    expect(errors[0]?.text).toContain("An argument for 'permit' was not provided.");
  });
});

describe('a use case that asks for the permit and checks ok compiles', () => {
  it.each([
    'WritesWithAuthorizer.ts',
    'ConcreteAuthorizer.ts',
    'ReadsOnly.ts',
    'HelperWithPermit.ts',
    'HelperWithoutPermit.ts',
    'helpers/RefillWith.ts',
  ])('compiles %s', (file) => {
    expect(useCaseErrors(file)).toStrictEqual([]);
  });

  it('compiles the ports and the rest of src/backend without errors', () => {
    const others = (program?.getSourceFiles() ?? []).filter(
      (source) => source.fileName.startsWith(join(root, 'src/backend')) && !source.fileName.includes('/fixture/'),
    );

    expect(others.length).toBeGreaterThan(1);
    expect(others.flatMap((source) => ts.getPreEmitDiagnostics(program as ts.Program, source))).toStrictEqual([]);
  });
});
