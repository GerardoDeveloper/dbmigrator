/**
 * Spike T024, ruta MIXTA: lanza `pumpbench emit-frames` (Go lee SQL Server y
 * emite marcos por stdout), los decodifica y escribe en PostgreSQL con
 * `COPY ... FROM STDIN` (formato texto, `pg-copy-streams`).
 *
 * Uso: node mixed.ts --pumpbench RUTA --table spike_wide --columns 44
 * Conexion por entorno: SPIKE_PG_URL (y las SPIKE_MSSQL_* que hereda el hijo).
 * Imprime UNA linea JSON con las metricas de ambos procesos.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import process from 'node:process';
import pg from 'pg';
import { from as copyFrom } from 'pg-copy-streams';
import { FrameReader } from './framereader.ts';
import { frameToCopyText } from './copytext.ts';

const KB_PER_MB = 1024;
const US_PER_MS = 1000;

type GoMetrics = { cpu_user_ms: number; cpu_sys_ms: number; maxrss_kb: number; rows: number };

/**
 * Lee los argumentos de linea de comandos.
 *
 * @param argv - Argumentos sin `node` ni el script.
 * @returns Ruta del binario, tabla y cantidad de columnas.
 * @throws {TypeError} Si falta alguno.
 */
function parseCli(argv: string[]): { pumpbench: string; table: string; columns: number } {
  const { values } = parseArgs({
    args: argv,
    options: { pumpbench: { type: 'string' }, table: { type: 'string' }, columns: { type: 'string' } },
  });
  if (!values.pumpbench || !values.table || !values.columns) throw new TypeError('faltan argumentos');
  return { pumpbench: values.pumpbench, table: values.table, columns: Number(values.columns) };
}

/**
 * Consume `stdout` del hijo, convierte cada marco y lo escribe al COPY.
 *
 * @param source - Flujo de bytes del hijo.
 * @param sink - Flujo de escritura del COPY.
 * @param columns - Cantidad de columnas de la tabla.
 * @returns Promesa resuelta cuando se agoto `source` y se escribio todo.
 * @remarks Contrapresion en ambos sentidos: si el COPY no drena, se deja de
 *   leer `stdout` y el hijo se bloquea en su escritura (memoria acotada).
 */
async function pump(source: AsyncIterable<Buffer>, sink: NodeJS.WritableStream, columns: number): Promise<void> {
  const reader = new FrameReader();
  for await (const chunk of source) {
    reader.push(chunk);
    for (let body = reader.next(); body !== null; body = reader.next()) {
      if (!sink.write(frameToCopyText(body, columns))) await once(sink, 'drain');
    }
  }
}

/**
 * Extrae las metricas que el hijo Go imprime en su ultima linea de stderr.
 *
 * @param stderr - Todo el texto de stderr del hijo.
 * @returns Las metricas del hijo.
 * @throws {Error} Si no hay una linea JSON valida.
 */
function parseGoMetrics(stderr: string): GoMetrics {
  const last = stderr.trim().split('\n').filter((l) => l.startsWith('{')).pop();
  if (!last) throw new Error(`sin metricas del hijo: ${stderr.slice(0, 300)}`);
  return JSON.parse(last) as GoMetrics;
}

/**
 * Corre la ruta mixta de punta a punta.
 *
 * @param cli - Parametros de la corrida.
 * @returns Una linea JSON con filas, tiempo, CPU y memoria de Go y de Node.
 * @throws {Error} Si el hijo termina con error o el COPY falla.
 * @remarks Efectos: un COPY sobre la tabla destino (vacia) y un proceso hijo.
 */
async function run(cli: { pumpbench: string; table: string; columns: number }) {
  const client = new pg.Client({ connectionString: process.env.SPIKE_PG_URL });
  await client.connect();
  const start = performance.now();
  const child = spawn(cli.pumpbench, ['emit-frames', '-table', cli.table], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
  const exited = once(child, 'close');
  const copy = client.query(copyFrom(`COPY ${cli.table} FROM STDIN`));
  const finished = once(copy, 'finish');
  await pump(child.stdout, copy, cli.columns);
  copy.end();
  await finished;
  const [code] = await exited;
  await client.end();
  if (code !== 0) throw new Error(`pumpbench salio con ${code}: ${stderr.slice(0, 300)}`);
  return summarize(cli.table, performance.now() - start, parseGoMetrics(stderr), copy.rowCount ?? 0);
}

/**
 * Arma el resultado con las metricas de Go y de este proceso Node.
 *
 * @param table - Tabla copiada.
 * @param wallMs - Tiempo de reloj de toda la corrida.
 * @param go - Metricas del hijo Go.
 * @param rows - Filas que PostgreSQL informa haber copiado.
 * @returns El objeto a imprimir.
 */
function summarize(table: string, wallMs: number, go: GoMetrics, rows: number) {
  const cpu = process.cpuUsage();
  const node = {
    cpu_user_ms: Math.round(cpu.user / US_PER_MS),
    cpu_sys_ms: Math.round(cpu.system / US_PER_MS),
    maxrss_kb: process.resourceUsage().maxRSS,
  };
  return {
    route: 'mixed', table, rows, wall_ms: Math.round(wallMs), rows_per_s: (rows * US_PER_MS) / wallMs,
    go, node,
    cpu_total_ms: go.cpu_user_ms + go.cpu_sys_ms + node.cpu_user_ms + node.cpu_sys_ms,
    rss_sum_mb: Math.round((go.maxrss_kb + node.maxrss_kb) / KB_PER_MB),
  };
}

run(parseCli(process.argv.slice(2)))
  .then((r) => process.stdout.write(`${JSON.stringify(r)}\n`))
  .catch((err: unknown) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
