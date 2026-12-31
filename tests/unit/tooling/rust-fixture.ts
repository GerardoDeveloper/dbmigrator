// Workspace de Rust mínimo para las pruebas de scripts/dev/check-rust.py y verify-rust.sh (015 T033d y T036d): el shell
// (src/backend/shell/, un bin), un crate de la app (app-crates/ui) y un crate genérico (crates/frame) con README y una
// prueba. Es el control positivo: cada prueba le cambia o le suma archivos para sembrar una falla. check-rust.py lee el
// grafo con `cargo metadata --locked`: rustTree le suma un registro falso local (crates vacíos con los nombres y versiones
// que usan las pruebas, como fuente de crates.io en un CARGO_HOME propio del árbol) y el Cargo.lock, así cargo corre sin red
// (CARGO_NET_OFFLINE).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { runBounded, type BoundedRun } from '../../support/bounded-spawn.ts';
import { makeTree, REPO_ROOT } from './fixture-tree.ts';

export const WS = 'src/backend/shell';
export const FRAME = `${WS}/crates/frame`;
export const UI = `${WS}/app-crates/ui`;
// Compilar un workspace chico en frío tarda unos segundos; el tope corta solo un cuelgue.
const CARGO_TIMEOUT_MS = 180_000;
export const CARGO_TEST_TIMEOUT_MS = 200_000;

// La tabla de lints que el workspace copia: la fuente única real, sin sus comentarios.
export const REAL_LINTS = readFileSync(join(REPO_ROOT, 'scripts/rust/workspace-lints.toml'), 'utf8')
  .split('\n')
  .filter((line) => !line.startsWith('#'))
  .join('\n');

const SHELL_PACKAGE =
  '[package]\nname = "dbmigrator-shell"\nversion = "0.1.0"\nedition = "2024"\npublish = false\n\n' +
  '[lints]\nworkspace = true\n\n[dependencies]\nui = { path = "app-crates/ui" }\n\n';
const WORKSPACE_TABLE = '[workspace]\nmembers = ["crates/*", "app-crates/*"]\nresolver = "3"\n';

/** Manifiesto de un crate miembro con `publish = false` y los lints heredados, más lo que se agregue al final. */
export const crateManifest = (name: string, tail = ''): string =>
  `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2024"\npublish = false\n\n[lints]\nworkspace = true\n${tail}`;

export const FRAME_LIB =
  '//! Tramas.\n\n/// Tamaño con la cabecera.\n#[must_use]\npub fn size(n: usize) -> usize {\n    n + 4\n}\n\n' +
  '#[cfg(test)]\nmod tests {\n    #[test]\n    fn adds_header() {\n        assert_eq!(super::size(1), 5);\n    }\n}\n';

export const GOOD_WORKSPACE: Readonly<Record<string, string>> = {
  [`${WS}/Cargo.toml`]: `${SHELL_PACKAGE}${WORKSPACE_TABLE}\n${REAL_LINTS}`,
  [`${WS}/src/main.rs`]: '//! Shell.\n\nfn main() {\n    ui::run();\n}\n',
  [`${UI}/Cargo.toml`]: crateManifest('ui', '\n[dependencies]\nframe = { path = "../../crates/frame" }\n'),
  [`${UI}/src/lib.rs`]: '//! UI.\n\n/// Corre.\npub fn run() {\n    let _ = frame::size(1);\n}\n',
  [`${FRAME}/Cargo.toml`]: crateManifest('frame'),
  [`${FRAME}/src/lib.rs`]: FRAME_LIB,
  [`${FRAME}/README.md`]: '# frame\n\nTramas genéricas.\n',
};

/** El Cargo.toml del workspace con la tabla de lints reemplazada por `lints`. */
export const workspaceWithLints = (lints: string): string => `${SHELL_PACKAGE}${WORKSPACE_TABLE}\n${lints}`;

/**
 * Corre un script del repositorio en el árbol `root`, con cargo sin red y su carpeta target dentro del árbol.
 *
 * `extraEnv` suma o pisa variables (por ejemplo PATH con un cargo-deny falso).
 */
export function runIn(root: string, command: readonly string[], extraEnv: NodeJS.ProcessEnv = {}): BoundedRun {
  const [program = '', ...args] = command;
  return runBounded(program, args, {
    cwd: root,
    timeoutMs: CARGO_TIMEOUT_MS,
    env: {
      ...process.env,
      CARGO_TARGET_DIR: join(root, 'target'),
      CARGO_HOME: join(root, CARGO_HOME_DIR),
      CARGO_NET_OFFLINE: 'true',
      ...extraEnv,
    },
  });
}

// Carpeta del árbol con el CARGO_HOME de las pruebas y el registro falso (fuera de src/: no es parte del workspace).
const CARGO_HOME_DIR = '.cargo-home';
const STUB_REGISTRY_DIR = '.stub-registry';
// Crates del registro que nombran las pruebas, con la versión que piden y sus dependencias: vacíos. webview-shim es un
// crate de nombre inocente que trae tauri (el camino transitivo por el registro).
const STUB_CRATES: readonly (readonly [string, string, string?])[] = [
  ['tauri', '2.0.0'],
  ['tauri-build', '2.0.0'],
  ['tauri-utils', '2.0.0'],
  ['tauri-plugin-shell', '2.0.0'],
  ['tauri-plugin-single-instance', '2.0.0'],
  ['wry', '0.50.0'],
  ['webkit2gtk', '2.0.0'],
  ['serde', '1.0.0'],
  ['serde_json', '1.0.0'],
  ['proptest', '1.0.0'],
  ['tokio-postgres', '0.7.0'],
  ['webview-shim', '1.0.0', '[dependencies]\ntauri = "2"\n'],
];

function stubRegistry(): Record<string, string> {
  const files: Record<string, string> = {};
  for (const [name, version, deps = ''] of STUB_CRATES) {
    const dir = `${STUB_REGISTRY_DIR}/${name}`;
    // serde trae la feature derive porque el shell realista la pide.
    files[`${dir}/Cargo.toml`] =
      `[package]\nname = "${name}"\nversion = "${version}"\nedition = "2021"\n\n[features]\nderive = []\n\n${deps}`;
    files[`${dir}/src/lib.rs`] = '';
    files[`${dir}/.cargo-checksum.json`] = '{"files":{},"package":null}';
  }
  return files;
}

/**
 * Arma el árbol con el registro falso y, si el workspace se puede resolver, su Cargo.lock (check-rust.py usa --locked).
 * Un workspace que cargo rechaza queda sin Cargo.lock: la prueba ve el error de cargo metadata.
 */
export function rustTree(files: Readonly<Record<string, string>>): string {
  const root = makeTree({ ...stubRegistry(), ...files });
  mkdirSync(join(root, CARGO_HOME_DIR));
  writeFileSync(
    join(root, CARGO_HOME_DIR, 'config.toml'),
    `[source.crates-io]\nreplace-with = "stub"\n\n[source.stub]\ndirectory = ${JSON.stringify(join(root, STUB_REGISTRY_DIR))}\n`,
  );
  runIn(root, ['cargo', 'generate-lockfile', '--manifest-path', `${WS}/Cargo.toml`]);
  return root;
}

export const CHECK_RUST = join(REPO_ROOT, 'scripts/dev/check-rust.py');
export const VERIFY_RUST = join(REPO_ROOT, 'scripts/dev/verify-rust.sh');
export const LINTS_FILE = join(REPO_ROOT, 'scripts/rust/workspace-lints.toml');
