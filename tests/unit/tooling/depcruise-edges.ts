// Aristas de la matriz de §4.2 (con la fila de lib y NC-001.8) para la prueba de dependency-cruiser: desde qué capa,
// qué importa y qué regla tiene que saltar (undefined = permitida). Cada arista se vuelve un archivo propio del árbol.
export interface Edge {
  readonly from: string;
  readonly to: string;
  readonly rule: string | undefined;
}

const B = 'src/backend';
const T = (layerPath: string): string => `@target/${layerPath}`;

const allowed = (from: string, to: string): Edge => ({ from, to, rule: undefined });
const denied = (from: string, to: string, rule: string): Edge => ({ from, to, rule });

const ENGINE_HOST_ALLOWED_INFRA = ['canonical-encoding', 'crypto', 'logging', 'system', 'driver-ipc', 'temp-files'];
const ENGINE_HOST_DENIED_INFRA = ['trace-store', 'vault', 'settings', 'app-db', 'report'];

export const EDGES: readonly Edge[] = [
  allowed(`${B}/domain`, T(`${B}/domain/other`)),
  denied(`${B}/domain`, T(`${B}/application`), 'domain-imports-nothing'),
  denied(`${B}/domain`, T(`${B}/lib`), 'domain-imports-nothing'),
  denied(`${B}/domain`, 'node:fs', 'domain-imports-nothing'),
  denied(`${B}/domain`, 'zod', 'domain-imports-nothing'),
  denied(`${B}/domain`, '@tauri-apps/api', 'tauri-only-in-bridge'),
  denied(`${B}/domain`, 'pg', 'drivers-only-in-plugins'),

  allowed(`${B}/application`, T(`${B}/domain`)),
  allowed(`${B}/application`, T(`${B}/shared`)),
  allowed(`${B}/application`, T(`${B}/lib`)),
  allowed(`${B}/application`, '@domain/target.ts'),
  denied(`${B}/application`, T(`${B}/infrastructure`), 'application-only-domain-shared-lib'),
  denied(`${B}/application`, T(`${B}/plugins/alpha`), 'application-only-domain-shared-lib'),
  denied(`${B}/application`, T(`${B}/engine-host`), 'inner-not-engine-host'),
  denied(`${B}/application`, 'node:fs', 'application-only-domain-shared-lib'),
  denied(`${B}/application`, 'zod', 'application-only-domain-shared-lib'),

  allowed(`${B}/shared`, T(`${B}/shared/other`)),
  allowed(`${B}/shared`, 'zod'),
  denied(`${B}/shared`, T(`${B}/domain`), 'shared-imports-no-layer'),
  denied(`${B}/shared`, T(`${B}/lib`), 'shared-imports-no-layer'),
  denied(`${B}/shared`, 'node:fs', 'shared-no-node'),

  allowed(`${B}/lib`, T(`${B}/lib/other`)),
  allowed(`${B}/lib`, 'node:fs'),
  denied(`${B}/lib`, T(`${B}/shared`), 'lib-imports-no-layer'),
  denied(`${B}/lib`, T(`${B}/application`), 'lib-imports-no-layer'),
  denied(`${B}/lib`, '@tauri-apps/api', 'lib-no-tauri-or-drivers'),
  denied(`${B}/lib`, 'pg', 'lib-no-tauri-or-drivers'),

  allowed(`${B}/infrastructure`, T(`${B}/application`)),
  allowed(`${B}/infrastructure`, T(`${B}/lib`)),
  allowed(`${B}/infrastructure`, 'node:fs'),
  allowed(`${B}/infrastructure`, 'better-sqlite3'),
  allowed(`${B}/infrastructure`, 'node:sqlite'),
  denied(`${B}/infrastructure`, T(`${B}/plugins/alpha`), 'infrastructure-not-plugins-or-outer'),
  denied(`${B}/infrastructure`, T(`${B}/main`), 'infrastructure-not-plugins-or-outer'),
  denied(`${B}/infrastructure`, T('src/frontend/app'), 'infrastructure-not-plugins-or-outer'),
  denied(`${B}/infrastructure`, 'pg', 'drivers-only-in-plugins'),

  allowed(`${B}/plugins/alpha`, T(`${B}/application`)),
  allowed(`${B}/plugins/alpha`, T(`${B}/plugins/alpha/other`)),
  allowed(`${B}/plugins/alpha`, T(`${B}/lib`)),
  allowed(`${B}/plugins/alpha`, 'pg'),
  allowed(`${B}/plugins/alpha`, 'better-sqlite3'),
  allowed(`${B}/plugins/alpha`, 'node:sqlite'),
  denied(`${B}/plugins/alpha`, T(`${B}/plugins/beta`), 'plugins-not-each-other'),
  denied(`${B}/plugins/alpha`, T(`${B}/plugins/registry`), 'plugins-not-each-other'),
  denied(`${B}/plugins/alpha`, T(`${B}/infrastructure`), 'plugins-not-infrastructure-or-outer'),
  denied(`${B}/plugins/alpha`, T(`${B}/main`), 'plugins-not-infrastructure-or-outer'),
  allowed(`${B}/plugins`, T(`${B}/plugins/alpha`)),

  allowed(`${B}/engine-host`, T(`${B}/plugins/alpha`)),
  allowed(`${B}/engine-host`, T(`${B}/application`)),
  ...ENGINE_HOST_ALLOWED_INFRA.map((name) => allowed(`${B}/engine-host`, T(`${B}/infrastructure/${name}`))),
  ...ENGINE_HOST_DENIED_INFRA.map((name) =>
    denied(`${B}/engine-host`, T(`${B}/infrastructure/${name}`), 'engine-host-closed-infrastructure'),
  ),
  denied(`${B}/engine-host`, T(`${B}/main`), 'engine-host-not-main-or-renderer'),
  denied(`${B}/engine-host`, T('src/frontend/app'), 'engine-host-not-main-or-renderer'),

  allowed(`${B}/main`, T(`${B}/engine-host`)),
  allowed(`${B}/main`, T(`${B}/infrastructure/trace-store`)),
  allowed(`${B}/main`, T(`${B}/plugins/alpha`)),
  denied(`${B}/main`, T('src/frontend/app'), 'main-not-renderer'),
  denied(`${B}/main`, 'better-sqlite3', 'native-sqlite-only-infrastructure-plugins'),
  denied(`${B}/main`, 'node:sqlite', 'native-sqlite-only-infrastructure-plugins'),

  allowed('src/frontend/app', T(`${B}/shared`)),
  allowed('src/frontend/app', '@shared/target.ts'),
  denied('src/frontend/app', T(`${B}/domain`), 'frontend-only-shared'),
  denied('src/frontend/app', '@domain/target.ts', 'frontend-only-shared'),
  denied('src/frontend/app', T(`${B}/lib`), 'frontend-only-shared'),
  denied('src/frontend/app', 'node:fs', 'frontend-no-node'),
  denied('src/frontend/app', '@tauri-apps/api', 'tauri-only-in-bridge'),
];
