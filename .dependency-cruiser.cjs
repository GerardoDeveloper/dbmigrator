// dependency-cruiser (001 T005): matriz de imports de §4.2 con la fila de `lib` (constitución Art. II 1.10.1), la
// lista cerrada de infraestructura de engine-host (NC-001.8), plugins aislados entre sí, drivers solo en plugins,
// la API de Tauri solo en tauri-bridge y sin ciclos. Las rutas se escriben desde la raíz del repositorio.

const B = '^src/backend/';
const LAYERS = ['domain', 'application', 'infrastructure', 'plugins', 'engine-host', 'main', 'shared', 'lib'];
const layer = (name) => `${B}${name}/`;
const anyOf = (names) => `${B}(${names.join('|')})/`;
const FRONTEND = '^src/frontend/';
// NC-001.8: infraestructura que engine-host puede importar (crypto: solo hash/HMAC, lo revisa code-reviewer).
const ENGINE_HOST_INFRA = ['canonical-encoding', 'crypto', 'logging', 'system', 'driver-ipc', 'temp-files'];
// Paquete npm por nombre, instalado o no: dependency-cruiser resuelve un paquete instalado a su ruta dentro de
// node_modules («node_modules/pg/index.js», sin barra inicial; o anidado en otro node_modules) y deja el nombre tal
// cual («pg/lib/client.js») si no lo encuentra. La expresión acepta las tres formas.
// (Sin cuantificadores anidados: dependency-cruiser rechaza las expresiones con riesgo de backtracking.)
const npm = (names) => `(?:^|/)node_modules/(?:${names})(?:/|$)|^(?:${names})(?:/|$)`;
// Drivers de motores (npm): solo en plugins; SQLite también en infrastructure (App DB y TraceStore).
const DRIVERS = npm('pg|pg-[^/]+|postgres|mysql2?|mariadb|mssql|tedious|oracledb|mongodb|sqlite3|ibm_db|odbc');
// SQLite nativo: better-sqlite3 y el módulo node:sqlite de Node 24 (un driver de SQLite igual que el otro).
const NATIVE_SQLITE = [npm('better-sqlite3'), '^(?:node:)?sqlite$'];
const TAURI = npm('@tauri-apps/[^/]+');

// [nombre, comentario, from, to] → regla de dependency-cruiser con severidad error.
const forbid = ([name, comment, from, to]) => ({ name, comment, severity: 'error', from, to });
const others = (allowed) => LAYERS.filter((name) => !allowed.includes(name));

module.exports = {
  forbidden: [
    forbid(['no-circular', 'Sin ciclos (§4.2, T005).', {}, { circular: true }]),
    forbid([
      'domain-imports-nothing',
      'domain no importa nada: ni Node, ni npm, ni otra capa (Art. II).',
      { path: layer('domain') },
      { pathNot: layer('domain') },
    ]),
    forbid([
      'application-only-domain-shared-lib',
      'application solo importa domain, shared y lib (§4.2).',
      { path: layer('application') },
      { pathNot: anyOf(['application', 'domain', 'shared', 'lib']) },
    ]),
    forbid([
      'shared-imports-no-layer',
      'shared no importa ninguna otra capa (§4.2).',
      { path: layer('shared') },
      { path: [anyOf(others(['shared'])), FRONTEND] },
    ]),
    forbid([
      'shared-no-node',
      'shared lo ve el renderer: sin APIs de Node.',
      { path: layer('shared') },
      { dependencyTypes: ['core'] },
    ]),
    forbid([
      'lib-imports-no-layer',
      'lib no importa ninguna capa ni shared (Art. II 1.10.1).',
      { path: layer('lib') },
      { path: [anyOf(others(['lib'])), FRONTEND] },
    ]),
    forbid([
      'lib-no-tauri-or-drivers',
      'lib es agnóstica: ni Tauri ni drivers (ADR-0023).',
      { path: layer('lib') },
      { path: [TAURI, DRIVERS, ...NATIVE_SQLITE] },
    ]),
    forbid([
      'infrastructure-not-plugins-or-outer',
      'infrastructure no importa plugins, engine-host, main ni el renderer.',
      { path: layer('infrastructure') },
      { path: [anyOf(['plugins', 'engine-host', 'main']), FRONTEND] },
    ]),
    forbid([
      'plugins-not-infrastructure-or-outer',
      'plugins no importa infrastructure, engine-host, main ni el renderer.',
      { path: layer('plugins') },
      { path: [anyOf(['infrastructure', 'engine-host', 'main']), FRONTEND] },
    ]),
    forbid([
      'plugins-not-each-other',
      'Un plugin no importa a otro plugin ni al registro (Open/Closed, §4.3).',
      { path: `${B}plugins/([^/]+)/` },
      { path: `${B}plugins/`, pathNot: `${B}plugins/$1/` },
    ]),
    forbid([
      'engine-host-closed-infrastructure',
      'engine-host solo importa la infraestructura de NC-001.8.',
      { path: layer('engine-host') },
      { path: layer('infrastructure'), pathNot: `${B}infrastructure/(${ENGINE_HOST_INFRA.join('|')})/` },
    ]),
    forbid([
      'engine-host-not-main-or-renderer',
      'engine-host no importa main ni el renderer (§4.2).',
      { path: layer('engine-host') },
      { path: [layer('main'), FRONTEND] },
    ]),
    forbid([
      'main-not-renderer',
      'main compone todo salvo el renderer (§4.2).',
      { path: layer('main') },
      { path: FRONTEND },
    ]),
    forbid([
      'nothing-imports-main',
      'main es el composition root: nadie lo importa.',
      { path: B, pathNot: layer('main') },
      { path: layer('main') },
    ]),
    forbid([
      'inner-not-engine-host',
      'Solo main compone engine-host.',
      { path: anyOf(['domain', 'application', 'infrastructure', 'plugins', 'shared', 'lib']) },
      { path: layer('engine-host') },
    ]),
    forbid([
      'frontend-only-shared',
      'El renderer solo importa src/backend/shared (FR-007a).',
      { path: FRONTEND },
      { path: '^src/backend/', pathNot: layer('shared') },
    ]),
    forbid(['frontend-no-node', 'El WebView no tiene Node.', { path: FRONTEND }, { dependencyTypes: ['core'] }]),
    forbid([
      'drivers-only-in-plugins',
      'Los drivers de motores solo se importan en src/backend/plugins (Art. II).',
      { path: '^src/', pathNot: layer('plugins') },
      { path: DRIVERS },
    ]),
    forbid([
      'native-sqlite-only-infrastructure-plugins',
      'SQLite (better-sqlite3 y node:sqlite) solo en infrastructure y plugins.',
      { path: '^src/', pathNot: anyOf(['infrastructure', 'plugins']) },
      { path: NATIVE_SQLITE },
    ]),
    forbid([
      'tauri-only-in-bridge',
      'La API de Tauri solo en src/frontend/app/tauri-bridge.ts.',
      { path: '^src/', pathNot: '^src/frontend/app/tauri-bridge\\.ts$' },
      { path: TAURI },
    ]),
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)\\.gitkeep$' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
