// Cliente WebDriver mínimo (W3C) sin dependencias, para hablar con tauri-driver.

/** Dirección por defecto de tauri-driver. */
const DEFAULT_DRIVER = 'http://127.0.0.1:4444';

/**
 * Envía una petición al driver y devuelve el campo `value` de la respuesta W3C.
 * @param {string} method Verbo HTTP.
 * @param {string} path Ruta relativa al driver.
 * @param {object} [body] Cuerpo JSON opcional.
 * @returns {Promise<any>} El `value` de la respuesta.
 * @throws {Error} Si el driver responde con un error WebDriver.
 */
async function call(method, path, body) {
  const res = await fetch(`${process.env.WD_URL ?? DEFAULT_DRIVER}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (json.value && json.value.error) throw new Error(`${json.value.error}: ${json.value.message}`);
  return json.value;
}

/**
 * Crea una sesión que lanza la aplicación Tauri indicada.
 * @param {string} application Ruta del ejecutable de la aplicación.
 * @returns {Promise<string>} Id de sesión.
 */
export async function newSession(application) {
  const value = await call('POST', '/session', {
    capabilities: { alwaysMatch: { 'tauri:options': { application } } },
  });
  return value.sessionId;
}

/**
 * Ejecuta JavaScript asíncrono dentro del WebView; el script recibe `done` como último argumento.
 * @param {string} session Id de sesión.
 * @param {string} script Cuerpo de la función; llama a `done(valor)` al terminar.
 * @param {unknown[]} [args] Argumentos serializables.
 * @returns {Promise<any>} Lo que se pasó a `done`.
 */
export function execAsync(session, script, args = []) {
  const wrapped = `const done = arguments[arguments.length - 1]; ${script}`;
  return call('POST', `/session/${session}/execute/async`, { script: wrapped, args });
}

/**
 * Lista los handles de ventana abiertos en la sesión.
 * @param {string} session Id de sesión.
 * @returns {Promise<string[]>} Handles.
 */
export function windowHandles(session) {
  return call('GET', `/session/${session}/window/handles`);
}

/**
 * Cierra la sesión (y con ella la aplicación).
 * @param {string} session Id de sesión.
 * @returns {Promise<void>}
 */
export async function deleteSession(session) {
  await call('DELETE', `/session/${session}`);
}

/**
 * Espera hasta que `predicate` devuelva verdadero o se cumpla el tiempo.
 * @param {() => Promise<boolean>} predicate Condición a evaluar.
 * @param {number} timeoutMs Tiempo máximo.
 * @returns {Promise<boolean>} Si la condición se cumplió.
 */
export async function waitFor(predicate, timeoutMs) {
  const stepMs = 200;
  for (let waited = 0; waited < timeoutMs; waited += stepMs) {
    if (await predicate().catch(() => false)) return true;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  return false;
}

/**
 * Hace clic real (con gesto de usuario) sobre el primer elemento que cumpla el selector CSS.
 * @param {string} session Id de sesión.
 * @param {string} selector Selector CSS.
 * @returns {Promise<void>}
 * @throws {Error} Si el elemento no existe.
 */
export async function clickElement(session, selector) {
  const el = await call('POST', `/session/${session}/element`, { using: 'css selector', value: selector });
  const id = Object.values(el)[0];
  await call('POST', `/session/${session}/element/${id}/click`, {});
}
