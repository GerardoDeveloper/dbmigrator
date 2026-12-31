// Prueba de arquitectura de NC-001.9 (001 T059, Art. V): un caso de uso que escribe en una base sin llamar a
// OperationAuthorizer.authorize, o descartando su resultado, es un hallazgo; uno que lo llama, o que solo lee, no.
// Los fixtures viven en un árbol temporal con una copia de src/backend y de los tsconfig del repositorio (los puertos
// reales) y node_modules enlazado, para que el compilador los resuelva igual que en el repo. El árbol se analiza una
// sola vez: armar el programa de TypeScript es lo caro.
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { checkOperationAuthorization } from '../../../scripts/check-forbidden/operation-authorization.ts';
import type { Violation } from '../../../scripts/check-forbidden/types.ts';

import { REPO_ROOT } from './fixture-tree.ts';

const USE_CASES = 'src/backend/application/use-cases/fixture';
const PORTS = 'src/backend/application/ports/FixturePorts.ts';

const FIXTURE_PORTS = `import type { DatabaseMutationPort } from '@application/ports/DatabaseMutationPort';

export interface TableWriter extends DatabaseMutationPort {
  insertRows(table: string, signal: AbortSignal): Promise<void>;
  truncate: (table: string) => Promise<void>;
}
export interface StagingWriter extends TableWriter {
  swap(table: string): Promise<void>;
}
export interface TableReader {
  countRows(table: string): Promise<bigint>;
}
export class DirectWriter implements DatabaseMutationPort {
  dropTable(table: string): Promise<void> {
    return Promise.resolve(void table);
  }
}
export interface LooksLikeAuthorizer {
  authorize(request: unknown, signal: AbortSignal): Promise<boolean>;
}
`;

// Encabezado común de los casos de uso: imports y la firma del método que ejecuta.
const HEADER = `import type { AuthorizationRequest, OperationAuthorizer } from '@application/ports/OperationAuthorizer';
import type { DirectWriter, LooksLikeAuthorizer, StagingWriter, TableReader, TableWriter } from '@application/ports/FixturePorts';

export class UseCase {
  constructor(
    private readonly authorizer: OperationAuthorizer,
    private readonly writer: TableWriter,
    private readonly staging: StagingWriter,
    private readonly reader: TableReader,
    private readonly direct: DirectWriter,
    private readonly fake: LooksLikeAuthorizer,
  ) {}

  async execute(request: AuthorizationRequest, signal: AbortSignal): Promise<unknown> {
    void [this.authorizer, this.writer, this.staging, this.reader, this.direct, this.fake, request, signal];
`;
const FOOTER = '  }\n}\n';
const useCase = (body: string): string => `${HEADER}${body}${FOOTER}`;

// Cuerpo de cada caso de uso; el nombre dice qué hace. La primera línea del cuerpo sigue al encabezado.
const BODY_LINE = HEADER.split('\n').length;
const USE_CASE_BODIES: Readonly<Record<string, string>> = {
  'WritesWithoutAuthorizer.ts': "    return this.writer.insertRows('t', signal);\n",
  'WritesWithAuthorizer.ts':
    '    const permit = await this.authorizer.authorize(request, signal);\n' +
    '    if (!permit.ok) {\n      return permit;\n    }\n' +
    "    return this.writer.insertRows('t', signal);\n",
  'ReadsOnly.ts': "    return this.reader.countRows('t');\n",
  'DiscardsAuthorization.ts':
    '    await this.authorizer.authorize(request, signal);\n' + "    return this.writer.insertRows('t', signal);\n",
  'VoidsAuthorization.ts':
    '    void this.authorizer.authorize(request, signal);\n' + "    return this.writer.truncate('t');\n",
  'DestructuredWrite.ts': "    const { truncate } = this.writer;\n    return truncate('t');\n",
  'BracketWrite.ts': "    return this.writer['insertRows']('t', signal);\n",
  'CallWrite.ts': "    return this.writer.insertRows.call(this.writer, 't', signal);\n",
  'CallbackWrite.ts': "    return ['a', 'b'].map(this.writer.truncate);\n",
  'InheritedWrite.ts': "    return this.staging.swap('t');\n",
  'ClassWrite.ts': "    return this.direct.dropTable('t');\n",
  'LookalikeAuthorizer.ts':
    '    const permitted = await this.fake.authorize(request, signal);\n' +
    "    return permitted ? this.writer.truncate('t') : undefined;\n",
  'AuthorizesThenDelegates.ts':
    '    const permit = await this.authorizer.authorize(request, signal);\n' +
    '    return permit.ok ? this.write(signal) : permit;\n  }\n\n' +
    "  private async write(signal: AbortSignal): Promise<void> {\n    await this.writer.insertRows('t', signal);\n",
  'NotCompiling.ts': '    return this.writer.missingMethod();\n',
};

let root = '';
let findings: readonly Violation[] = [];

/** Escribe un archivo del árbol temporal, con sus carpetas. */
function write(relativePath: string, content: string): void {
  const target = join(root, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

/** Arma un árbol con los puertos reales y los fixtures indicados. */
function makeRepoCopy(): string {
  const copy = mkdtempSync(join(tmpdir(), 'dbm-authorization-'));
  cpSync(join(REPO_ROOT, 'src/backend'), join(copy, 'src/backend'), { recursive: true });
  for (const config of ['tsconfig.base.json', 'tsconfig.node.json']) {
    cpSync(join(REPO_ROOT, config), join(copy, config));
  }
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(copy, 'node_modules'), 'dir');
  return copy;
}

/** Corre el control sobre `target` y devuelve lo que informa. */
function check(target: string): Violation[] {
  const reported: Violation[] = [];
  checkOperationAuthorization(target, (violation) => {
    reported.push(violation);
  });
  return reported;
}

const findingOf = (file: string): Violation | undefined => findings.find((v) => v.file === `${USE_CASES}/${file}`);

beforeAll(() => {
  root = makeRepoCopy();
  write(PORTS, FIXTURE_PORTS);
  for (const [file, body] of Object.entries(USE_CASE_BODIES)) {
    write(`${USE_CASES}/${file}`, useCase(body));
  }
  write(`${USE_CASES}/nested/deeper/NestedWrite.ts`, useCase("    return this.writer.truncate('t');\n"));
  write(`${USE_CASES}/Declarations.d.ts`, 'export declare const ignored: number;\n');
  findings = check(root);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the architecture check rejects a use case that writes without the authorizer', () => {
  it.each([
    'WritesWithoutAuthorizer.ts',
    'DiscardsAuthorization.ts',
    'VoidsAuthorization.ts',
    'DestructuredWrite.ts',
    'BracketWrite.ts',
    'CallWrite.ts',
    'CallbackWrite.ts',
    'InheritedWrite.ts',
    'ClassWrite.ts',
    'LookalikeAuthorizer.ts',
    'nested/deeper/NestedWrite.ts',
  ])('reports %s', (file) => {
    expect(findingOf(file)).toMatchObject({ rule: 'write-without-authorization' });
    expect(findingOf(file)?.message).toContain('OperationAuthorizer');
  });

  it('points at the first write of the file', () => {
    expect(findingOf('WritesWithoutAuthorizer.ts')?.line).toBe(BODY_LINE);
    expect(findingOf('DiscardsAuthorization.ts')?.line).toBe(BODY_LINE + 1);
  });

  it('reports a use case that does not compile instead of passing it', () => {
    expect(findingOf('NotCompiling.ts')).toMatchObject({ rule: 'use-case-does-not-compile', line: BODY_LINE });
  });
});

describe('the architecture check accepts a use case that calls the authorizer or does not write', () => {
  it.each(['WritesWithAuthorizer.ts', 'AuthorizesThenDelegates.ts', 'ReadsOnly.ts'])('passes %s', (file) => {
    expect(findingOf(file)).toBeUndefined();
  });

  it('reports nothing else: no port, declaration file or other file of the tree', () => {
    expect(findings.map((v) => v.file).toSorted()).toStrictEqual(
      [
        'BracketWrite.ts',
        'CallWrite.ts',
        'CallbackWrite.ts',
        'ClassWrite.ts',
        'DestructuredWrite.ts',
        'DiscardsAuthorization.ts',
        'InheritedWrite.ts',
        'LookalikeAuthorizer.ts',
        'NotCompiling.ts',
        'VoidsAuthorization.ts',
        'WritesWithoutAuthorizer.ts',
        'nested/deeper/NestedWrite.ts',
      ].map((file) => `${USE_CASES}/${file}`),
    );
  });
});

describe('the architecture check on the repository', () => {
  it('finds no use case of the repository writing without the authorizer', () => {
    expect(check(REPO_ROOT)).toStrictEqual([]);
  });

  it('fails loudly instead of passing when the marker port is gone', () => {
    const copy = makeRepoCopy();
    try {
      rmSync(join(copy, 'src/backend/application/ports/DatabaseMutationPort.ts'));
      mkdirSync(join(copy, USE_CASES), { recursive: true });
      writeFileSync(join(copy, USE_CASES, 'Any.ts'), 'export const any = 1;\n');
      expect(() => check(copy)).toThrow(/DatabaseMutationPort/u);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});
