// Un tla falso para probar scripts/dev/test-tla.sh sin correr tla-ts (015 T034, ODD «las pruebas de test-tla saturan
// la suite»). El corredor ubica su repositorio por su propia ruta y usa $repo/node_modules/tla-ts/dist/cli.js: acá se
// arma un repositorio temporal con enlaces al script, a tla-evidence.awk y a check-tla-shape.ts reales, y un cli.js
// que imprime y devuelve, por nombre de modelo, lo que dice answers.json (salidas reales de tla-samples.ts). Cada
// llamada queda anotada en calls.log (argumentos y directorio), para comprobar las banderas. Una corrida del falso
// tarda lo que tarda Node en arrancar; una de tla-ts, unos 6 s de CPU.
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { runBounded } from '../../support/bounded-spawn.ts';
import { makeTree, REPO_ROOT } from './fixture-tree.ts';
import { type FakeAnswer, SAMPLES } from './tla-samples.ts';

export const MODELS = 'src/backend/tla-tsTest';
/** Banderas que test-tla.sh tiene que pasarle a tla en cada corrida, y nada más. */
export const TLA_FLAGS = ['-noGenerateSpecTE', '-workers', '1', '-checkDeadlock', '-strictThrows'] as const;
// Archivos del repositorio real que el corredor usa y que el falso enlaza tal cual.
const LINKED = ['scripts/dev/test-tla.sh', 'scripts/dev/tla-evidence.awk', 'scripts/check-tla-shape.ts'] as const;
const DIST = 'node_modules/tla-ts/dist';
// Tope de una prueba de señales: hasta 20 s de espera a que arranque tla, más unos 3 s de la prueba.
const SIGNAL_TIMEOUT_MS = 28_000;
const TLA_VERSION = (
  JSON.parse(readFileSync(join(REPO_ROOT, 'node_modules/tla-ts/package.json'), 'utf8')) as {
    version: string;
  }
).version;
// Sin "type" en su package.json, el cli.js falso es CommonJS. Un modelo sin respuesta sale con 99, que el corredor
// muestra como «código desconocido». Con `hang`, el temporizador lo mantiene vivo hasta la señal (TERM lo termina,
// como a tla-ts).
const FAKE_CLI = `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const model = process.argv[2] ?? '';
fs.appendFileSync(path.join(__dirname, 'calls.log'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }) + '\\n');
const answer = JSON.parse(fs.readFileSync(path.join(__dirname, 'answers.json'), 'utf8'))[path.basename(model)];
if (answer === undefined) {
  process.stderr.write('tla falso: sin respuesta para ' + model + '\\n');
  process.exit(99);
}
process.stdout.write(answer.output);
if (answer.hang) setInterval(() => {}, 1000);
else process.exitCode = answer.code;
`;

/** Una llamada al tla falso. */
export interface FakeCall {
  readonly argv: readonly string[];
  readonly cwd: string;
}

/** Corrida del corredor: código y stdout más stderr. */
export interface Run {
  readonly status: number | null;
  readonly out: string;
}

/**
 * Arma el repositorio falso. `answers` va por nombre de archivo del modelo (sin carpeta).
 *
 * @returns La raíz del repositorio falso; el corredor está en `scripts/dev/test-tla.sh` adentro.
 */
export function makeFakeRepo(answers: Readonly<Record<string, FakeAnswer>>): string {
  const repo = makeTree({
    [`${DIST}/cli.js`]: FAKE_CLI,
    [`${DIST}/answers.json`]: JSON.stringify(answers),
    [`${DIST}/calls.log`]: '',
    'node_modules/tla-ts/package.json': JSON.stringify({ name: 'tla-ts', version: TLA_VERSION }),
  });
  for (const path of LINKED) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    symlinkSync(join(REPO_ROOT, path), join(repo, path));
  }
  return repo;
}

/** Ruta del corredor dentro de un repositorio falso. */
export const scriptOf = (repo: string): string => join(repo, LINKED[0]);

/** Llamadas que recibió el tla falso de `repo`, en el orden en que arrancaron. */
export function fakeCalls(repo: string): FakeCall[] {
  const log = readFileSync(join(repo, DIST, 'calls.log'), 'utf8');
  return log
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as FakeCall);
}

/** Entorno mínimo y propio (L-021): solo PATH y HOME, más el presupuesto si se pide. */
function minimalEnv(home: string, budget?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: home };
  if (budget !== undefined) {
    env['DBM_TLA_BUDGET_SECONDS'] = budget;
  }
  return env;
}

/**
 * Corre `script` sobre un árbol nuevo con `files`, con tope (L-018).
 *
 * @returns El código y la salida, con la raíz del árbol.
 */
export function runOnTree(
  script: string,
  files: Readonly<Record<string, string>>,
  options: { readonly budget?: string | undefined; readonly timeoutMs: number },
): Run & { readonly root: string } {
  const root = makeTree(files);
  const result = runBounded('bash', [script, root], {
    cwd: root,
    env: minimalEnv(root, options.budget),
    timeoutMs: options.timeoutMs,
  });
  return { status: result.status, out: `${result.stdout}\n${result.stderr}`, root };
}

/** Los cuatro fixtures reales del repositorio, por ruta relativa. */
export const FIXTURE_PATHS = ['invariant-violated', 'deadlock', 'unexpected-throw', 'invariant-holds'].map(
  (name) => `${MODELS}/fixtures/${name}.tla.ts`,
);
export const FIXTURES: Readonly<Record<string, string>> = Object.fromEntries(
  FIXTURE_PATHS.map((path) => [path, readFileSync(join(REPO_ROOT, path), 'utf8')]),
);

/**
 * Manda `signal` al corredor `script` mientras tla corre el modelo largo de `root` y devuelve una línea
 * «seen=<n> code=<código> left=<n>»: cuántas corridas del modelo largo había, con qué código salió el corredor y
 * cuántos tla de ese árbol siguen vivos 1 s después de que terminó.
 */
export function stopWithSignal(script: string, root: string, signal: string): string {
  // set -m: el corredor va en su propio grupo y no hereda SIGINT ignorado (bash ignora INT en un trabajo en segundo
  // plano sin control de trabajos). Espera a que tla corra el modelo largo y 1 s más (para que el corredor haya anotado
  // la corrida), manda la señal solo al corredor y cuenta. Al final mata lo que quede, para no dejar huérfanos de la
  // propia prueba.
  const probe = [
    'set -m',
    'bash "$1" "$2" >/dev/null 2>&1 & s=$!',
    'for _ in $(seq 200); do pgrep -f "cli.js $2/.*long-model" >/dev/null && break; sleep 0.1; done',
    'seen=$(pgrep -fc "cli.js $2/.*long-model"); sleep 1',
    'kill -"$3" "$s"; wait "$s"; code=$?; sleep 1',
    'echo "seen=$seen code=$code left=$(pgrep -fc "tla-ts/dist/cli.js $2/")"',
    'pkill -KILL -f "$2/" || true',
  ].join('\n');
  const result = runBounded('bash', ['-c', probe, 'probe', script, root, signal], {
    cwd: root,
    env: minimalEnv(root),
    timeoutMs: SIGNAL_TIMEOUT_MS,
  });
  return result.stdout.trim();
}

/** Respuesta del tla falso para cada fixture: la salida real de ese fixture. */
export const FIXTURE_ANSWERS: Readonly<Record<string, FakeAnswer>> = {
  'invariant-violated.tla.ts': SAMPLES.violated,
  'deadlock.tla.ts': SAMPLES.deadlock,
  'unexpected-throw.tla.ts': SAMPLES.unexpectedThrow,
  'invariant-holds.tla.ts': SAMPLES.holds,
};
