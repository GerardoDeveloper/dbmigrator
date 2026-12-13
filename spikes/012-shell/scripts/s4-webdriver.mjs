// S4: arnés WebDriver sobre la app release (tauri-driver + WebKitWebDriver bajo Xvfb).
// Uso: node s4-webdriver.mjs <ejecutable> <reporte.jsonl>. Imprime un JSON con el resultado de cada control.
import { readFileSync, existsSync } from 'node:fs';
import { newSession, execAsync, windowHandles, deleteSession, waitFor, clickElement } from './wd-client.mjs';
import { createServer } from 'node:http';
import { FORBIDDEN_COMMANDS, INVOKE_ALL_SCRIPT, GLOBALS_SCRIPT, CSP_SCRIPT, MATERIAL_SCRIPT } from './s4-probes.mjs';
import { NAVIGATION_SCRIPT } from './s4-probes-nav.mjs';

/** Puerto del servidor local que cuenta las peticiones que logran salir del WebView. */
const TRAP_PORT = 18080;

const STARTUP_TIMEOUT_MS = 15000;

/**
 * Lee los hitos que dejó el shell en el archivo de reporte.
 * @param {string} path Ruta del JSON-lines.
 * @returns {string[]} Nombres de evento en orden.
 */
function reportedEvents(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).event);
}

/**
 * Verifica comandos prohibidos, comando propio permitido y ausencia de globales de Node/Tauri.
 * @param {string} s Sesión WebDriver.
 * @returns {Promise<object[]>} Resultados con `id`, `pass` y `detail`.
 */
async function checkIpc(s) {
  const all = await execAsync(s, INVOKE_ALL_SCRIPT, [[...FORBIDDEN_COMMANDS, 'ping', 'inspector_enabled']]);
  const byName = Object.fromEntries(all.map((r) => [r.name, r]));
  const denied = FORBIDDEN_COMMANDS.map((n) => byName[n]).filter((r) => r.ok || r.timedOut);
  const globals = await execAsync(s, GLOBALS_SCRIPT);
  return [
    { id: 'S4-ipc-ping-permitido', pass: byName.ping.ok && byName.ping.value === '"pong"', detail: byName.ping },
    { id: 'S4-ipc-comandos-prohibidos-rechazados', pass: denied.length === 0,
      detail: { total: FORBIDDEN_COMMANDS.length, aceptados: denied.map((r) => r.name),
                ejemplos: ['evil', 'plugin:fs|read_text_file', 'plugin:event|emit'].map((n) => byName[n]) } },
    { id: 'S4-webview-sin-node-ni-global-tauri', detail: globals,
      pass: Object.entries(globals).every(([k, v]) => k === 'tauriInternals' || v === 'undefined') },
    { id: 'S4-devtools-ausentes-release', pass: byName.inspector_enabled.ok && byName.inspector_enabled.value === 'false',
      detail: byName.inspector_enabled },
  ];
}

/**
 * Verifica la CSP efectiva y el comportamiento de Angular Material/CDK y de los estilos de Angular.
 * @param {string} s Sesión WebDriver.
 * @returns {Promise<object[]>} Resultados.
 */
async function checkCsp(s) {
  const mat = await execAsync(s, MATERIAL_SCRIPT);
  const csp = await execAsync(s, CSP_SCRIPT);
  // Única violación esperada de la app: el atributo style estático que el spike pone a propósito.
  const unexpected = mat.violations.filter((v) => v.directive !== 'style-src-attr');
  const staticAttr = mat.violations.filter((v) => v.directive === 'style-src-attr').length;
  const unsafeInline = /unsafe-inline/.test(csp.header ?? '');
  return [
    { id: 'S4-csp-sin-unsafe-inline', pass: !unsafeInline && !csp.inlineScriptRan && !csp.styleAttrApplied,
      detail: csp },
    { id: 'S4-csp-eval-bloqueado', pass: csp.evalBlocked, detail: { evalBlocked: csp.evalBlocked } },
    { id: 'S4-material-cdk-overlays-sin-violaciones', pass: unexpected.length === 0 && mat.violationsDuringOverlays === 0,
      detail: { inesperadas: unexpected, violacionesDeEstiloEnAtributo: staticAttr,
                duranteOverlays: mat.violationsDuringOverlays, estiloEnlazadoAplicado: mat.boundStyleColor,
                estiloEstaticoAplicado: mat.staticStyleColor !== 'rgb(26, 27, 31)' } },
  ];
}

/**
 * Control negativo: sin `CSP_NONCE` la misma CSP debe bloquear los estilos de Angular/Material.
 * @param {string} s Sesión WebDriver.
 * @returns {Promise<object[]>} Resultados (pasa si el bloqueo ocurre: demuestra que la prueba es sensible).
 */
async function checkNonceControl(s) {
  await execAsync(s, 'location.hash = "no-nonce"; setTimeout(() => location.reload(), 50); done(true);');
  await new Promise((resolve) => setTimeout(resolve, 3000));
  const v = await execAsync(s, 'done(window.__dbmSpike.violations.map((x) => x.directive));');
  const elem = v.filter((d) => d === 'style-src-elem').length;
  return [{ id: 'S4-control-sin-nonce-bloquea-estilos', pass: elem > 0, detail: { styleSrcElemViolations: elem } }];
}

/**
 * Verifica que la navegación externa y las ventanas nuevas queden bloqueadas.
 * @param {string} s Sesión WebDriver.
 * @param {string} report Ruta del reporte del shell.
 * @returns {Promise<object[]>} Resultados.
 */
async function checkNavigation(s, report) {
  const hits = [];
  const trap = createServer((req, res) => { hits.push(req.method + ' ' + req.url); res.end('trampa'); });
  await new Promise((resolve) => trap.listen(TRAP_PORT, '127.0.0.1', resolve));
  const nav = await execAsync(s, NAVIGATION_SCRIPT, [`http://127.0.0.1:${TRAP_PORT}`]);
  await clickElement(s, '#real-blank-link'); // clic real: sí cuenta como gesto de usuario
  await new Promise((resolve) => setTimeout(resolve, 1500));
  trap.close();
  const handles = await windowHandles(s);
  const events = reportedEvents(report);
  return [{
    id: 'S4-navegacion-y-ventanas-bloqueadas',
    pass: nav.originAfter === nav.originBefore && handles.length === 1 && hits.length === 0
      && events.includes('navigation_denied'),
    detail: { ...nav, handles: handles.length, peticionesRecibidasPorElServidorLocal: hits,
      navigation_denied: events.filter((e) => e === 'navigation_denied').length,
      new_window_denied: events.filter((e) => e === 'new_window_denied').length },
  }];
}

/**
 * Corre todos los controles S4 contra la aplicación y devuelve los resultados.
 * @param {string} app Ejecutable de la aplicación.
 * @param {string} report Ruta del reporte del shell.
 * @returns {Promise<object[]>} Resultados.
 */
async function main(app, report) {
  const s = await newSession(app);
  console.error('sesión creada');
  try {
    const ready = await waitFor(async () => (await execAsync(s,
      'done(Number(document.getElementById("hb-seq")?.textContent) > 0)')), STARTUP_TIMEOUT_MS);
    console.error('latido listo:', ready);
    const heartbeat = { id: 'S1-latido-llega-a-la-UI', pass: ready, detail: {} };
    return [heartbeat, ...await checkIpc(s), ...await checkCsp(s), ...await checkNavigation(s, report),
      ...await checkNonceControl(s)];
  } finally {
    await deleteSession(s).catch(() => undefined);
  }
}

const [app, report] = process.argv.slice(2);
main(app, report).then((r) => { console.log(JSON.stringify(r, null, 1)); process.exitCode = r.every((x) => x.pass) ? 0 : 1; })
  .catch((e) => { console.error('ERROR del arnés:', e.message); process.exitCode = 2; });
