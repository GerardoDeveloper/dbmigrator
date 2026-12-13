/**
 * Orquestador del spike T024: para cada tabla corre las tres rutas
 * (direct-binary, direct-text, mixed) varias veces, intercaladas, y guarda una
 * linea JSON por corrida con filas/s, CPU y memoria.
 *
 * Uso: node bench.ts --pumpbench RUTA --out ARCHIVO --runs 5 --tables spike_wide:44,spike_lobs:5
 * (la parte despues de `:` es la cantidad de columnas de la tabla).
 * Requiere SPIKE_PG_URL y SPIKE_MSSQL_*; los contenedores los levanta `run-t024.sh`.
 */
import { execFile } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { parseArgs, promisify } from 'node:util';
import process from 'node:process';

const exec = promisify(execFile);
const ROUTES = ['direct-binary', 'direct-text', 'mixed'] as const;
const NS_PER_MS = 1_000_000;
const KB_PER_MB = 1024;
const MAX_BUFFER = 1 << 24;

type Route = (typeof ROUTES)[number];
type Cli = { pumpbench: string; out: string; runs: number; tables: Array<{ name: string; columns: number }> };
type Counters = { pg: number; mssql: number };

/**
 * Lee los argumentos de la linea de comandos.
 *
 * @param argv - Argumentos sin `node` ni el script.
 * @returns Parametros tipados.
 * @throws {TypeError} Si falta alguno.
 */
function parseCli(argv: string[]): Cli {
  const { values } = parseArgs({
    args: argv,
    options: { pumpbench: { type: 'string' }, out: { type: 'string' }, runs: { type: 'string' }, tables: { type: 'string' } },
  });
  if (!values.pumpbench || !values.out || !values.runs || !values.tables) throw new TypeError('faltan argumentos');
  const tables = values.tables.split(',').map((t) => {
    const [name, cols] = t.split(':');
    return { name: name as string, columns: Number(cols) };
  });
  return { pumpbench: values.pumpbench, out: values.out, runs: Number(values.runs), tables };
}

/**
 * Lee el CPU acumulado de un contenedor desde cgroup v1 (cpuacct).
 *
 * @param name - Nombre del contenedor Docker.
 * @returns Milisegundos de CPU acumulados, o `-1` si no se puede leer.
 * @remarks Es CPU del SERVIDOR, informativo: no entra en el criterio de T029.
 */
async function containerCpuMs(name: string): Promise<number> {
  try {
    const { stdout } = await exec('docker', ['inspect', '-f', '{{.Id}}', name]);
    const usage = readFileSync(`/sys/fs/cgroup/cpuacct/docker/${stdout.trim()}/cpuacct.usage`, 'utf8');
    return Math.round(Number(usage) / NS_PER_MS);
  } catch {
    return -1;
  }
}

/**
 * Toma las dos lecturas de CPU de los servidores.
 *
 * @returns CPU acumulado de PostgreSQL y de SQL Server.
 */
async function readCounters(): Promise<Counters> {
  return { pg: await containerCpuMs('dbm-spike-pg'), mssql: await containerCpuMs('dbm-spike-mssql') };
}

/**
 * Corre `pumpbench` con un subcomando y devuelve su salida estandar.
 *
 * @param cli - Parametros globales.
 * @param args - Subcomando y flags.
 * @returns El stdout del proceso.
 * @throws {Error} Si el proceso sale con error.
 */
async function pumpbench(cli: Cli, args: string[]): Promise<string> {
  const { stdout } = await exec(cli.pumpbench, args, { maxBuffer: MAX_BUFFER });
  return stdout;
}

/**
 * Ejecuta una ruta sobre una tabla y devuelve sus metricas normalizadas.
 *
 * @param cli - Parametros globales.
 * @param route - Ruta a medir.
 * @param table - Tabla y cantidad de columnas.
 * @returns Filas, tiempo, CPU y memoria del cliente (Go + Node).
 * @throws {Error} Si la ruta falla.
 */
async function runRoute(cli: Cli, route: Route, table: Cli['tables'][number]) {
  if (route !== 'mixed') {
    const m = JSON.parse(await pumpbench(cli, [route, '-table', table.name]));
    const go = m.cpu_user_ms + m.cpu_sys_ms;
    return { rows: m.rows, wall_ms: m.wall_ms, go_cpu_ms: go, node_cpu_ms: 0, client_cpu_ms: go, rss_mb: Math.round(m.maxrss_kb / KB_PER_MB) };
  }
  const args = ['mixed.ts', '--pumpbench', cli.pumpbench, '--table', table.name, '--columns', String(table.columns)];
  const { stdout } = await exec(process.execPath, args, { maxBuffer: MAX_BUFFER });
  const m = JSON.parse(stdout);
  const go = m.go.cpu_user_ms + m.go.cpu_sys_ms;
  const node = m.node.cpu_user_ms + m.node.cpu_sys_ms;
  return { rows: m.rows, wall_ms: m.wall_ms, go_cpu_ms: go, node_cpu_ms: node, client_cpu_ms: go + node, rss_mb: m.rss_sum_mb };
}

/**
 * Mide una corrida completa (preparar destino, correr, leer contadores) y la guarda.
 *
 * @param cli - Parametros globales.
 * @param job - Ruta, tabla y numero de corrida (0 = calentamiento).
 * @returns Promesa resuelta al guardar la linea.
 * @throws {Error} Si la ruta falla.
 */
async function measure(cli: Cli, job: { route: Route; table: Cli['tables'][number]; run: number }): Promise<void> {
  await pumpbench(cli, ['prep-pg', '-table', job.table.name]);
  const before = await readCounters();
  const r = await runRoute(cli, job.route, job.table);
  const after = await readCounters();
  const line = {
    table: job.table.name, route: job.route, run: job.run, warmup: job.run === 0, ...r,
    rows_per_s: Math.round((r.rows * 1000) / r.wall_ms),
    pg_cpu_ms: after.pg - before.pg, mssql_cpu_ms: after.mssql - before.mssql,
  };
  appendFileSync(cli.out, `${JSON.stringify(line)}\n`);
  process.stderr.write(`${line.table} ${line.route} #${line.run}: ${line.rows_per_s} filas/s, cpu ${line.client_cpu_ms} ms\n`);
}

/**
 * Verifica que el destino quedo igual al origen (agregados) y lo registra.
 *
 * @param cli - Parametros globales.
 * @param table - Tabla a verificar.
 * @param route - Ruta que acaba de escribir el destino.
 * @returns Promesa resuelta al guardar el resultado.
 * @throws {Error} Si los agregados difieren (la corrida no vale).
 */
async function verify(cli: Cli, table: string, route: Route): Promise<void> {
  const out = await pumpbench(cli, ['verify', '-table', table]);
  appendFileSync(cli.out, `${JSON.stringify({ verify: JSON.parse(out), route })}\n`);
}

/**
 * Punto de entrada: calentamiento + N corridas intercaladas por tabla.
 *
 * @returns Promesa resuelta al terminar todas.
 */
async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2));
  for (const table of cli.tables) {
    for (let run = 0; run <= cli.runs; run++) {
      for (const route of ROUTES) {
        await measure(cli, { route, table, run });
        if (run === 1) await verify(cli, table.name, route);
      }
    }
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
  process.exitCode = 1;
});
