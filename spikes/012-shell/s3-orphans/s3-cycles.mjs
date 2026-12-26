#!/usr/bin/env node
/**
 * Arnés del spike S3: repite N ciclos de «arrancar el shell, esperar a que existan core, engine y
 * driver, matar uno con SIGKILL y contar cuántos procesos del árbol siguen vivos».
 *
 * Uso: node s3-cycles.mjs --shell <bin> --sidecar-dir <dir> --driver <bin> [--variant base]
 *        [--cycles 100] [--kill shell|core] [--no-pdeathsig] [--wait-ms 5000]
 * Salida: una línea JSON por ciclo y un resumen final (stdout). Código 0 si no hubo huérfanos.
 * Los procesos se identifican por el argumento `--s3-tag=<ciclo>` que llevan en su línea de comandos.
 */
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const READY_TIMEOUT_MS = 10000;
const POLL_MS = 25;
const ROLES = ['s3-shell', 'core.js', 'engine.js', 's3-driver'];

/**
 * Lee los argumentos `--clave valor` y las banderas.
 * @param {string[]} argv Argumentos sin `node` ni el script.
 * @returns {Record<string, string|boolean>} Mapa de opciones.
 */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const next = argv[i + 1];
    out[argv[i].slice(2)] = next && !next.startsWith('--') ? (i++, next) : true;
  }
  return out;
}

/**
 * Lista los procesos vivos cuya línea de comandos lleva la marca del ciclo.
 * @param {string} tag Marca `--s3-tag=...`.
 * @returns {{pid:number, role:string, state:string}[]} Procesos encontrados (los zombis traen estado `Z`).
 */
function tagged(tag) {
  const found = [];
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const cmd = readFileSync(`/proc/${name}/cmdline`, 'utf8').split('\0').join(' ');
      if (!cmd.includes(tag)) continue;
      const stat = readFileSync(`/proc/${name}/stat`, 'utf8');
      const state = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
      found.push({ pid: Number(name), role: ROLES.find((r) => cmd.includes(r)) || '?', state });
    } catch { /* el proceso terminó mientras lo leíamos */ }
  }
  return found;
}

/**
 * Espera hasta que se cumpla la condición o venza el plazo.
 * @param {() => boolean} condition Condición a evaluar cada POLL_MS.
 * @param {number} timeoutMs Plazo.
 * @returns {Promise<number>} Milisegundos que tardó, o -1 si venció.
 */
async function waitFor(condition, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (condition()) return Date.now() - start;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  return condition() ? Date.now() - start : -1;
}

/**
 * Ejecuta un ciclo completo.
 * @param {number} n Número de ciclo (1..N).
 * @param {Record<string, string|boolean>} opts Opciones del arnés.
 * @returns {Promise<object>} Resultado del ciclo.
 */
async function runCycle(n, opts) {
  const tag = `--s3-tag=${opts.variant}-${process.pid}-${n}`;
  const args = ['--tag', tag.slice('--s3-tag='.length), '--sidecar-dir', opts['sidecar-dir'], '--driver', opts.driver, '--variant', opts.variant];
  if (opts['no-pdeathsig']) args.push('--no-pdeathsig');
  const shell = spawn(opts.shell, args, { stdio: 'ignore' });
  const shellExited = new Promise((r) => shell.on('exit', r));
  const live = () => tagged(tag).filter((p) => p.state !== 'Z');
  const ready = await waitFor(() => ROLES.slice(1).every((r) => live().some((p) => p.role === r)) || false, READY_TIMEOUT_MS);
  if (ready < 0) { shell.kill('SIGKILL'); return { cycle: n, error: 'el árbol no llegó a estar completo', seen: live() }; }
  await new Promise((r) => setTimeout(r, 1700)); // deja pasar el momento en que las variantes «hung» se congelan
  const before = live();
  const victim = opts.kill === 'core' ? before.find((p) => p.role === 'core.js') : { pid: shell.pid };
  process.kill(victim.pid, 'SIGKILL');
  const killedAt = Date.now();
  await shellExited.catch(() => {});
  const gone = await waitFor(() => live().filter((p) => p.pid !== victim.pid).length === 0, Number(opts['wait-ms'] || 5000));
  const survivors = live().filter((p) => p.pid !== victim.pid);
  const zombies = tagged(tag).filter((p) => p.state === 'Z').length;
  for (const p of survivors) { try { process.kill(p.pid, 'SIGKILL'); } catch { /* ya no existe */ } }
  return { cycle: n, tree: before.map((p) => p.role).join('+'), killed: opts.kill || 'shell', all_dead_ms: gone, orphans: survivors.length, orphan_roles: survivors.map((p) => p.role), zombies, elapsed_ms: Date.now() - killedAt };
}

/** Punto de entrada: corre los ciclos, imprime una línea por ciclo y el resumen. */
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  opts.variant ||= 'base';
  const cycles = Number(opts.cycles || 100);
  const results = [];
  for (let n = 1; n <= cycles; n++) {
    const r = await runCycle(n, opts);
    results.push(r);
    console.log(JSON.stringify(r));
  }
  const times = results.map((r) => r.all_dead_ms).filter((t) => t >= 0).sort((a, b) => a - b);
  const pct = (p) => (times.length ? times[Math.min(times.length - 1, Math.floor(times.length * p))] : null);
  const summary = {
    summary: true, variant: opts.variant, kill: opts.kill || 'shell', pdeathsig: !opts['no-pdeathsig'], cycles,
    cycles_with_orphans: results.filter((r) => r.orphans > 0 || r.error).length,
    orphans_total: results.reduce((a, r) => a + (r.orphans || 0), 0),
    all_dead_ms: { p50: pct(0.5), p95: pct(0.95), max: times.at(-1) ?? null },
  };
  console.log(JSON.stringify(summary));
  process.exit(summary.cycles_with_orphans === 0 ? 0 : 1);
}

main();
