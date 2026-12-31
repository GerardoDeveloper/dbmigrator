// Pruebas adversariales de los controles de Rust, parte 1 (015 T033 d y f, T036d; 011 T011): buscan caminos por los
// que un crate de crates/ llega a Tauri o a la app, o por los que los lints del workspace se aflojan, sin que
// check-rust.py o verify-rust.sh lo vean. La parte 2 (check-rust.adversarial2.test.ts) suma licencias, check:forbidden
// y los falsos positivos. Todo corre sobre árboles temporales, sin red (CARGO_NET_OFFLINE) y con runBounded.
import { chmodSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees } from './fixture-tree.ts';
import {
  CARGO_TEST_TIMEOUT_MS,
  CHECK_RUST,
  crateManifest,
  FRAME,
  GOOD_WORKSPACE,
  LINTS_FILE,
  REAL_LINTS,
  runIn,
  rustTree,
  UI,
  VERIFY_RUST,
  WS,
  workspaceWithLints,
} from './rust-fixture.ts';

afterAll(removeTrees);

const PYTHON = '/usr/bin/python3';
const BASH = '/bin/bash';
const VIOLATION = /: \[[a-z-]+\] /u;

type Run = ReturnType<typeof runIn>;

function check(files: Readonly<Record<string, string>>): Run {
  return runIn(rustTree({ ...GOOD_WORKSPACE, ...files }), [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);
}

// --- Caminos por los que un crate de crates/ llega a Tauri o a la app (T033d, FR-042) ---------------------------------

describe('check-rust.py check: a generic crate reaches tauri or the app by no path (adversarial)', () => {
  it(
    'flags a member crate hidden in crates/.<name>, which the members glob includes',
    () => {
      // cargo incluye crates/.evil en «crates/*»; el control saltea las carpetas que empiezan con punto.
      const result = check({
        [`${WS}/crates/.evil/Cargo.toml`]: crateManifest('evil', '\n[dependencies]\ntauri = "2"\n'),
        [`${WS}/crates/.evil/src/lib.rs`]: '//! E.\n',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/crates\/\.evil.*\[crate-(depends-on-tauri|not-member|without-readme)\]/u);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'flags tauri reached through a path crate nested inside a generic crate (re-export shim)',
    () => {
      // vendor/shim queda dentro de crates/frame (la ruta no sale de crates/) y cargo lo hace miembro solo; el control
      // revisa las dependencias de los crates de primer nivel nada más.
      const result = check({
        [`${FRAME}/Cargo.toml`]: crateManifest('frame', '\n[dependencies]\nshim = { path = "vendor/shim" }\n'),
        [`${FRAME}/vendor/shim/Cargo.toml`]: crateManifest('shim', '\n[dependencies]\ntauri = "2"\n'),
        [`${FRAME}/vendor/shim/src/lib.rs`]: '//! Reexporta tauri.\npub use tauri;\n',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('crate-depends-on-tauri');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'still flags tauri renamed through [workspace.dependencies] (regression guard)',
    () => {
      const result = check({
        [`${WS}/Cargo.toml`]: workspaceWithLints(
          `[workspace.dependencies]\nwebview = { package = "tauri", version = "2" }\n\n${REAL_LINTS}`,
        ),
        [`${FRAME}/Cargo.toml`]: crateManifest('frame', '\n[dependencies]\nwebview = { workspace = true }\n'),
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('crate-depends-on-tauri');
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

// --- Código que compila dentro del producto sin pasar por los lints del workspace (T036d, 011 T011) --------------------

describe('check-rust.py check: no crate escapes the workspace lints (adversarial)', () => {
  it(
    'flags a path dependency of the shell on a crate listed in [workspace] exclude',
    () => {
      // El crate excluido no es miembro: clippy --workspace no lo revisa y no hereda la tabla, pero entra al binario.
      const manifest = GOOD_WORKSPACE[`${WS}/Cargo.toml`] ?? '';
      const result = check({
        [`${WS}/Cargo.toml`]: manifest
          .replace(
            'ui = { path = "app-crates/ui" }',
            'ui = { path = "app-crates/ui" }\nraw = { path = "vendored/raw" }',
          )
          .replace('resolver = "3"', 'resolver = "3"\nexclude = ["vendored/raw"]'),
        [`${WS}/vendored/raw/Cargo.toml`]:
          '[package]\nname = "raw"\nversion = "0.1.0"\nedition = "2024"\npublish = false\n',
        [`${WS}/vendored/raw/src/lib.rs`]: '#![allow(clippy::all)]\n',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(VIOLATION);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'flags a path dependency of an app crate that points outside the workspace folder',
    () => {
      const result = check({
        [`${UI}/Cargo.toml`]: crateManifest(
          'ui',
          '\n[dependencies]\nframe = { path = "../../crates/frame" }\nouter = { path = "../../../../../outer" }\n',
        ),
        'outer/Cargo.toml': '[package]\nname = "outer"\nversion = "0.1.0"\nedition = "2024"\npublish = false\n',
        'outer/src/lib.rs': '',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(VIOLATION);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each([
    ['in a generic crate', `${FRAME}/clippy.toml`],
    ['in the workspace root', `${WS}/clippy.toml`],
    ['as .clippy.toml in the repo root', '.clippy.toml'],
  ])(
    'flags a clippy.toml %s (raising enum-variant-size-threshold turns off clippy::large_enum_variant, of perf)',
    (_where, file) => {
      const result = check({ [file]: 'enum-variant-size-threshold = 1000000\n' });

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(VIOLATION);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each([
    ['clippy, which verify-rust.sh runs as `cargo clippy`', '[alias]\nclippy = "test --no-run"\n'],
    ['a test runner that never runs the binaries', '[target.x86_64-unknown-linux-gnu]\nrunner = "true"\n'],
    ['a cfg test runner', '[target.\'cfg(all())\']\nrunner = "true"\n'],
  ])(
    'flags a .cargo/config.toml of the repo that redefines %s',
    (_what, content) => {
      const result = check({ '.cargo/config.toml': content });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('[cargo-config-flags]');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'rejects even a cargo config that looks harmless (a new alias, net and term settings): the allowlist is empty',
    () => {
      const result = check({
        '.cargo/config.toml':
          '[alias]\nlint = "clippy"\n\n[net]\ngit-fetch-with-cli = true\n\n[term]\ncolor = "never"\n',
      });

      expect(result.stderr).toContain('.cargo/config.toml: [cargo-config-flags] alias.lint, net.git-fetch-with-cli');
      expect(result.status).toBe(1);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'verify-rust.sh fails on a clippy::perf violation even with `[alias] clippy` in the repo config (end to end)',
    () => {
      const root = makeTree({
        ...GOOD_WORKSPACE,
        'fake-bin/cargo-deny': '#!/bin/sh\nexit 0\n',
        '.cargo/config.toml': '[alias]\nclippy = "test --no-run"\n',
        [`${FRAME}/src/lib.rs`]:
          '//! Tramas.\n\n/// Largo.\n#[must_use]\npub fn len() -> usize {\n    let v = &vec![1, 2, 3];\n    v.len()\n}\n\n' +
          '#[cfg(test)]\nmod tests {\n    #[test]\n    fn three() {\n        assert_eq!(super::len(), 3);\n    }\n}\n',
        [`${UI}/src/lib.rs`]: '//! UI.\n\n/// Corre.\npub fn run() {\n    let _ = frame::len();\n}\n',
      });
      chmodSync(join(root, 'fake-bin/cargo-deny'), 0o755);
      const lock = runIn(root, ['cargo', 'generate-lockfile', '--manifest-path', `${WS}/Cargo.toml`]);
      expect(lock.status).toBe(0);

      const result = runIn(root, [BASH, VERIFY_RUST, WS], {
        PATH: `${join(root, 'fake-bin')}:${process.env['PATH'] ?? ''}`,
      });

      expect(result.status).toBe(1);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

// --- Lints del workspace: equivalencias y aflojamientos (propiedades) ---------------------------------------------------

describe('check-rust.py check: the workspace lint table (properties)', () => {
  it(
    'accepts the same table written with hyphens and in table form (equivalent spelling)',
    () => {
      const respelled = REAL_LINTS.replace(
        'forbidden_lint_groups = "forbid"',
        'forbidden-lint-groups = { level = "forbid" }',
      ).replace('missing_errors_doc = "warn"', 'missing-errors-doc = { level = "warn", priority = 0 }');

      const result = check({ [`${WS}/Cargo.toml`]: workspaceWithLints(respelled) });

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each(['deny', 'warn', 'allow', 'expect'])(
    'flags clippy::perf lowered from forbid to %s',
    (level) => {
      const lowered = REAL_LINTS.replace(/^perf = .*$/mu, `perf = { level = "${level}", priority = -1 }`);

      const result = check({ [`${WS}/Cargo.toml`]: workspaceWithLints(lowered) });

      // Con «expect» cargo metadata también rechaza el manifiesto (código 2); la violación tiene que verse igual.
      expect([1, 2]).toContain(result.status);
      expect(result.stderr).toContain('[workspace-lints-missing]');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'flags an extra lint that loosens (warnings = "allow")',
    () => {
      const extra = REAL_LINTS.replace('[workspace.lints.rust]', '[workspace.lints.rust]\nwarnings = "allow"');

      const result = check({ [`${WS}/Cargo.toml`]: workspaceWithLints(extra) });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('[workspace-lints-loosened]');
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

// --- README de un crate genérico: texto real (T033f) ---------------------------------------------------------------------

describe('check-rust.py check: a README.md with no visible text does not count (adversarial, Unicode)', () => {
  it.each([
    ['only a BOM', '\uFEFF'],
    ['only zero-width spaces', '\u200B\u200B\n'],
    ['only NUL bytes', '\u0000\u0000'],
  ])(
    'flags a README.md with %s',
    (_what, content) => {
      const result = check({ [`${FRAME}/README.md`]: content });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('[crate-without-readme]');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'accepts a README.md in Hebrew and with emoji (control)',
    () => {
      const result = check({ [`${FRAME}/README.md`]: '\uFEFF# מסגרת 🧩\n\nTramas genéricas.\n' });

      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

// --- Robustez ante manifiestos y configuración de forma inesperada --------------------------------------------------------

describe('check-rust.py check: malformed input ends with code 2 and a message, never a traceback', () => {
  it.each([
    [
      'a .cargo/config.toml whose target is a string',
      { '.cargo/config.toml': 'target = "x86_64-unknown-linux-gnu"\n' },
    ],
    ['a .cargo/config.toml whose build is a string', { '.cargo/config.toml': 'build = "rustflags"\n' }],
    ['a .cargo/config.toml with NUL and invalid UTF-8', { '.cargo/config.toml': '[build]\u0000\n\uFFFD' }],
    [
      'a workspace whose [workspace] lints is a string',
      { [`${WS}/Cargo.toml`]: workspaceWithLints('').replace('resolver = "3"', 'resolver = "3"\nlints = "x"') },
    ],
  ])(
    'handles %s',
    (_what, files) => {
      const result = check(files);

      expect(result.stderr).not.toContain('Traceback');
      expect(result.status).toBe(2);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});
