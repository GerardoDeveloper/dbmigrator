'use strict';
/**
 * Sidecar `core` del spike 012: emite un latido cada 2 s por stdout (una línea JSON por mensaje)
 * y prueba que `better-sqlite3` carga y funciona con el Node empaquetado.
 *
 * Por qué JSON por línea y no el protocolo enmarcado: el spike solo prueba arranque y empaquetado;
 * el protocolo real (prefijo de longitud + Zod) es la tarea T003 de la feature 012.
 * Regla de la feature: stdout es solo del protocolo, nunca console.log.
 */
const HEARTBEAT_DEFAULT_MS = 2000;

/**
 * Escribe un mensaje del protocolo en stdout.
 * @param {object} message Objeto serializable a JSON.
 * @returns {void}
 * @throws Nunca: un fallo de escritura (tubería cerrada) termina el proceso.
 */
function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}

/**
 * Abre una base SQLite en memoria con better-sqlite3 y devuelve su versión.
 * @returns {{ok: boolean, version?: string, error?: string}} Resultado de la prueba nativa.
 * @throws Nunca: el error se devuelve como dato para que la UI lo muestre.
 */
function probeSqlite() {
  try {
    const Database = require('better-sqlite3');
    const db = new Database(':memory:');
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
    db.prepare('INSERT INTO t (v) VALUES (?)').run('hola');
    const row = db.prepare('SELECT v, sqlite_version() AS ver FROM t').get();
    db.close();
    return { ok: row.v === 'hola', version: row.ver };
  } catch (error) {
    return { ok: false, error: String(error && error.message ? error.message : error) };
  }
}

/**
 * Arranca el latido y el cierre por fin de stdin (regla FR-008 de la feature).
 * @returns {void}
 */
function main() {
  const intervalMs = Number(process.env.DBM_HEARTBEAT_MS) || HEARTBEAT_DEFAULT_MS;
  send({ type: 'hello', node: process.version, arch: process.arch, platform: process.platform,
         sqlite: probeSqlite(), pid: process.pid });
  let seq = 0;
  const emit = () => send({ type: 'heartbeat', seq: ++seq, ts: Date.now() });
  emit();
  setInterval(emit, intervalMs);
  process.stdin.resume();
  process.stdin.on('end', () => process.exit(0));
  process.stdout.on('error', () => process.exit(0));
}

main();
