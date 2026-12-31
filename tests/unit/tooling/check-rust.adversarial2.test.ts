// Pruebas adversariales de los controles de Rust, parte 2 (011 T032; 015 T033e): licencias de cargo-deny iguales a
// allow-licenses de ci.yml (con fuzzing determinista del lector), nombres de motores que llegan a un crate de crates/
// por el manifiesto del workspace, y un shell Tauri 2 normal que ningún control tiene que marcar (falsos positivos,
// tomado de spikes/012-shell/src-tauri). Árboles temporales, sin red y con runBounded; el PRNG tiene semilla fija.
import { afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';
import {
  CARGO_TEST_TIMEOUT_MS,
  CHECK_RUST,
  crateManifest,
  FRAME,
  LINTS_FILE,
  REAL_LINTS,
  runIn,
  rustTree,
  UI,
  WS,
} from './rust-fixture.ts';

afterAll(removeTrees);

const PYTHON = '/usr/bin/python3';
const FORBIDDEN_CLI = 'scripts/check-forbidden.ts';
// Licencias reales de ci.yml (y de deny.toml): la base del fuzzing del lector de allow-licenses.
const LICENSES = [
  'MIT',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'ISC',
  'Zlib',
  '0BSD',
  'MPL-2.0',
  'Unicode-3.0',
  'CC0-1.0',
  'OFL-1.1',
  'Python-2.0',
  'GPL-2.0-only WITH Classpath-exception-2.0',
];
const DENY_TOML = `[licenses]\nallow = [${LICENSES.map((l) => `"${l}"`).join(', ')}]\n`;
const FUZZ_CASES = 20;
const FUZZ_SEED = 0x015_d0;
// Probabilidad de cortar la línea después de una licencia al plegar el escalar.
const BREAK_PROBABILITY = 0.4;
const MAX_KEY_INDENT = 8;
const MIN_KEY_INDENT = 2;
const MAX_EXTRA_INDENT = 4;
const MAX_PADDING = 3;

type Run = ReturnType<typeof runIn>;

function licenses(ci: string, deny: string = DENY_TOML): Run {
  const root = makeTree({ 'ci.yml': ci, 'deny.toml': deny });
  return runIn(root, [PYTHON, CHECK_RUST, 'licenses', 'ci.yml', 'deny.toml']);
}

// PRNG determinista (mulberry32): mismas entradas en cada corrida.
function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const pick = (random: () => number, max: number): number => Math.floor(random() * max);

// Escalar plegado `>-` con la lista partida en líneas al azar, sangrías mayores que la clave y espacios variables.
function foldedCi(items: readonly string[], random: () => number): string {
  const keyIndent = ' '.repeat(MIN_KEY_INDENT + pick(random, MAX_KEY_INDENT));
  const lines: string[] = [];
  let current: string[] = [];
  for (const item of items) {
    current.push(`${' '.repeat(pick(random, MAX_PADDING))}${item}${' '.repeat(pick(random, MAX_PADDING))}`);
    if (random() < BREAK_PROBABILITY) {
      lines.push(current.join(','));
      current = [];
    }
  }
  if (current.length > 0) {
    lines.push(current.join(','));
  }
  const indent = (): string => `${keyIndent}${' '.repeat(MIN_KEY_INDENT + pick(random, MAX_EXTRA_INDENT))}`;
  const body = lines.map((line, i) => `${indent()}${line.trim()}${i < lines.length - 1 ? ',' : ''}`).join('\n');
  return `jobs:\n  a:\n    steps:\n      - with:\n${keyIndent}allow-licenses: >-\n${body}\n${keyIndent}other: x\n`;
}

// --- Licencias: iguales a CI (011 T032) -----------------------------------------------------------------------------------

describe('check-rust.py licenses: same licenses as ci.yml (adversarial and fuzzing)', () => {
  it('accepts random re-foldings of the same list and rejects each one with a license dropped', () => {
    const random = prng(FUZZ_SEED);
    const wrong: string[] = [];
    for (let i = 0; i < FUZZ_CASES; i += 1) {
      const ci = foldedCi(LICENSES, random);
      if (licenses(ci).status !== 0) {
        wrong.push(`rechazó la misma lista:\n${ci}`);
      }
      const drop = pick(random, LICENSES.length);
      const shorter = foldedCi(
        LICENSES.filter((_, j) => j !== drop),
        random,
      );
      const missing = licenses(shorter);
      if (missing.status !== 1 || !missing.stderr.includes('[license-not-in-ci]')) {
        wrong.push(`aceptó la lista sin ${LICENSES[drop] ?? ''}:\n${shorter}`);
      }
    }

    expect(wrong).toEqual([]);
  });

  it('accepts the list inline in quotes, as YAML allows', () => {
    const result = licenses(`jobs:\n  a:\n    with:\n      allow-licenses: '${LICENSES.join(', ')}'\n`);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('accepts a comment after the block indicator', () => {
    const result = licenses(
      `jobs:\n  a:\n    with:\n      allow-licenses: >- # SPDX\n        ${LICENSES.join(', ')}\n`,
    );

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('flags a deny.toml exception that allows a license outside ci.yml for one crate', () => {
    const result = licenses(
      `jobs:\n  a:\n    with:\n      allow-licenses: >-\n        ${LICENSES.join(', ')}\n`,
      `${DENY_TOML}\n[[licenses.exceptions]]\nallow = ["GPL-3.0-only"]\ncrate = "copyleft"\n`,
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('GPL-3.0-only');
  });

  it('passes the real ci.yml and deny.toml (control)', () => {
    const result = runIn(REPO_ROOT, [
      PYTHON,
      CHECK_RUST,
      'licenses',
      '.github/workflows/ci.yml',
      'scripts/rust/deny.toml',
    ]);

    expect(result.status).toBe(0);
  });
});

// --- check:forbidden sobre los manifiestos de crates/ (T033e) -------------------------------------------------------------

describe('check:forbidden: an engine name reaches a generic crate by no manifest path (adversarial)', () => {
  it('flags an engine driver inherited through [workspace.dependencies] of the shell', () => {
    // El crate de crates/ solo dice `db = { workspace = true }`; el nombre del motor vive en el Cargo.toml del shell,
    // que check:forbidden no lee, y check-rust.py no mira nombres de motores.
    const root = makeTree({
      [`${WS}/Cargo.toml`]:
        '[workspace]\nmembers = ["crates/*"]\n\n[workspace.dependencies]\ndb = { package = "tokio-postgres", version = "0.7" }\n',
      [`${FRAME}/Cargo.toml`]: '[package]\nname = "frame"\n\n[dependencies]\ndb = { workspace = true }\n',
      [`${FRAME}/src/lib.rs`]: '//! Tramas.\n',
      [`${FRAME}/README.md`]: '# frame\n\nTramas.\n',
    });

    const result = runNode(FORBIDDEN_CLI, ['--root', root]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('engine-name-outside-plugins');
  });
});

// --- Falsos positivos: un shell Tauri 2 normal pasa (control realista, ver spikes/012-shell/src-tauri) -------------------

const TAURI_SHELL: Readonly<Record<string, string>> = {
  [`${WS}/Cargo.toml`]:
    '[package]\nname = "dbmigrator-shell"\nversion = "0.1.0"\ndescription = "Shell Tauri 2"\nedition.workspace = true\n' +
    'rust-version.workspace = true\npublish = false\n\n[lib]\nname = "dbmigrator_shell_lib"\n' +
    'crate-type = ["staticlib", "cdylib", "rlib"]\n\n[lints]\nworkspace = true\n\n[build-dependencies]\n' +
    'tauri-build = { version = "2", features = [] }\n\n[dependencies]\ntauri = { version = "2", features = [] }\n' +
    'tauri-plugin-single-instance = "2"\nserde = { workspace = true }\nserde_json = "1"\n' +
    'ui = { path = "app-crates/ui" }\nframe = { path = "crates/frame" }\n\n' +
    '[target.\'cfg(target_os = "linux")\'.dependencies]\nwebkit2gtk = "2"\n\n' +
    '[profile.release]\nopt-level = "s"\nlto = true\ncodegen-units = 1\npanic = "abort"\nstrip = true\n\n' +
    '[workspace]\nmembers = ["crates/*", "app-crates/*"]\nresolver = "3"\n\n[workspace.package]\nedition = "2024"\n' +
    'rust-version = "1.85"\n\n[workspace.dependencies]\nserde = { version = "1", features = ["derive"] }\n\n' +
    REAL_LINTS,
  [`${WS}/build.rs`]: '//! Permisos.\n\nfn main() {\n    tauri_build::build();\n}\n',
  [`${WS}/src/main.rs`]: '//! Shell.\n\nfn main() {\n    dbmigrator_shell_lib::run();\n}\n',
  [`${WS}/src/lib.rs`]: '//! Shell.\n\n/// Arranca.\npub fn run() {}\n',
  [`${WS}/tauri.conf.json`]: '{ "productName": "DBMigrator", "identifier": "dev.dbmigrator.app" }\n',
  [`${WS}/capabilities/default.json`]: '{ "identifier": "default", "windows": ["main"], "permissions": [] }\n',
  [`${WS}/.gitignore`]: '/target\n/gen/schemas\n',
  [`${UI}/Cargo.toml`]: crateManifest('ui', '\n[dependencies]\ntauri = "2"\nframe = { path = "../../crates/frame" }\n'),
  [`${UI}/src/lib.rs`]: '//! UI.\n',
  [`${FRAME}/Cargo.toml`]: crateManifest(
    'frame',
    '\n[dependencies]\nserde = { workspace = true }\n\n[dev-dependencies]\nproptest = "1"\n',
  ),
  [`${FRAME}/src/lib.rs`]: '//! Tramas.\n',
  [`${FRAME}/tests/frame.rs`]: '//! Prueba.\n\n#[test]\nfn works() {}\n',
  [`${FRAME}/README.md`]: '# frame\n\nTramas genéricas con serde.\n',
};

describe('a normal Tauri 2 shell is not flagged (false positives)', () => {
  it(
    'check-rust.py check passes on a realistic shell with tauri, app-crates/ and a crate of crates/ with serde',
    () => {
      const result = runIn(rustTree(TAURI_SHELL), [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it('check:forbidden passes on the same shell', () => {
    const result = runNode(FORBIDDEN_CLI, ['--root', makeTree(TAURI_SHELL)]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
