// Control operation-authorization de check:forbidden (001 T059, NC-001.9): lo que el compilador no ve. Todo miembro de
// una interfaz marcada con DatabaseMutationPort (también por `Pick` u `Omit`) declara `permit: Permit<'acción'>` al
// final; la marca va solo en el extends de una interfaz; application/ no tiene aserciones salvo en policies/; en el
// resto, fuera de tests/support/, ninguna aserción fabrica un permiso; y un puerto marcado no se ve como un tipo sin la
// marca. El árbol se analiza una sola vez: armar el programa de TypeScript es lo caro.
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
export interface TrimmedWriter extends Omit<GoodWriter, 'insertRows'> {
  wipe(table: string): Promise<void>;
}
export interface OmittedWriter extends Omit<GoodWriter, 'put'> {
  rename(table: string, permit: Permit<'rename'>): Promise<void>;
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
export const writers: GoodWriter[] = [];
export function forge(writer: GoodWriter): void {
`;
const forge = (body: string): string => `${FORGE_HEADER}${body}  writers.push(writer);\n}\n`;
const USE_CASES = 'src/backend/application/use-cases/fixture';
// Fuera de application/ se permiten aserciones, pero no las que fabrican un permiso.
const ADAPTERS = 'src/backend/infrastructure/fixture';

const ASSERTIONS: Readonly<Record<string, string>> = {
  [`${USE_CASES}/AnyCast.ts`]: forge("  sink.push('x' as ProfileId, <ProfileId>'y', [1] as const);\n"),
  [`${USE_CASES}/GenericCast.ts`]: forge('  const cast = <T,>(value: unknown): T => value as T;\n  sink.push(cast);\n'),
  [`${ADAPTERS}/ForgeAs.ts`]: forge("  sink.push({} as Permit<'write'>);\n"),
  [`${ADAPTERS}/ForgeResult.ts`]: forge("  sink.push({} as Result<Permit<'write'>, never>);\n"),
  [`${ADAPTERS}/ForgeAlias.ts`]: forge('  sink.push({} as unknown as Alias);\n'),
  [`${ADAPTERS}/ForgeNever.ts`]: forge('  sink.push({} as never);\n'),
  [`${ADAPTERS}/ForgeAngle.ts`]: forge("  sink.push(<Permit<'write'>>{});\n"),
  [`${ADAPTERS}/Brands.ts`]: forge("  sink.push('x' as ProfileId, [1] as const);\n"),
  ['src/backend/application/policies/FixtureMint.ts']: forge("  sink.push({} as Permit<'write'>);\n"),
  ['tests/support/fixture-permit.ts']: forge("  sink.push({} as Permit<'write'>);\n"),
  ['tests/unit/fixture-forge.ts']: forge("  sink.push({} as Permit<'write'>, {} as never);\n"),
};

// Un puerto marcado visto como un tipo sin la marca, y los usos que conservan la marca.
const WIDENING_HEADER = `import type { GoodWriter, InheritsGood } from '@application/ports/FixturePorts';

type Loose = { truncate(table: string, permit: unknown): Promise<void> };
const take = (target: Loose): Loose => target;
const keep = (target: GoodWriter | undefined): GoodWriter | undefined => target;
export function widen(writer: InheritsGood): unknown {
`;
const WIDENING_FILE = `${ADAPTERS}/Widening.ts`;
const WIDENING = `${WIDENING_HEADER}  const loose: Loose = writer;
  const opaque: unknown = writer;
  const cast = writer as unknown as Loose;
  const kept: GoodWriter = writer;
  void [loose, opaque, cast, kept, keep(writer), writer.truncate];
  return take((writer));
}
`;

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
  findings = check(makeAuthorizationTree({ [PORTS_FILE]: PORTS, [WIDENING_FILE]: WIDENING, ...ASSERTIONS }));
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
      portAt('wipe('),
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
  it('reports every assertion in application/ but `as const`, also a generic one', () => {
    const anyCast = ASSERTIONS[`${USE_CASES}/AnyCast.ts`] ?? '';
    const genericCast = ASSERTIONS[`${USE_CASES}/GenericCast.ts`] ?? '';

    expect(findings.filter((v) => v.rule === 'application-type-assertion').map((v) => v.file)).toStrictEqual([
      `${USE_CASES}/AnyCast.ts`,
      `${USE_CASES}/AnyCast.ts`,
      `${USE_CASES}/GenericCast.ts`,
    ]);
    expect(rulesAt('application-type-assertion')).toStrictEqual([
      at(`${USE_CASES}/AnyCast.ts`, "'x' as", anyCast),
      at(`${USE_CASES}/AnyCast.ts`, '<ProfileId>', anyCast),
      at(`${USE_CASES}/GenericCast.ts`, 'value as T', genericCast),
    ]);
  });

  it('reports assertions to a permit, to a type that holds one, to an alias of one and to never elsewhere', () => {
    expect(rulesAt('permit-forged')).toStrictEqual(
      [
        [`${ADAPTERS}/ForgeAlias.ts`, '{} as unknown as Alias'],
        [`${ADAPTERS}/ForgeAngle.ts`, "<Permit<'write'>>{}"],
        [`${ADAPTERS}/ForgeAs.ts`, "{} as Permit<'write'>"],
        [`${ADAPTERS}/ForgeNever.ts`, '{} as never'],
        [`${ADAPTERS}/ForgeResult.ts`, "{} as Result<Permit<'write'>, never>"],
        ['tests/unit/fixture-forge.ts', "{} as Permit<'write'>"],
      ].map(([file = '', text = '']) => at(file, text, ASSERTIONS[file] ?? '')),
    );
  });
});

describe('a mutation port is never seen as a type without the marker', () => {
  it('reports an assignment, a cast and an argument to an unmarked type, and keeps marked or optional ones', () => {
    const widenAt = (text: string): string => at(WIDENING_FILE, text, WIDENING);

    expect(rulesAt('mutation-port-widened')).toStrictEqual([
      widenAt('Loose = writer'),
      widenAt('unknown = writer'),
      widenAt('writer as unknown'),
      widenAt('take((writer))'),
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
