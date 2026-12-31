// dependency-cruiser (001 T005): matriz de imports de §4.2 con la fila de `lib` (constitución Art. II 1.10.1), la
// lista cerrada de infraestructura de engine-host (NC-001.8), plugins aislados entre sí, drivers solo en plugins,
// la API de Tauri solo en tauri-bridge y sin ciclos. Las rutas se escriben desde la raíz del repositorio.

const B = '^src/backend/';
const LAYERS = ['domain', 'application', 'infrastructure', 'plugins', 'engine-host', 'main', 'shared', 'lib'];
/**
 * Ruta de una capa de `src/backend/`, con barra final.
 *
 * @param name - Nombre de la capa, por ejemplo `domain`.
 * @returns Expresión regular que casa con cualquier archivo de esa capa.
 */
const layer = (name) => `${B}${name}/`;
/**
 * Ruta de cualquiera de varias capas de `src/backend/`.
 *
 * @param names - Nombres de capa.
 * @returns Expresión regular que casa con un archivo de cualquiera de ellas.
 */
const anyOf = (names) => `${B}(${names.join('|')})/`;
const FRONTEND = '^src/frontend/';
// NC-001.8: infraestructura que engine-host puede importar (crypto: solo hash/HMAC, lo revisa code-reviewer).
const ENGINE_HOST_INFRA = ['canonical-encoding', 'crypto', 'logging', 'system', 'driver-ipc', 'temp-files'];
/**
 * Expresión regular para un paquete npm, esté instalado o no.
 *
 * @param names - Nombres de paquete, separados por «|», ya escapados si hace falta.
 * @returns Casa con la ruta dentro de `node_modules` (con o sin barra inicial, también anidada) y con el
 * nombre tal cual.
 *
 * Por qué: dependency-cruiser resuelve un paquete instalado a su ruta dentro de node_modules
 * («node_modules/pg/index.js») y deja el nombre tal cual («pg/lib/client.js») si no lo encuentra. La
 * expresión acepta las tres formas. Sin cuantificadores anidados: dependency-cruiser rechaza las expresiones
 * con riesgo de backtracking.
 */
const npm = (names) => `(?:^|/)node_modules/(?:${names})(?:/|$)|^(?:${names})(?:/|$)`;
// Drivers de motores (npm): solo en plugins; SQLite también en infrastructure (App DB y TraceStore).
const DRIVERS = npm('pg|pg-[^/]+|postgres|mysql2?|mariadb|mssql|tedious|oracledb|mongodb|sqlite3|ibm_db|odbc');
// SQLite nativo: better-sqlite3 y el módulo node:sqlite de Node 24 (un driver de SQLite igual que el otro).
const NATIVE_SQLITE = [npm('better-sqlite3'), '^(?:node:)?sqlite$'];
const TAURI = npm('@tauri-apps/[^/]+');
const TLA_MODELS = `${B}tla-tsTest/`;
// Atomic Design (015 FR-041, T032 (a)): niveles de shared-ui de abajo hacia arriba.
const SHARED_UI = `${FRONTEND}shared-ui/`;
const UI_LEVELS = ['atoms', 'molecules', 'organisms', 'templates'];
// Estado de NgRx (store, signals y el resto): solo lo conectan las páginas de una feature.
const NGRX = npm('@ngrx/[^/]+');
// Galería de componentes (010 T016): solo de desarrollo y pruebas, con su propio main.ts (configuración `gallery` de
// angular.json). Si nada fuera de su carpeta la importa, el build de la app (src/frontend/main.ts) no la alcanza.
const GALLERY = `${FRONTEND}gallery/`;

/**
 * Arma una regla de dependency-cruiser con severidad de error.
 *
 * @param tuple - `[nombre, comentario, from, to]`. El nombre aparece en el informe.
 * @returns La regla lista para la lista `forbidden`.
 */
const forbid = ([name, comment, from, to]) => ({ name, comment, severity: 'error', from, to });
/**
 * Capas que no están en la lista permitida.
 *
 * @param allowed - Capas que sí puede importar la regla.
 * @returns Los nombres de `LAYERS` que quedan afuera. Se usan en un `path` negado para armar la matriz.
 */
const others = (allowed) => LAYERS.filter((name) => !allowed.includes(name));
/**
 * Regla de un nivel de shared-ui: dentro de shared-ui solo importa su nivel y los de abajo (lista de lo permitido).
 *
 * @param level - Nivel de `UI_LEVELS`, por ejemplo `molecules`.
 * @returns La regla `shared-ui-<nivel>-only-lower-levels`. Un archivo de shared-ui fuera de los cuatro niveles
 * tampoco se puede importar: no es de ningún nivel.
 */
const uiLevel = (level) => {
  const allowed = UI_LEVELS.slice(0, UI_LEVELS.indexOf(level) + 1);
  return forbid([
    `shared-ui-${level}-only-lower-levels`,
    `Un componente de ${level} compone solo ${allowed.join(', ')} (Atomic Design, 015 FR-041).`,
    { path: `${SHARED_UI}${level}/` },
    { path: SHARED_UI, pathNot: `${SHARED_UI}(${allowed.join('|')})/` },
  ]);
};

/**
 * Configuración de dependency-cruiser del repositorio: reglas `forbidden` y opciones de resolución.
 *
 * Por qué: la matriz de §4.2 y las reglas de NC-001.8 viven acá, para que `npm run depcruise` las haga cumplir
 * en cada corrida.
 */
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
      'Dentro de src/, lib solo importa lib: ninguna capa, ni shared, ni otra carpeta (Art. II 1.10.1).',
      { path: layer('lib') },
      { path: '^src/', pathNot: layer('lib') },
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
    // Modelos de tla-ts (015 FR-043, T034): autocontenidos, no importan nada (ni la app, ni Node, ni npm), y nada los importa.
    forbid([
      'tla-models-import-nothing',
      'Un modelo de tla-ts es autocontenido: no importa nada (015 FR-043).',
      { path: TLA_MODELS },
      {},
    ]),
    forbid([
      'nothing-imports-tla-models',
      'Los modelos de tla-ts los corre make test-tla; ningún archivo de src/ los importa (015 FR-043).',
      { pathNot: TLA_MODELS },
      { path: TLA_MODELS },
    ]),
    // Atomic Design (015 FR-041, SC-011): shared-ui es agnóstica. Dentro de src/ importa solo shared-ui (lista de lo
    // permitido): ni features (páginas, Facades, stores), ni app (tauri-bridge, servicios), ni el resto del renderer, ni
    // src/backend/shared (contratos de IPC: no conoce migraciones; los textos le llegan por input()); y nada de NgRx.
    forbid([
      'shared-ui-agnostic',
      'shared-ui no conoce features, Facades, stores, tauri-bridge ni contratos: solo shared-ui (015 FR-041).',
      { path: SHARED_UI },
      { path: '^src/', pathNot: SHARED_UI },
    ]),
    forbid([
      'shared-ui-no-ngrx',
      'shared-ui no usa stores de NgRx: el estado lo conecta la página de la feature (015 FR-041).',
      { path: SHARED_UI },
      { path: NGRX },
    ]),
    ...UI_LEVELS.map(uiLevel),
    forbid([
      'gallery-dev-only',
      'La galería de componentes es solo de desarrollo: nada fuera de src/frontend/gallery la importa (010 T016).',
      { path: '^src/', pathNot: GALLERY },
      { path: GALLERY },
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
