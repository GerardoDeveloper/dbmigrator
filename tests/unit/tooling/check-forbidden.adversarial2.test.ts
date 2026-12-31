// Pruebas adversariales de check:forbidden, ronda 2 (001 T007, reescritura sobre el parser de TypeScript): la causa de
// cada corrección y no solo la entrada de la ronda 1. Por un lado, código TS legítimo y realista del producto (un plan
// que saltea tablas, un iterador propio con skip, un componente de Angular con template en línea, comentarios largos en
// castellano) que no tiene que marcarse. Por otro, formas de escribir en stdout o de saltear una prueba que ninguna
// puerta de verify (ESLint ni check:forbidden) atrapa. Todo corre sobre un árbol temporal, una sola vez.
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

// Código legítimo: archivo → contenido. Ninguno rompe una regla de §28.3 ni de 012 FR-005.
const LEGITIMATE: Readonly<Record<string, string>> = {
  // Un plan de migración con la lista de tablas que se saltean: «skip» es un dato del dominio, no una prueba salteada.
  'src/backend/domain/plan.ts':
    'export interface Plan {\n  readonly skip: ReadonlySet<string>;\n}\n\n' +
    'export const isSkipped = (plan: Plan, table: string): boolean => plan.skip.has(table);\n',
  // Iterador propio de lib con un método skip que se usa a sí mismo.
  'src/backend/lib/cursor/cursor.ts':
    'export class Cursor {\n  #position = 0;\n\n  skip(count: number): this {\n    this.#position += count;\n' +
    '    return this;\n  }\n\n  skipTwice(count: number): this {\n    return this.skip(count).skip(count);\n  }\n}\n',
  // Filtro de tablas con un método only («solo estas tablas») de la UI de selección.
  'src/backend/domain/table-filter.ts':
    'export interface TableFilter {\n  only(names: readonly string[]): TableFilter;\n}\n\n' +
    'export const restrict = (filter: TableFilter, names: readonly string[]): TableFilter => filter.only(names);\n',
  // Lista de pendientes de un reporte: «todo» como nombre de propiedad.
  'src/backend/domain/checklist.ts':
    'export interface Checklist {\n  readonly todo: readonly string[];\n}\n\n' +
    'export const pendingCount = (list: Checklist): number => list.todo.length;\n',
  // Componente de shared-ui con template en línea (OnPush = 0 sin importar el enum).
  'src/frontend/shared-ui/atoms/badge/badge.component.ts':
    "import { Component, input } from '@angular/core';\n\n" +
    '@Component({\n  selector: \'dbm-badge\',\n  template: `<span class="badge">{{ label() }}</span>`,\n' +
    '  changeDetection: 0,\n})\nexport class BadgeComponent {\n  readonly label = input.required<string>();\n}\n',
  // Su prueba aislada (015 T032 (c)): sin ella, el componente de shared-ui no es código legítimo.
  'src/frontend/shared-ui/atoms/badge/badge.component.spec.ts':
    "import { TestBed } from '@angular/core/testing';\nimport { expect, it } from 'vitest';\n\n" +
    "import { BadgeComponent } from './badge.component';\n\n" +
    "it('renders the badge', () => {\n  expect(TestBed.createComponent(BadgeComponent).nativeElement).toBeTruthy();\n});\n",
  // Comentario largo en castellano que nombra las palabras de las reglas en prosa.
  'src/backend/application/copy-batches.ts':
    '/**\n * Recorre todo el lote y saltea (skip) las filas que ya se copiaron; solo (only) reintenta las que el usuario\n' +
    ' * marcó. Todos los pasos quedan en la traza: nada se escribe en la consola ni se usa console.log, y no hace falta\n' +
    ' * ninguna directiva que apague el compilador.\n */\nexport const copied = (rows: number, skipped: number): number => rows - skipped;\n',
  // Expresión regular y plantillas anidadas con esas palabras adentro.
  'src/backend/lib/text/patterns.ts':
    'export const STEP = /^(?:skip|only|todo)\\.(\\d+)$/u;\n' +
    'export const label = (a: string, b: string): string => `x ${`y ${a}.skip`} ${b}.only`;\n',
  // La prueba del iterador propio: llama al skip del cursor, no saltea ninguna prueba.
  'tests/unit/lib/cursor.test.ts':
    "import { describe, expect, it } from 'vitest';\n\nimport { Cursor } from '../../../src/backend/lib/cursor/cursor.ts';\n\n" +
    "describe('Cursor', () => {\n  it('skips rows', () => {\n    expect(new Cursor().skip(2)).toBeInstanceOf(Cursor);\n  });\n});\n",
};

// Formas de saltear una prueba o escribir en stdout: archivo → contenido.
// Los casos «todo-option» ({ todo: true }) y «context-skip» (skip del contexto) pasaron, con el mismo código, a
// skipped-tests.test.ts: los atrapa el control en tiempo de ejecución, que corre Vitest de verdad (devolución 2, A3/M1).
const BYPASSES: Readonly<Record<string, string>> = {
  // stdout de core por un alias de console.
  'src/backend/main/alias.ts': 'const out = console;\nout.log(1);\n',
  // stdout por una desestructuración en una asignación (no en una declaración).
  'src/backend/main/assign.ts':
    "let write: (m: string) => void = () => undefined;\n({ log: write } = console);\nwrite('x');\n",
  // stdout por console tomado con corchetes desde globalThis.
  'src/backend/main/element.ts': "globalThis['console'].log(1);\n",
};

let checkStderr = '';
let checkStatus: number | null = null;
let root = '';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });

// Reglas de ESLint del repositorio que saltan en el archivo (lo mismo que `npm run lint`, sin tipos).
async function eslintRules(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

const forbiddenLines = (file: string): string[] =>
  checkStderr.split('\n').filter((line) => line.startsWith(`${file}:`));

beforeAll(() => {
  root = makeTree({ ...LEGITIMATE, ...BYPASSES });
  const run = runNode('scripts/check-forbidden.ts', ['--root', root]);
  checkStderr = run.stderr;
  checkStatus = run.status;
});

afterAll(removeTrees);

describe('check:forbidden does not flag legitimate product code', () => {
  it('runs on the tree (control: the bypass files exist in the same tree)', () => {
    expect(checkStatus).not.toBeNull();
  });

  it.each(Object.keys(LEGITIMATE))('reports nothing in %s', (file) => {
    expect(forbiddenLines(file)).toEqual([]);
  });
});

describe('verify gates catch every skipped test and every stdout write', () => {
  it.each(Object.entries(BYPASSES))('ESLint or check:forbidden reports %s', async (file, code) => {
    const lint = await eslintRules(file, code);
    const relevant = lint.filter((rule) => rule === 'no-console' || rule.startsWith('vitest/'));

    expect([...relevant, ...forbiddenLines(file)]).not.toEqual([]);
  });
});
