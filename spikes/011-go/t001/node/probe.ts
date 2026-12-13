/**
 * Spike T001 (lado Node): conexion minima a SQL Server con `tedious` desde el
 * Node oficial 24.21.0 del sidecar. Escribe UNA linea JSON con el esquema
 * «dbm-spike-t001/v1» (el mismo que el binario Go).
 *
 * Uso: node probe.ts --host H --port P --user U --case NOMBRE [--legacy] [--no-encrypt]
 * `--no-encrypt` es el control: sin TLS salvo el login, separa un fallo de TLS de uno de credenciales.
 * La contrasena se lee SOLO de SPIKE_MSSQL_PASSWORD (nunca por argv).
 *
 * Con `--legacy` se aplica el modo de la feature 005 (§29.3):
 * `secureContext` con `minVersion: 'TLSv1'` y `ciphers: 'DEFAULT@SECLEVEL=0'`.
 * Sintaxis restringida a TypeScript «borrable» (Node 24 quita los tipos solo).
 */
import { parseArgs } from 'node:util';
import process from 'node:process';
import { Connection, Request } from 'tedious';

const SCHEMA_ID = 'dbm-spike-t001/v1';
const DEFAULT_PORT = '1433';
const CONNECT_TIMEOUT_MS = 20_000;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
const VERSION_SQL = 'SELECT @@VERSION';
const TDS_SQL =
  'SELECT CONVERT(varchar(10), CONVERT(varbinary(4), protocol_version), 1) FROM sys.dm_exec_connections WHERE session_id = @@SPID';

type Result = {
  schema: string;
  runtime: 'node';
  driver: string;
  case: string;
  runtime_version: string;
  openssl: string;
  os: string;
  arch: string;
  tls_min: string;
  ok: boolean;
  server_version?: string;
  tds_version?: string;
  tls_version?: string;
  cipher_suite?: string;
  error_class: string;
  error?: string;
  elapsed_ms: number;
};

type Cli = { host: string; port: number; user: string; caseName: string; legacy: boolean; noEncrypt: boolean };

/**
 * Lee los argumentos de linea de comandos.
 *
 * @param argv - Argumentos sin `node` ni el nombre del script.
 * @returns Opciones tipadas.
 * @throws {TypeError} Si falta un valor o hay un flag desconocido.
 */
function parseCli(argv: string[]): Cli {
  const { values } = parseArgs({
    args: argv,
    options: {
      host: { type: 'string', default: '127.0.0.1' },
      port: { type: 'string', default: DEFAULT_PORT },
      user: { type: 'string', default: 'sa' },
      case: { type: 'string', default: 'node-default' },
      legacy: { type: 'boolean', default: false },
      'no-encrypt': { type: 'boolean', default: false },
    },
  });
  return {
    host: String(values.host),
    port: Number(values.port),
    user: String(values.user),
    caseName: String(values.case),
    legacy: values.legacy === true,
    noEncrypt: values['no-encrypt'] === true,
  };
}

/**
 * Clasifica el texto de un error con las mismas clases que el binario Go.
 *
 * @param message - Mensaje del error.
 * @returns Clase estable: `login`, `tls_handshake`, `timeout`, `network` u `other`.
 */
function classify(message: string): string {
  const msg = message.toLowerCase();
  if (msg.includes('login failed')) return 'login';
  if (/tls|handshake|ssl|certificate|sigalg|cipher|protocol/.test(msg)) return 'tls_handshake';
  if (msg.includes('timeout') || msg.includes('timed out')) return 'timeout';
  if (/refused|enotfound|reset|econn/.test(msg)) return 'network';
  return 'other';
}

/**
 * Arma la configuracion de `tedious` para el caso pedido.
 *
 * @param cli - Opciones de linea de comandos.
 * @returns Configuracion con cifrado obligatorio y certificado sin validar de cadena
 *   (el spike mide el handshake, no la confianza).
 * @remarks El modo legacy es el de la feature 005; no se activa por defecto.
 */
function buildConfig(cli: Cli) {
  const legacyContext = cli.legacy ? { minVersion: 'TLSv1' as const, ciphers: 'DEFAULT@SECLEVEL=0' } : {};
  return {
    server: cli.host,
    authentication: {
      type: 'default' as const,
      options: { userName: cli.user, password: process.env.SPIKE_MSSQL_PASSWORD ?? '' },
    },
    options: {
      port: cli.port,
      encrypt: !cli.noEncrypt,
      trustServerCertificate: true,
      connectTimeout: CONNECT_TIMEOUT_MS,
      cryptoCredentialsDetails: legacyContext,
    },
  };
}

/**
 * Ejecuta una consulta de una sola celda de texto.
 *
 * @param conn - Conexion ya abierta.
 * @param sql - Sentencia que devuelve una fila con una columna.
 * @returns El valor de la celda como texto.
 * @throws {Error} Si la consulta falla o no devuelve filas.
 */
function queryOne(conn: Connection, sql: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let value: string | undefined;
    const req = new Request(sql, (err) => {
      if (err) reject(err);
      else if (value === undefined) reject(new Error('sin filas'));
      else resolve(value);
    });
    req.on('row', (cols: Array<{ value: unknown }>) => {
      value = String(cols[0]?.value);
    });
    conn.execSql(req);
  });
}

/**
 * Abre la conexion y completa el resultado con version del servidor, TDS y TLS.
 *
 * @param cli - Opciones de linea de comandos.
 * @param res - Resultado a completar (se muta).
 * @returns Promesa que se resuelve al cerrar la conexion.
 * @throws {Error} Si la conexion o las consultas fallan.
 * @remarks Efecto: una conexion de red; se cierra siempre.
 */
async function probe(cli: Cli, res: Result): Promise<void> {
  const conn = new Connection(buildConfig(cli));
  conn.on('secure', (cleartext) => {
    res.tls_version = cleartext.getProtocol() ?? undefined;
    res.cipher_suite = cleartext.getCipher()?.name;
  });
  await new Promise<void>((resolve, reject) => {
    conn.on('error', reject);
    conn.connect((err) => (err ? reject(err) : resolve()));
  });
  try {
    res.server_version = await queryOne(conn, VERSION_SQL);
    res.tds_version = await queryOne(conn, TDS_SQL).catch(() => undefined);
  } finally {
    conn.close();
  }
}

/**
 * Punto de entrada: corre un intento, imprime la linea JSON y fija el codigo de salida.
 *
 * @returns Promesa resuelta al terminar.
 * @remarks Salida: 0 conecto, 1 fallo la conexion, 2 uso incorrecto.
 */
async function main(): Promise<void> {
  let cli: Cli;
  try {
    cli = parseCli(process.argv.slice(2));
  } catch {
    process.exitCode = EXIT_USAGE;
    return;
  }
  const res: Result = {
    schema: SCHEMA_ID, runtime: 'node', driver: 'tedious', case: cli.caseName,
    runtime_version: process.version, openssl: process.versions.openssl ?? '',
    os: process.platform, arch: process.arch,
    tls_min: cli.noEncrypt ? 'none' : cli.legacy ? 'TLSv1' : 'default', ok: false, error_class: 'none', elapsed_ms: 0,
  };
  const start = Date.now();
  try {
    await probe(cli, res);
    res.ok = true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.error_class = classify(message);
    res.error = message;
    process.exitCode = EXIT_FAILED;
  }
  res.elapsed_ms = Date.now() - start;
  process.stdout.write(`${JSON.stringify(res)}\n`);
  process.exit(process.exitCode ?? 0);
}

void main();
