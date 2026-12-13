// S4, controles con compilaciones alternativas (debug y variante con eventos). Uso: node s4-variants.mjs <exe>.
import { newSession, execAsync, deleteSession } from './wd-client.mjs';

const SETTLE_MS = 3000;
const PROBE = `
  const call = (name, args) => window.__dbmSpike.rawInvoke(name, args).then((v) => 'OK ' + JSON.stringify(v), (e) => 'ERR ' + e);
  Promise.all([
    call('inspector_enabled', {}),
    window.__dbmSpike.tryListen('core://probe').then(() => 'OK listen', (e) => 'ERR ' + e),
    call('plugin:event|emit', { event: 'core://probe', payload: 'x' }),
    call('plugin:event|emit_to', { target: 'main', event: 'core://probe', payload: 'x' }),
  ]).then(([inspector, listen, emit, emitTo]) => done({ inspector, listen, emit, emitTo }));`;

const session = await newSession(process.argv[2]);
await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
console.log(JSON.stringify(await execAsync(session, PROBE)));
await deleteSession(session).catch(() => undefined);
