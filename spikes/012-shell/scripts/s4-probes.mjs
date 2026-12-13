// Sondas S4 que se ejecutan dentro del WebView (cada una devuelve {id, pass, detail}).
// Ejecutadas por scripts/s4-webdriver.mjs mediante WebDriver sobre la aplicación release.

/** Comandos del plugin core/de sistema que el WebView NO debe poder invocar con capacidades mínimas. */
export const FORBIDDEN_COMMANDS = [
  'plugin:fs|read_text_file', 'plugin:shell|execute', 'plugin:http|fetch', 'plugin:opener|open_url',
  'plugin:dialog|open', 'plugin:window|create', 'plugin:webview|create_webview_window',
  'plugin:app|version', 'plugin:path|resolve_directory', 'plugin:event|listen',
  'plugin:event|emit', 'plugin:event|emit_to', 'plugin:window|close', 'evil',
];

/**
 * Script (para execute/async) que invoca cada comando de la lista y devuelve qué respondió.
 * Un rechazo cuyo texto no menciona "stack"/rutas de archivo cumple «sin stack trace».
 */
export const INVOKE_ALL_SCRIPT = `
  const names = arguments[0];
  Promise.all(names.map(async (name) => {
    const timeout = new Promise((r) => setTimeout(() => r({ name, ok: false, timedOut: true }), 3000));
    const call = (async () => {
      try { const v = await window.__dbmSpike.rawInvoke(name, {});
            return { name, ok: true, value: JSON.stringify(v) }; }
      catch (e) { return { name, ok: false, error: String(e) }; }
    })();
    return Promise.race([call, timeout]);
  })).then(done);`;

/** Script que inspecciona el entorno JS: globales de Node y de Tauri. */
export const GLOBALS_SCRIPT = `
  done({ require: typeof require, process: typeof process, Buffer: typeof Buffer,
         module: typeof module, tauriGlobal: typeof window.__TAURI__,
         tauriInternals: typeof window.__TAURI_INTERNALS__ });`;

/** Script que mide la CSP efectiva: cabecera real, eval, script inline, style inline y atributo style. */
export const CSP_SCRIPT = `
  (async () => {
    const header = window.__dbmSpike.violations[0]?.policy ?? null; // CSP efectiva: la informa el evento de violación
    try { await fetch(location.href); } catch { /* connect-src bloquea fetch al propio origen: es la primera violación */ }
    let evalBlocked = false; try { eval('1+1'); } catch { evalBlocked = true; }
    window.__inlineRan = false;
    const s = document.createElement('script'); s.textContent = 'window.__inlineRan = true';
    document.head.appendChild(s);
    const st = document.createElement('style'); st.textContent = '#probe-el{color:red}';
    document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'probe-el'; el.textContent = 'x';
    document.body.appendChild(el);
    el.setAttribute('style', 'outline: 3px solid blue');
    await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 300));
    const cs = getComputedStyle(el);
    done({ header, evalBlocked, inlineScriptRan: window.__inlineRan,
           inlineStyleElementApplied: cs.color === 'rgb(255, 0, 0)',
           styleAttrApplied: cs.outlineStyle === 'solid' && cs.outlineWidth === '3px' });
  })();`;

/** Script que mide el estilo estático/enlazado de Angular y las violaciones tras abrir overlays de Material. */
export const MATERIAL_SCRIPT = `
  (async () => {
    const before = window.__dbmSpike.violations.length;
    await window.__dbmSpike.openOverlays();
    const css = (id) => getComputedStyle(document.getElementById(id)).color;
    done({ staticStyleColor: css('static-style'), boundStyleColor: css('bound-style'),
           headingFont: getComputedStyle(document.querySelector('h1')).fontFamily,
           violations: window.__dbmSpike.violations,
           violationsDuringOverlays: window.__dbmSpike.violations.length - before });
  })();`;
