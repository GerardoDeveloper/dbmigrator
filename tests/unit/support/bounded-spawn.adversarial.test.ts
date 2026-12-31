// Pruebas adversariales de runBounded (test-breaker, ODD de la corrida de CI 52918147002): buscan cómo se escapa el
// tope, cómo se miente sobre el resultado y a quién alcanza matar el grupo. Caja negra primero (el contrato del
// encargo: siempre devuelve el control, SpawnTimeoutError con comando y final de la salida, SpawnFailureError si no
// arranca, nunca un status falso) y después caja blanca sobre las ramas de bounded-spawn.ts.
// Solo Linux: leen /proc/<pid>/stat y dependen de los grupos de procesos POSIX (process.kill(-pid)).
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { runBounded, SpawnFailureError, SpawnTimeoutError } from '../../support/bounded-spawn.ts';

const NODE = process.execPath;
// Holgado para que Node arranque con 2 núcleos ocupados; corto para que la suite entera quede por debajo de 10 s.
const SHORT_TIMEOUT_MS = 1_500;
const HANG = 'setInterval(() => {}, 1000);';
// Lo que muestra el error desde el final (OUTPUT_TAIL_CHARS del módulo): se usa para forzar un corte a mitad de emoji.
const TAIL_CHARS = 4_000;
// Una salida apenas mayor que el maxBuffer de 64 MiB del módulo.
const OVER_MAX_BUFFER_BYTES = 64 * 1024 * 1024 + 1024;

// Estado de /proc: un zombi (Z) o un proceso en salida (X) ya no retiene nada.
function isAlive(pid: number): boolean {
  try {
    const stat = readFileSync(`/proc/${String(pid)}/stat`, 'utf8');
    const state = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
    return state !== 'Z' && state !== 'X';
  } catch {
    return false;
  }
}

// Campo 5 de /proc/<pid>/stat: el grupo de procesos.
function processGroupOf(pid: number | 'self'): number {
  const stat = readFileSync(`/proc/${String(pid)}/stat`, 'utf8');
  return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[2]);
}

function caught(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('runBounded (adversarial)', () => {
  // Valor límite: con timeout 0 spawnSync no pone tope. Un tope de 0 ms tiene que cortar (o rechazarse), nunca
  // convertirse en «sin límite» y devolver un resultado de un hijo que tardó lo que quiso.
  it('never turns timeoutMs 0 into an unbounded run', () => {
    const run = (): unknown => runBounded(NODE, ['-e', 'setTimeout(() => process.exit(0), 800);'], { timeoutMs: 0 });

    expect(run).toThrow(SpawnFailureError);
  });

  // Entradas inválidas: NaN, negativo, fraccionario o Infinity tienen que salir como un error del módulo, no como un
  // RangeError crudo de node:child_process que no nombra el comando.
  it.each([Number.NaN, -1, 1.5, Number.POSITIVE_INFINITY])(
    'reports an invalid timeoutMs %s as a SpawnFailureError naming the command',
    (timeoutMs) => {
      const error = caught(() => runBounded(NODE, ['-e', '0', 'marca-timeout'], { timeoutMs }));

      expect(error).toBeInstanceOf(SpawnFailureError);
      expect(String(error)).toContain('marca-timeout');
    },
  );

  // Entradas inválidas: un NUL en el comando o en un argumento impide arrancar; el contrato dice SpawnFailureError.
  it.each([
    ['command', `${NODE}\u0000x`, ['-e', '0']],
    ['argument', NODE, ['-e', '0', 'a\u0000b']],
  ])('reports a NUL byte in the %s as a SpawnFailureError', (_where, command, args) => {
    const error = caught(() => runBounded(command, args));

    expect(error).toBeInstanceOf(SpawnFailureError);
  });

  // Tamaño extremo: el hijo sí arrancó y escribió; pasar el maxBuffer no es «no se pudo correr». El error tiene que
  // decir que se cortó la salida y mostrar su final, como hace el de tope.
  it('does not report an output larger than maxBuffer as a process that could not start', () => {
    const script = `process.stdout.write(Buffer.alloc(${String(OVER_MAX_BUFFER_BYTES)}, 'z')); process.stdout.write('FIN');`;
    const error = caught(() => runBounded(NODE, ['-e', script], { timeoutMs: 10_000 }));

    expect(error).toBeInstanceOf(SpawnFailureError);
    expect(String(error)).not.toContain('No arrancó el proceso');
    expect(String(error)).toContain('más del máximo');
    expect(String(error)).toContain('zzzz');
  });

  // Muerte por señal: no es un status 0 ni un error; llega como status null y la señal.
  it('returns the signal of a child that kills itself, with a null status', () => {
    const run = runBounded(NODE, ['-e', "process.stdout.write('antes'); process.kill(process.pid, 'SIGTERM');"]);

    expect(run).toEqual({ status: null, signal: 'SIGTERM', stdout: 'antes', stderr: '' });
  });

  // Un hijo que ignora SIGTERM igual devuelve el control: el tope mata con SIGKILL.
  it('bounds a hung child that ignores SIGTERM', () => {
    const script = `process.on('SIGTERM', () => {}); process.stdout.write('ignoro\\n'); ${HANG}`;
    const error = caught(() => runBounded(NODE, ['-e', script], { timeoutMs: SHORT_TIMEOUT_MS }));

    expect(error).toBeInstanceOf(SpawnTimeoutError);
    expect(String(error)).toContain('ignoro');
  });

  // El hijo termina bien y deja un nieto sin la tubería: el resultado es verdadero (0) y el nieto no sobrevive.
  it('returns status 0 and still kills a grandchild that left the pipes', async () => {
    const script = [
      "const { spawn } = require('node:child_process');",
      `const g = spawn(process.execPath, ['-e', '${HANG}'], { stdio: 'ignore' });`,
      "process.stdout.write('nieto ' + g.pid + '\\n');",
      'process.exit(0);',
    ].join('\n');
    const run = runBounded(NODE, ['-e', script], { timeoutMs: SHORT_TIMEOUT_MS });
    const pid = Number(/nieto (\d+)/.exec(run.stdout)?.[1]);

    expect(run.status).toBe(0);
    expect(pid).toBeGreaterThan(0);
    await expect.poll(() => isAlive(pid)).toBe(false);
  });

  // Seguridad del kill: el hijo encabeza su propio grupo, distinto del de Vitest; si `detached` dejara de aplicarse,
  // process.kill(-pid) apuntaría a otro grupo o al nuestro.
  it('runs the child as leader of its own process group, never in the Vitest group', () => {
    const script = `
      const s = require('node:fs').readFileSync('/proc/self/stat', 'utf8');
      const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
      process.stdout.write(process.pid + ' ' + f[2]);`;
    const run = runBounded(NODE, ['-e', script]);
    const [pid, pgid] = run.stdout.split(' ').map(Number);

    expect(pgid).toBe(pid);
    expect(pgid).not.toBe(processGroupOf('self'));
    expect(isAlive(process.pid)).toBe(true);
  });

  // Env vacío: se respeta (no se mezcla con el de Vitest) y con un comando absoluto el hijo corre.
  it('passes an empty environment as-is', () => {
    const run = runBounded(NODE, ['-e', 'process.stdout.write(JSON.stringify(Object.keys(process.env)))'], {
      env: {},
    });

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).not.toContain('PATH');
  });

  // Unicode difícil: bytes no UTF-8 salen como U+FFFD (pérdida documentada por la codificación utf8), y NUL, BOM,
  // combinantes y RTL pasan sin tocarse.
  it('decodes invalid UTF-8 as U+FFFD and keeps NUL, BOM, combining marks and RTL', () => {
    const script = 'process.stdout.write(Buffer.from([0xff, 0x00, 0xef, 0xbb, 0xbf, 0x65, 0xcc, 0x81, 0xd7, 0x90]))';
    const run = runBounded(NODE, ['-e', script]);

    expect(run.stdout).toBe('\uFFFD\u0000\uFEFFe\u0301\u05D0');
  });

  // Unicode en el corte: el final de la salida que muestra el error no puede partir un emoji en un sustituto suelto.
  it('never splits a surrogate pair when it trims the output tail of a timeout', () => {
    const emojis = '\u{1F600}'.repeat(TAIL_CHARS / 2);
    const script = `process.stdout.write('x' + ${JSON.stringify(emojis)} + 'y'); ${HANG}`;
    const error = caught(() => runBounded(NODE, ['-e', script], { timeoutMs: SHORT_TIMEOUT_MS }));

    expect(error).toBeInstanceOf(SpawnTimeoutError);
    expect(String(error).isWellFormed()).toBe(true);
  });
});
