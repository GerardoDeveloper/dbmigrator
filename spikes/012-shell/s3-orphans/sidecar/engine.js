'use strict';
/**
 * `engine` del spike S3: lanza el driver Go (nieto del shell) y se cierra con el fin de su stdin.
 * Variantes:
 * - `engine-hung`: bloquea el bucle de eventos (solo la regla de stdin: no alcanza).
 * - `engine-hung-watchdog`: igual, pero un worker vigila el PID del padre y se mata si cambia.
 */
const { spawn } = require('node:child_process');
const { Worker } = require('node:worker_threads');

const tag = process.argv.find((a) => a.startsWith('--s3-tag='));
const variant = process.env.DBM_S3_VARIANT || 'base';
const WATCHDOG_POLL_MS = 250;
const HANG_AFTER_MS = 1500;

/**
 * Lanza el driver Go con stdin en tubería (su cierre le indica que termine).
 * @returns {import('node:child_process').ChildProcess} El proceso del driver.
 * @throws Error si el binario no existe.
 */
function startDriver() {
  return spawn(process.env.DBM_S3_DRIVER, [tag], { env: {}, stdio: ['pipe', 'ignore', 'inherit'] });
}

/**
 * Arranca un worker que se mata a sí mismo (y a todo el proceso) si cambia el PID del padre.
 * Por qué un worker: el bucle principal puede estar bloqueado y no leer su stdin.
 * @returns {void}
 */
function startParentWatchdog() {
  const code = `
    const { workerData } = require('node:worker_threads');
    setInterval(() => { if (process.ppid !== workerData.ppid) process.kill(process.pid, 'SIGKILL'); }, ${WATCHDOG_POLL_MS});`;
  new Worker(code, { eval: true, workerData: { ppid: process.ppid } });
}

startDriver();
if (variant === 'engine-hung-watchdog') startParentWatchdog();
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
if (variant === 'engine-hung' || variant === 'engine-hung-watchdog') {
  setTimeout(() => { for (;;) { /* bloqueado a propósito */ } }, HANG_AFTER_MS);
}
