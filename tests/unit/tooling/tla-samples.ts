// Salidas de tla-ts 0.0.22 para el tla falso de tla-fake.ts (015 T034, FR-043). Cada línea está copiada de una corrida
// real con las banderas de test-tla.sh (fixtures y modelos de prueba, 2026-12-31, Node 24.21.0); se sacaron solo las
// líneas del medio de la traza que no cambian el veredicto. test-tla.real.test.ts comprueba con el tla de verdad que
// las líneas que deciden (las de error y la de estados) siguen siendo estas.

/** Lo que el tla falso imprime y devuelve para un modelo; con `hang`, imprime y no termina hasta recibir una señal. */
export interface FakeAnswer {
  readonly code: number;
  readonly output: string;
  readonly hang?: true;
}

const PREPARE =
  "tla-ts prepares JS.tla for this Node's realm on Node 24.21.0, which takes several seconds; the prebuilt runtime holds another realm";
// Línea de búsqueda terminada sin errores: tla-evidence.awk la exige una sola vez.
const COMPLETED = 'Model checking completed. No error has been found.';
export const ASYNC_SKIPPED = 'tla-ts calls no zero: it is async';
export const ZERO_STATES = '0 states generated, 0 distinct states found, 0 states left on queue.';
export const DEADLOCK_REACHED = 'Error: Deadlock reached.';
export const UNPLANNED = '"unplanned"';
const INVARIANT_ZERO = 'Error: Invariant zero is violated.';

const totals = (generated: number, distinct: number, left = 0): string =>
  `${String(generated)} states generated, ${String(distinct)} distinct states found, ${String(left)} states left on queue.`;

// Cabecera de toda corrida que llegó a compilar el modelo; `initial` es la cantidad de estados iniciales.
const header = (initial: number, before: readonly string[] = []): string[] => [
  PREPARE,
  ...before,
  'TLC2 Version 0.0.22 (rev: tla-ts)',
  'Running breadth-first search Model-Checking with fp 110 and seed -6917843223569977969 with 1 worker on 4 cores with 4480MB heap and 64MB offheap memory [pid: 22] (Linux 6.18.44-fc-v5796 x64, Node.js 24.21.0 64bit, MSBDiskFPSet, DiskStateQueue).',
  'Starting... (2026-12-31 17:19:18)',
  'Computing initial states...',
  `Finished computing initial states: ${String(initial)} distinct state${initial === 1 ? '' : 's'} generated at 2026-12-31 17:19:18.`,
];
const FINISHED = 'Finished in 00s at (2026-12-31 17:19:18)';

// Corrida sin contraejemplo: código 0 con la línea de estados `states`; `after` va antes de la línea final.
const passed = (states: string, before: readonly string[] = [], after: readonly string[] = []): FakeAnswer => ({
  code: 0,
  output: [
    ...header(states === ZERO_STATES ? 0 : 1, before),
    COMPLETED,
    '  Estimates of the probability that TLC did not check all reachable states',
    '  because two distinct states had the same fingerprint:',
    '  calculated (optimistic):  val = 3.3E-19',
    states,
    'The depth of the complete state graph search is 2.',
    ...after,
    FINISHED,
    '',
  ].join('\n'),
});

// Corrida con contraejemplo: el código, las líneas de error, la traza (resumida) y la línea de estados.
interface Counterexample {
  readonly code: number;
  readonly error: readonly string[];
  readonly trace: readonly string[];
  readonly states: string;
}
const failed = ({ code, error, trace, states }: Counterexample): FakeAnswer => ({
  code,
  output: [
    ...header(1),
    ...error,
    'Error: The behavior up to this point is:',
    'State 1: <Initial predicate>',
    ...trace,
    '',
    states,
    'The depth of the complete state graph search is 3.',
    FINISHED,
    '',
  ].join('\n'),
});

/** Salidas reales, por caso. */
export const SAMPLES = {
  holds: passed(totals(5, 3)),
  violated: failed({
    code: 12,
    error: ['Error: Invariant mutualExclusion is violated.'],
    trace: ['/\\ locked = FALSE', '/\\ step = [a |-> "idle", b |-> "idle"]'],
    states: totals(12, 9, 1),
  }),
  deadlock: failed({
    code: 11,
    error: [DEADLOCK_REACHED],
    trace: ['/\\ owner = [first |-> Null, second |-> Null]'],
    states: totals(7, 6, 2),
  }),
  unexpectedThrow: failed({
    code: 14,
    error: [
      'Error: The first argument of Assert evaluated to FALSE; the second argument was:',
      '"count is already at its limit"',
    ],
    trace: [
      'count = 0',
      '',
      'State 2: <increment line 585, col 14 to line 585, col 47 of module ProgramCode>',
      'count = 1',
    ],
    states: totals(4, 3),
  }),
  invariantZero: failed({
    code: 12,
    error: [INVARIANT_ZERO],
    trace: ['n = 0', '', 'State 2: <flip line 701, col 9 to line 701, col 50 of module ProgramCode>', 'n = 1'],
    states: totals(2, 2),
  }),
  counterDeadlock: failed({ code: 11, error: [DEADLOCK_REACHED], trace: ['n = 0'], states: totals(3, 3) }),
  throwsUnplanned: failed({
    code: 14,
    error: ['Error: The first argument of Assert evaluated to FALSE; the second argument was:', UNPLANNED],
    trace: ['n = 0', '', 'State 2: <inc line 563, col 8 to line 563, col 41 of module ProgramCode>', 'n = 1'],
    states: totals(2, 2),
  }),
  syntaxError: { code: 255, output: 'TlaTypeScriptError: ../broken-model.tla.ts:2:22 Expression expected.\n' },
  // Los cuatro modelos que tla-ts da por buenos sin haberlos verificado (test-tla.adversarial.test.ts).
  paramInvariant: passed(totals(7, 3), ['tla-ts checks the model up to permutations of W']),
  asyncInvariant: passed(
    totals(3, 2),
    [ASYNC_SKIPPED],
    [
      'tla-ts checks 1 of the 2 functions that async-invariant.tla.ts exports: the lines above say why it calls none of the others',
    ],
  ),
  noInitialState: passed(ZERO_STATES),
  noExports: passed(totals(2, 1)),
  // Un modelo que todavía explora cuando llega la señal o se agota el presupuesto.
  running: { code: 0, output: `${header(1).join('\n')}\n`, hang: true },
} satisfies Record<string, FakeAnswer>;
