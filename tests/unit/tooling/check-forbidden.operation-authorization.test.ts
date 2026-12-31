// Control operation-authorization de check:forbidden (001 T059, NC-001.9): lo que el compilador no ve. Todo miembro de
// una interfaz marcada con DatabaseMutationPort declara `permit: Permit<'acción'>` al final; la marca va solo en el
// extends de una interfaz; fuera de application/policies/ y de tests/support/ ninguna aserción fabrica un permiso ni
// le quita el tipo a un puerto marcado. El árbol se analiza una sola vez: armar el programa de TypeScript es lo caro.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { checkOperationAuthorization } from '../../../scripts/check-forbidden/operation-authorization.ts';
import type { Violation } from '../../../scripts/check-forbidden/types.ts';

import { lineOf, makeAuthorizationTree, removeAuthorizationTrees } from './authorization-tree.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const PORTS_FILE = 'src/backend/application/ports/FixturePorts.ts';
const PORTS = `import type { DatabaseMutationPort } from '@application/ports/DatabaseMutationPort';
import type { DatabaseMutationPort as Marker } from '@application/ports/DatabaseMutationPort';
import type { OperationAction, Permit } from '@application/ports/OperationAuthorizer';

export interface GoodWriter extends DatabaseMutationPort {
  insertRows(table: string, signal: AbortSignal, permit: Permit<'write'>): Promise<void>;
  truncate: (table: string, permit: Permit<'truncate'>) => Promise<void>;
  put(table: string, permit: Permit<'write'>): Promise<void>;
  put(table: string, rows: number, permit: Permit<'write'>): Promise<void>;
}
export interface Cleaner extends DatabaseMutationPort {
  cleanup(): Promise<void>;
  permitFirst(permit: Permit<'delete'>, table: string): Promise<void>;
  optionalPermit(table: string, permit?: Permit<'delete'>): Promise<void>;
  otherName(table: string, grant: Permit<'rename'>): Promise<void>;
  anyAction(table: string, permit: Permit<OperationAction>): Promise<void>;
  readonly label: string;
  capabilities(): { readonly bulk: boolean };
}
export interface InheritsGood extends GoodWriter {
  swap(table: string, permit: Permit<'rename'>): Promise<void>;
}
export interface InheritsCleaner extends Cleaner {
  drop(table: string, permit: Permit<'delete'>): Promise<void>;
}
interface Closable {
  close(): Promise<void>;
}
type WriterAndClosable = GoodWriter & Closable;
export interface ComposedWriter extends WriterAndClosable {
  swap(table: string, permit: Permit<'rename'>): Promise<void>;
}
export interface RenamedMarker extends Marker {
  drop(table: string): Promise<void>;
}
export type AliasWriter = DatabaseMutationPort & { drop(): Promise<void> };
export class ClassWriter implements DatabaseMutationPort {
  drop(): Promise<void> {
    return Promise.resolve();
  }
}
export interface Reader {
  countRows(table: string): Promise<bigint>;
}
`;

const FORGE_HEADER = `import type { Permit } from '@application/ports/OperationAuthorizer';
import type { GoodWriter } from '@application/ports/FixturePorts';
import type { ProfileId } from '@domain/value-objects/Identifier';
import type { Result } from '@shared/result';

type Alias = Permit<'write'>;
export const sink: unknown[] = [];
export function forge(writer: GoodWriter): void {
`;
const forge = (body: string): string => `${FORGE_HEADER}${body}}\n`;
const USE_CASES = 'src/backend/application/use-cases/fixture';

const ASSERTIONS: Readonly<Record<string, string>> = {
  [`${USE_CASES}/ForgeAs.ts`]: forge("  sink.push({} as Permit<'write'>, writer);\n"),
  [`${USE_CASES}/ForgeResult.ts`]: forge("  sink.push({} as Result<Permit<'write'>, never>, writer);\n"),
  [`${USE_CASES}/ForgeAlias.ts`]: forge('  sink.push({} as unknown as Alias, writer);\n'),
  [`${USE_CASES}/ForgeNever.ts`]: forge('  sink.push({} as never, writer);\n'),
  [`${USE_CASES}/ForgeAngle.ts`]: forge("  sink.push(<Permit<'write'>>{}, writer);\n"),
  [`${USE_CASES}/CastPort.ts`]: forge('  sink.push(writer as unknown as { drop(): Promise<void> });\n'),
  [`${USE_CASES}/Brands.ts`]: forge("  sink.push('x' as ProfileId, [1] as const, writer);\n"),
  ['src/backend/application/policies/FixtureMint.ts']: forge("  sink.push({} as Permit<'write'>, writer);\n"),
  ['tests/support/fixture-permit.ts']: forge("  sink.push({} as Permit<'write'>, writer);\n"),
  ['tests/unit/fixture-forge.ts']: forge("  sink.push({} as Permit<'write'>, {} as never, writer);\n"),
};

let findings: readonly Violation[] = [];

/** Corre el control sobre `target` y devuelve lo que informa. */
function check(target: string): Violation[] {
  const reported: Violation[] = [];
  checkOperationAuthorization(target, (violation) => {
    reported.push(violation);
  });
  return reported;
}

const at = (file: string, text: string, content: string): string => `${file}:${String(lineOf(content, text))}`;
const portAt = (text: string): string => at(PORTS_FILE, text, PORTS);
const rulesAt = (rule: string): string[] =>
  findings.filter((v) => v.rule === rule).map((v) => `${v.file}:${String(v.line)}`);

beforeAll(() => {
  findings = check(makeAuthorizationTree({ [PORTS_FILE]: PORTS, ...ASSERTIONS }));
});

afterAll(() => {
  removeAuthorizationTrees();
});

describe('every member of a mutation port declares the permit', () => {
  it('reports each member without a last required permit of one action, and nothing else', () => {
    expect(rulesAt('mutation-member-without-permit')).toStrictEqual([
      portAt('cleanup()'),
      portAt('permitFirst('),
      portAt('optionalPermit('),
      portAt('otherName('),
      portAt('anyAction('),
      portAt('readonly label'),
      portAt('capabilities()'),
      portAt('interface ComposedWriter'),
      portAt('drop(table: string): Promise<void>'),
    ]);
  });

  it('tells how to fix it', () => {
    expect(findings.find((v) => v.rule === 'mutation-member-without-permit')?.message).toContain(
      "permit: Permit<'acción'>",
    );
  });
});

describe('the marker only goes in the extends of an interface', () => {
  it('reports the marker in an alias and in a class', () => {
    expect(rulesAt('mutation-marker-outside-interface')).toStrictEqual([
      portAt('DatabaseMutationPort & {'),
      portAt('DatabaseMutationPort {\n  drop()'),
    ]);
  });
});

describe('nobody outside the authorizer and the test doubles forges a permit', () => {
  it('reports assertions to a permit, to a type that holds one, to an alias of one and to never', () => {
    expect(rulesAt('permit-forged')).toStrictEqual(
      [
        [`${USE_CASES}/ForgeAlias.ts`, '{} as unknown as Alias'],
        [`${USE_CASES}/ForgeAngle.ts`, "<Permit<'write'>>{}"],
        [`${USE_CASES}/ForgeAs.ts`, "{} as Permit<'write'>"],
        [`${USE_CASES}/ForgeNever.ts`, '{} as never'],
        [`${USE_CASES}/ForgeResult.ts`, "{} as Result<Permit<'write'>, never>"],
        ['tests/unit/fixture-forge.ts', "{} as Permit<'write'>"],
      ].map(([file = '', text = '']) => at(file, text, ASSERTIONS[file] ?? '')),
    );
  });

  it('reports a cast that strips the permit off a mutation port', () => {
    expect(rulesAt('mutation-port-cast')).toStrictEqual([
      at(`${USE_CASES}/CastPort.ts`, 'writer as unknown', ASSERTIONS[`${USE_CASES}/CastPort.ts`] ?? ''),
    ]);
  });
});

describe('the control on the repository', () => {
  it('finds nothing in the repository', () => {
    expect(check(REPO_ROOT)).toStrictEqual([]);
  });

  it('skips a tree without ports, where nothing can take a permit', () => {
    const bare = mkdtempSync(join(tmpdir(), 'dbm-authorization-bare-'));
    try {
      mkdirSync(join(bare, 'src/backend/lib/clamp'), { recursive: true });
      mkdirSync(join(bare, 'src/backend/application'), { recursive: true });
      writeFileSync(join(bare, 'src/backend/application/a.ts'), 'export const a = {} as never;\n');
      writeFileSync(join(bare, 'src/backend/lib/clamp/clamp.ts'), 'export const clamp = (n: number): number => n;\n');

      expect(check(bare)).toStrictEqual([]);
    } finally {
      rmSync(bare, { recursive: true, force: true });
    }
  });

  it.each([
    ['DatabaseMutationPort', 'src/backend/application/ports/DatabaseMutationPort.ts'],
    ['Permit', 'src/backend/application/ports/OperationAuthorizer.ts'],
  ])('fails loudly instead of passing when %s is gone', (name, file) => {
    const copy = makeAuthorizationTree({});
    rmSync(join(copy, file));
    mkdirSync(join(copy, USE_CASES), { recursive: true });
    writeFileSync(join(copy, USE_CASES, 'Any.ts'), 'export const any = 1;\n');

    expect(() => check(copy)).toThrow(new RegExp(name, 'u'));
  });
});
