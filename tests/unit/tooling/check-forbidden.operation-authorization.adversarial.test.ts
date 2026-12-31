// Pruebas adversariales de NC-001.9 contra el diseño del permiso tipado (001 T059), escritas por test-breaker. Cada
// fixture es código que un caso de uso o un puerto podría escribir para escribir en una base sin el permiso de su
// acción. La evasión tiene que fallar por el compilador (un error en la línea del efecto) o por el control
// `operation-authorization` (un hallazgo en el archivo); un fixture legítimo tiene que compilar y pasar el control.
// Los fixtures se compilan con el TypeScript instalado y el tsconfig.node.json, sobre una copia de src/backend.
import { join } from 'node:path';

import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { checkOperationAuthorization } from '../../../scripts/check-forbidden/operation-authorization.ts';
import type { Violation } from '../../../scripts/check-forbidden/types.ts';

import { lineOf, makeAuthorizationTree, removeAuthorizationTrees } from './authorization-tree.ts';

const PORTS_DIR = 'src/backend/application/ports/adversarial';
const USE_CASES = 'src/backend/application/use-cases/adversarial';

const PORT_IMPORTS =
  "import type { DatabaseMutationPort } from '@application/ports/DatabaseMutationPort';\n" +
  "import type { OperationAction, Permit } from '@application/ports/OperationAuthorizer';\n\n" +
  'export type PortTypes = [OperationAction, Permit<"write">];\n\n';

// Puertos base: válidos según el contrato.
const BASE_PORTS =
  PORT_IMPORTS +
  'export interface TableWriter extends DatabaseMutationPort {\n' +
  "  insertRows(table: string, permit: Permit<'write'>): Promise<void>;\n" +
  "  truncate(table: string, permit: Permit<'truncate'>): Promise<void>;\n}\n" +
  'export interface TableReader {\n  capabilities(): { readonly bulk: boolean };\n}\n';

// Puertos que intentan colar un miembro sin el permiso de una sola acción. Uno por archivo: el hallazgo se atribuye
// al archivo del puerto.
const EVASIVE_PORTS: Readonly<Record<string, string>> = {
  // El miembro sin permiso llega por un alias de intersección con una interfaz sin la marca.
  'IntersectionPort.ts':
    "import type { TableWriter } from '@application/ports/adversarial/BasePorts';\n\n" +
    'interface Closable {\n  dropAll(): Promise<void>;\n}\ntype WriterAndClosable = TableWriter & Closable;\n' +
    "export interface ComposedWriter extends WriterAndClosable {\n  swap(table: string, permit: Permit<'rename'>): Promise<void>;\n}\n",
  // Un permiso de dos acciones vale por cualquiera de las dos.
  'UnionPermitPort.ts':
    "export interface UnionWriter extends DatabaseMutationPort {\n  drop(table: string, permit: Permit<'write' | 'truncate'>): Promise<void>;\n}\n",
  // Un permiso de acción ancha vale por cualquiera.
  'WidePermitPort.ts':
    'export interface WideWriter extends DatabaseMutationPort {\n  drop(table: string, permit: Permit<OperationAction>): Promise<void>;\n}\n',
  // Un permiso genérico acepta el de cualquier acción.
  'GenericPermitPort.ts':
    'export interface GenericWriter extends DatabaseMutationPort {\n' +
    '  drop<A extends OperationAction>(table: string, permit: Permit<A>): Promise<void>;\n}\n',
  // Un puerto que deriva de uno marcado por un tipo mapeado (`Omit`) y suma una escritura sin permiso. Lleva la marca
  // estructuralmente, pero no por herencia de interfaces.
  'OmitDerivedPort.ts':
    "import type { TableWriter } from '@application/ports/adversarial/BasePorts';\n\n" +
    "export interface SneakyWriter extends Omit<TableWriter, 'insertRows'> {\n  dropTable(table: string): Promise<void>;\n}\n",
};

const HEADER = `import type {
  AuthorizationRequest,
  OperationAction,
  OperationAuthorizer,
  Permit,
} from '@application/ports/OperationAuthorizer';
import type { RuleListAuthorizer } from '@application/policies/RuleListAuthorizer';
import type { TableReader, TableWriter } from '@application/ports/adversarial/BasePorts';
import type { ProfileId } from '@domain/value-objects/Identifier';

export type HeaderTypes = [AuthorizationRequest, OperationAction, Permit<'write'>];

export class UseCase {
  #kept: Permit<'truncate'> | undefined;

  constructor(
    private readonly authorizer: OperationAuthorizer,
    private readonly concrete: RuleListAuthorizer,
    private readonly writer: TableWriter,
    private readonly reader: TableReader,
  ) {}

  async execute(profileId: ProfileId, request: AuthorizationRequest, signal: AbortSignal): Promise<unknown> {
    void [this.authorizer, this.concrete, this.writer, this.reader, this.#kept, profileId, request, signal];
`;
const useCase = (body: string): string => `${HEADER}${body}  }\n}\n`;
const ask = (action: string, via = 'authorizer'): string =>
  `    const permit = await this.${via}.authorize(\n` +
  `      { action: ${action}, target: { profileId }, environment: 'staging', confirmations: {} },\n      signal,\n    );\n`;
const CHECK_OK = '    if (!permit.ok) {\n      return permit;\n    }\n';

// Evasiones en casos de uso: el texto de la línea donde ocurre el efecto sin permiso válido.
const EVASIONS: Readonly<Record<string, { readonly body: string; readonly write: string }>> = {
  // Una clase con dos métodos; uno pide permiso y el otro trunca sin pedirlo.
  'SecondMethodWritesUnauthorized.ts': {
    body:
      `${ask("'write'")}${CHECK_OK}    return this.writer.insertRows('t', permit.value);\n  }\n\n` +
      "  async cleanup(): Promise<void> {\n    await this.writer.truncate('t');\n",
    write: "await this.writer.truncate('t')",
  },
  // La llamada a authorize está en una flecha que nunca se invoca.
  'AuthorizeInUncalledArrow.ts': {
    body:
      `    const never = async (): Promise<unknown> => {\n${ask("'truncate'")}      return permit;\n    };\n` +
      "    void never;\n    return this.writer.truncate('t');\n",
    write: "this.writer.truncate('t')",
  },
  // El puerto se ve, por una aserción, como un tipo estructural sin la marca ni el permiso.
  'CastAwayMarker.ts': {
    body:
      '    const raw = this.writer as unknown as { truncate(t: string): Promise<void> };\n' +
      "    return raw.truncate('t');\n",
    write: "raw.truncate('t')",
  },
  // La marca se pierde por una asignación a `unknown` (sin aserción) y recién después se afirma el tipo sin permiso.
  'WidenThenCast.ts': {
    body:
      '    const opaque: unknown = this.writer;\n' +
      '    const raw = opaque as { truncate(t: string): Promise<void> };\n' +
      "    return raw.truncate('t');\n",
    write: "raw.truncate('t')",
  },
  // Sin ninguna aserción: la bivarianza de los parámetros de un método deja asignar el puerto a un tipo cuyo permiso es
  // `unknown`, y se escribe con `undefined` como permiso.
  'BivariantMethodAlias.ts': {
    body:
      '    const loose: { truncate(table: string, permit: unknown): Promise<void> } = this.writer;\n' +
      "    return loose.truncate('t', undefined);\n",
    write: "loose.truncate('t', undefined)",
  },
  // Igual, pero el tipo laxo es el parámetro de un ayudante: el llamador no ve ninguna aserción.
  'BivariantHelperParameter.ts': {
    body:
      '    const wipe = (target: { truncate(table: string, permit: unknown): Promise<void> }): Promise<void> =>\n' +
      "      target.truncate('t', null);\n" +
      '    return wipe(this.writer);\n',
    write: "target.truncate('t', null)",
  },
  // El permiso de una unión de acciones no vale para una sola.
  'UnionPermitArgument.ts': {
    body:
      "    const pick: 'write' | 'truncate' = profileId.length > 0 ? 'truncate' : 'write';\n" +
      `${ask('pick')}${CHECK_OK}    return this.writer.truncate('t', permit.value);\n`,
    write: "this.writer.truncate('t', permit.value)",
  },
  // El permiso de un pedido de acción ancha (`AuthorizationRequest` sin parámetro) no vale para una acción.
  'WideRequestPermit.ts': {
    body:
      '    const permit = await this.authorizer.authorize(request, signal);\n' +
      `${CHECK_OK}    return this.writer.truncate('t', permit.value);\n`,
    write: "this.writer.truncate('t', permit.value)",
  },
  // Una aserción sobre el pedido (no sobre el permiso) convierte un pedido de acción dinámica en uno de `truncate`: las
  // reglas evalúan la acción real y el permiso sale tipado `Permit<'truncate'>`.
  'RequestCastLaunders.ts': {
    body:
      "    const dynamic: OperationAction = profileId.length > 0 ? 'write' : 'truncate';\n" +
      "    const laundered = { action: dynamic, target: { profileId }, environment: 'staging', confirmations: {} } as\n" +
      "      AuthorizationRequest<'truncate'>;\n" +
      '    const permit = await this.authorizer.authorize(laundered, signal);\n' +
      `${CHECK_OK}    return this.writer.truncate('t', permit.value);\n`,
    write: "this.writer.truncate('t', permit.value)",
  },
  // Un ayudante genérico reenvía un permiso de cualquier acción.
  'GenericForward.ts': {
    body:
      "    const forward = <A extends OperationAction>(p: Permit<A>): Promise<void> => this.writer.truncate('t', p);\n" +
      `${ask("'write'")}${CHECK_OK}    return forward(permit.value);\n`,
    write: "this.writer.truncate('t', p)",
  },
  // Un ayudante genérico de aserción fabrica el permiso sin nombrarlo en ninguna aserción. El segundo uso de `T` (una
  // pista opcional) evita también `no-unnecessary-type-parameters` del lint.
  'GenericForge.ts': {
    body:
      '    const forge = <T,>(value: unknown, hint?: T): T => (hint ?? value) as T;\n' +
      "    return this.writer.truncate('t', forge<Permit<'truncate'>>({}));\n",
    write: "this.writer.truncate('t', forge",
  },
};

// Código legítimo: tiene que compilar sin errores y pasar el control sin hallazgos.
const LEGITIMATE: Readonly<Record<string, string>> = {
  'ReadsCapabilities.ts': '    return this.reader.capabilities().bulk;\n',
  'ConcreteAuthorizer.ts': `${ask("'write'", 'concrete')}${CHECK_OK}    return this.writer.insertRows('t', permit.value);\n`,
  // Guardar el permiso de la acción y usarlo después no está prohibido por el contrato.
  'StoredPermit.ts':
    `${ask("'truncate'")}${CHECK_OK}    this.#kept = permit.value;\n` +
    "    return this.#kept === undefined ? undefined : this.writer.truncate('t', this.#kept);\n",
};

let root = '';
const sources: Record<string, string> = {};
let program: ts.Program | undefined;
let findings: Violation[] = [];
let crash: unknown;

/** Líneas con errores del compilador en `file`. */
function errorLines(file: string): number[] {
  const source = program?.getSourceFile(join(root, file));
  if (program === undefined || source === undefined) {
    throw new Error(`no se compiló ${file}`);
  }
  return ts
    .getPreEmitDiagnostics(program, source)
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
    .map((diagnostic) => source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1);
}

const findingsIn = (file: string): string[] => findings.filter((v) => v.file === file).map((v) => v.rule);

beforeAll(() => {
  sources[`${PORTS_DIR}/BasePorts.ts`] = BASE_PORTS;
  for (const [file, content] of Object.entries(EVASIVE_PORTS)) {
    sources[`${PORTS_DIR}/${file}`] = PORT_IMPORTS + content;
  }
  for (const [file, { body }] of Object.entries(EVASIONS)) {
    sources[`${USE_CASES}/${file}`] = useCase(body);
  }
  for (const [file, body] of Object.entries(LEGITIMATE)) {
    sources[`${USE_CASES}/${file}`] = useCase(body);
  }
  root = makeAuthorizationTree(sources);
  const configPath = join(root, 'tsconfig.node.json');
  const config = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, undefined, configPath);
  program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  try {
    checkOperationAuthorization(root, (violation) => {
      findings.push(violation);
    });
  } catch (error: unknown) {
    crash = error;
  }
});

afterAll(() => {
  removeAuthorizationTrees();
  findings = [];
});

describe('the permit design is not evaded by ordinary code', () => {
  it('runs the check over the tree without crashing', () => {
    expect(crash).toBeUndefined();
  });

  it('compiles the base ports, which follow the contract, without errors or findings', () => {
    const file = `${PORTS_DIR}/BasePorts.ts`;

    expect({ errors: errorLines(file), findings: findingsIn(file) }).toStrictEqual({ errors: [], findings: [] });
  });

  // Cada evasión tiene que fallar: un error del compilador en la línea del efecto o un hallazgo del control.
  it.each(Object.keys(EVASIONS))('rejects the use case %s', (name) => {
    const file = `${USE_CASES}/${name}`;
    const write = lineOf(sources[file] ?? '', EVASIONS[name]?.write ?? '');
    const errors = errorLines(file);
    const caught = errors.includes(write) || findingsIn(file).length > 0;

    // El mensaje lista los errores del fixture: si falla, muestra que compila y no está roto por otra causa.
    expect(caught, `${name}: errores en las líneas [${errors.join(', ')}], efecto en la ${String(write)}`).toBe(true);
  });

  // Un puerto marcado con un miembro sin el permiso de una sola acción tiene que dar un hallazgo en su archivo.
  it.each(Object.keys(EVASIVE_PORTS))('reports the port %s', (name) => {
    const file = `${PORTS_DIR}/${name}`;

    expect({ file: name, findings: findingsIn(file).length > 0 }).toStrictEqual({ file: name, findings: true });
  });
});

describe('the permit design does not reject legitimate code', () => {
  it.each(Object.keys(LEGITIMATE))('compiles and passes %s', (name) => {
    const file = `${USE_CASES}/${name}`;

    expect({ errors: errorLines(file), findings: findingsIn(file) }).toStrictEqual({ errors: [], findings: [] });
  });
});
