'use strict';
/**
 * Sonda del modelo de permisos de Node (`--permission`) para el proceso `engine` (spike S4).
 * Intenta, desde adentro del proceso restringido, las operaciones que `engine` hace o no debería hacer,
 * e imprime un JSON con el resultado de cada una (OK o el código del error).
 * Por qué: decidir si `--permission` sirve como defensa en profundidad para `engine`.
 */
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const cp = require('node:child_process');

/** Carpeta con los módulos que engine puede leer (se pasa por --allow-fs-read). */
const SQLITE_DIR = process.env.PROBE_SQLITE_DIR;

/**
 * Ejecuta una operación y devuelve 'OK' o el código del error (por ejemplo ERR_ACCESS_DENIED).
 * @param {() => unknown} op Operación a intentar.
 * @returns {string} Resultado resumido.
 */
function attempt(op) {
  try { op(); return 'OK'; } catch (e) { return e.code || String(e.message).slice(0, 60); }
}

/**
 * Prueba que un hijo Node lanzado con spawn hereda las restricciones.
 * @returns {string} 'hereda (denegado)' o 'NO hereda (leyó /etc/passwd)' o el error de spawn.
 */
function childInheritsRestrictions() {
  const r = cp.spawnSync(process.execPath, ['-e', "require('fs').readFileSync('/etc/passwd'); console.log('LEIDO')"],
    { encoding: 'utf8' });
  if (r.error) return r.error.code || r.error.message;
  return r.stdout.includes('LEIDO') ? 'NO hereda (el hijo Node leyó /etc/passwd)' : 'hereda (denegado)';
}

/**
 * Abre /etc/passwd como si fuera una base SQLite desde el addon nativo, para ver si el modelo lo frena.
 * @returns {string} 'OK (el addon abrió el archivo)' o el error.
 */
function nativeAddonReadsOutsideAllowList() {
  const Database = require(path.join(SQLITE_DIR, 'node_modules/better-sqlite3'));
  const db = new Database('/etc/passwd', { readonly: true, fileMustExist: true });
  try { db.prepare('select 1').get(); db.prepare('select count(*) from sqlite_master').get(); } finally { db.close(); }
  return 'OK';
}

/**
 * Con el addon cargado, intenta crear un archivo fuera de las listas con ATTACH (lo hace SQLite nativo, no `fs`).
 * @returns {string} Mensaje si no hubo error; si el modelo lo frena, lanza el error.
 */
function nativeAddonWritesOutsideAllowList() {
  const target = '/var/tmp/native-escape-probe.db';
  const Database = require(path.join(SQLITE_DIR, 'node_modules/better-sqlite3'));
  const db = new Database(':memory:');
  db.exec(`ATTACH DATABASE '${target}' AS x; CREATE TABLE x.t (a); INSERT INTO x.t VALUES (1);`);
  db.close();
  return 'ATTACH ejecutado sin error (run.sh comprueba si el archivo existe)';
}

/**
 * Corre todas las pruebas.
 * @returns {Promise<void>}
 */
async function main() {
  const results = {
    flags: process.execArgv.join(' '),
    permissionApi: typeof process.permission,
    leerEnAllowList: attempt(() => fs.readFileSync(__filename)),
    leerEtcPasswd: attempt(() => fs.readFileSync('/etc/passwd')),
    escribirTmp: attempt(() => fs.writeFileSync('/tmp/perm-probe.txt', 'x')),
    spawnEcho: attempt(() => cp.spawnSync('echo', ['hola'])),
    worker: attempt(() => { const { Worker } = require('node:worker_threads');
      new Worker('1+1', { eval: true }).terminate(); }),
    addonBetterSqlite3: attempt(() => require(path.join(SQLITE_DIR, 'node_modules/better-sqlite3'))),
    redLoopbackConnect: await new Promise((resolve) => {
      const s = net.connect(9, '127.0.0.1'); s.on('error', (e) => resolve('permitido (falló por: ' + e.code + ')'));
      s.on('connect', () => resolve('permitido')); }),
    stdoutEscritura: attempt(() => process.stdout.write('')),
    envLectura: attempt(() => process.env.HOME),
  };
  if (results.addonBetterSqlite3 === 'OK') results.addonLeeFueraDeLaLista = attempt(nativeAddonReadsOutsideAllowList);
  if (results.addonLeeFueraDeLaLista === 'ERR_ACCESS_DENIED' || results.addonLeeFueraDeLaLista === 'OK') {
    results.addonEscribeFueraConAttach = attempt(nativeAddonWritesOutsideAllowList);
  }
  if (results.spawnEcho === 'OK') results.hijoNodeHeredaRestricciones = childInheritsRestrictions();
  process.stdout.write(JSON.stringify(results) + '\n');
}

main();
