'use strict';
/**
 * `core` del spike S3: lanza `engine` y se cierra cuando se cierra su stdin (regla FR-008).
 * Variante `core-hung`: tras lanzar a `engine` bloquea el bucle de eventos (no lee más stdin),
 * para probar que PR_SET_PDEATHSIG lo mata aunque la regla de stdin no pueda actuar.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');

const tag = process.argv.find((a) => a.startsWith('--s3-tag='));
const variant = process.env.DBM_S3_VARIANT || 'base';

/**
 * Lanza `engine.js` con el mismo Node, entorno mínimo y stdin en tubería.
 * @returns {import('node:child_process').ChildProcess} El proceso `engine`.
 * @throws Error si Node no puede crear el proceso.
 */
function startEngine() {
  return spawn(process.execPath, [path.join(__dirname, 'engine.js'), tag], {
    env: { DBM_S3_VARIANT: variant, DBM_S3_DRIVER: process.env.DBM_S3_DRIVER, ...(process.env.SystemRoot && { SystemRoot: process.env.SystemRoot }) },
    stdio: ['pipe', 'ignore', 'inherit'],
  });
}

startEngine();
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
if (variant === 'core-hung') {
  // Deja que `engine` y el driver arranquen y después congela el bucle de eventos.
  setTimeout(() => { for (;;) { /* bloqueado a propósito */ } }, 1500);
}
