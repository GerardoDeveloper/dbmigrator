// verify-rust.sh, check-rust.py tests y la parte Rust de check-docs.sh (011 T011, T012 y T032; 015 T033d y T036d):
// compilan el workspace de rust-fixture.ts con cargo, sin red. cargo-deny se reemplaza por uno falso que anota sus
// argumentos (la base de avisos de RustSec necesita red); la configuración real de cargo-deny se prueba aparte, con
// dependencias locales y solo los controles que no usan red.
import { chmodSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';
import {
  CARGO_TEST_TIMEOUT_MS,
  CHECK_RUST,
  crateManifest,
  FRAME,
  FRAME_LIB,
  GOOD_WORKSPACE,
  runIn,
  UI,
  VERIFY_RUST,
  WS,
} from './rust-fixture.ts';

afterAll(removeTrees);

const BASH = '/bin/bash';
// Una línea de violación de check-rust.py («ruta: [regla] …»); la salida de compilación de cargo también va a stderr.
const VIOLATION = /: \[[a-z-]+\] /u;
const FAKE_DENY = 'fake-bin/cargo-deny';
// cargo-deny falso: anota los argumentos y sale con FAKE_DENY_EXIT (0 si no está).
const FAKE_DENY_SCRIPT = '#!/bin/sh\necho "$@" > "$PWD/deny-args.txt"\nexit "${FAKE_DENY_EXIT:-0}"\n';
// Uso inútil de vec! (clippy::useless_vec, del grupo perf): la falla de rendimiento sembrada (T036d).
const USELESS_VEC = '\n/// Largo.\n#[must_use]\npub fn len() -> usize {\n    let v = &vec![1, 2, 3];\n    v.len()\n}\n';

// Arma el árbol con el cargo-deny falso y el Cargo.lock (todo corre con --locked) y devuelve su raíz.
function workspace(files: Readonly<Record<string, string>> = {}): string {
  const root = makeTree({ ...GOOD_WORKSPACE, [FAKE_DENY]: FAKE_DENY_SCRIPT, ...files });
  chmodSync(join(root, FAKE_DENY), 0o755);
  const lock = runIn(root, ['cargo', 'generate-lockfile', '--manifest-path', `${WS}/Cargo.toml`]);
  if (lock.status !== 0) {
    throw new Error(`cargo generate-lockfile falló en el árbol de prueba:\n${lock.stderr}`);
  }
  return root;
}

function verifyRust(root: string, args: readonly string[] = [], env: NodeJS.ProcessEnv = {}): ReturnType<typeof runIn> {
  return runIn(root, [BASH, VERIFY_RUST, ...args, WS], {
    PATH: `${join(root, 'fake-bin')}:${process.env['PATH'] ?? ''}`,
    ...env,
  });
}

describe('verify-rust.sh: the good workspace passes every step (positive control)', () => {
  it(
    'runs fmt, deny with the repo config, the manifest checks, clippy, test and the test check',
    () => {
      const root = workspace();

      const result = verifyRust(root);

      expect(result.stderr).not.toContain('FALLA');
      expect(result.status).toBe(0);
      for (const step of [
        '(check-rust.py check)',
        '-- clippy',
        '-- cargo test',
        '(check-rust.py tests)',
        '-- cargo fmt --check',
        '-- cargo deny check',
      ]) {
        expect(result.stdout).toContain(step);
      }
      const denyArgs = readFileSync(join(root, 'deny-args.txt'), 'utf8');
      expect(denyArgs).toContain(
        `deny --manifest-path ${WS}/Cargo.toml --config ${REPO_ROOT}/scripts/dev/../rust/deny.toml`,
      );
      expect(denyArgs).toContain('--locked check');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'passes --docs on the documented workspace',
    () => {
      const result = verifyRust(workspace(), ['--docs']);

      expect(result.stderr).not.toContain('FALLA');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('verify-rust.sh: seeded failures make it fail', () => {
  it(
    'fails when cargo-deny fails',
    () => {
      const result = verifyRust(workspace(), [], { FAKE_DENY_EXIT: '1' });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: cargo deny check');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails with a clippy::perf violation (T036d)',
    () => {
      const result = verifyRust(workspace({ [`${FRAME}/src/lib.rs`]: FRAME_LIB + USELESS_VEC }));

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: clippy');
      expect(result.stdout + result.stderr).toContain('useless use of `vec!`');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each([
    ['the lint', '#[allow(clippy::useless_vec)]'],
    ['the whole group', '#[allow(clippy::perf)]'],
    ['the lint with expect', '#[expect(clippy::useless_vec)]'],
  ])(
    'fails when the code allows %s: forbid cannot be loosened',
    (_case, attribute) => {
      const code = FRAME_LIB + USELESS_VEC.replace('#[must_use]', `#[must_use]\n${attribute}`);

      const result = verifyRust(workspace({ [`${FRAME}/src/lib.rs`]: code }));

      expect(result.status).toBe(1);
      expect(result.stdout + result.stderr).toContain('incompatible with previous forbid');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails with the perf violation even when the cargo home config caps the lints',
    () => {
      const root = workspace({
        [`${FRAME}/src/lib.rs`]: FRAME_LIB + USELESS_VEC,
        'home/config.toml': '[build]\nrustflags = ["--cap-lints=allow"]\n',
      });

      const result = verifyRust(root, [], { CARGO_HOME: join(root, 'home') });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: clippy');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails when the code is not formatted',
    () => {
      const result = verifyRust(workspace({ [`${FRAME}/src/lib.rs`]: FRAME_LIB.replace('    n + 4', 'n+4') }));

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: cargo fmt --check');
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('verify-rust.sh: documentation lints belong to check:docs (011 T011, NC-015.9)', () => {
  const undocumented = FRAME_LIB.replace('/// Tamaño con la cabecera.\n', '');

  it(
    'lets an undocumented function pass the regular run and fails it with --docs',
    () => {
      const root = workspace({ [`${FRAME}/src/lib.rs`]: undocumented });

      expect(verifyRust(root).status).toBe(0);
      const docs = verifyRust(root, ['--docs']);
      expect(docs.status).toBe(1);
      expect(docs.stdout + docs.stderr).toContain('missing documentation for a function');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails --docs when the code allows missing_docs',
    () => {
      const root = workspace({ [`${FRAME}/src/lib.rs`]: `#![allow(missing_docs)]\n${undocumented}` });

      const result = verifyRust(root, ['--docs']);

      expect(result.status).toBe(1);
      expect(result.stdout + result.stderr).toContain('allow(missing_docs) incompatible with previous forbid');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails --docs with a broken documentation example',
    () => {
      const code = FRAME_LIB.replace(
        '/// Tamaño con la cabecera.\n',
        '/// Tamaño con la cabecera.\n///\n/// ```\n/// assert_eq!(frame::size(1), 6);\n/// ```\n',
      );

      const result = verifyRust(workspace({ [`${FRAME}/src/lib.rs`]: code }), ['--docs']);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: cargo test --doc');
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py tests: every generic crate has tests that run and none is ignored (T033(f))', () => {
  const tests = (root: string): ReturnType<typeof runIn> => runIn(root, ['/usr/bin/python3', CHECK_RUST, 'tests', WS]);
  const untested = FRAME_LIB.slice(0, FRAME_LIB.indexOf('#[cfg(test)]'));

  it(
    'fails for a generic crate without tests and not for an app crate without tests',
    () => {
      const result = tests(workspace({ [`${FRAME}/src/lib.rs`]: untested }));

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${FRAME}/Cargo.toml: [crate-without-tests]`);
      expect(result.stderr).not.toContain(`${UI}/Cargo.toml: [`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'counts an integration test in tests/ and skips a harness = false target without running it',
    () => {
      const root = workspace({
        [`${FRAME}/src/lib.rs`]: untested,
        [`${FRAME}/tests/size.rs`]:
          '//! Prueba.\n\n#[test]\nfn adds_header() {\n    assert_eq!(frame::size(0), 4);\n}\n',
        [`${FRAME}/Cargo.toml`]: crateManifest('frame', '\n[[test]]\nname = "custom"\nharness = false\n'),
        [`${FRAME}/tests/custom.rs`]: '//! Sin arnés.\n\nfn main() {\n    std::process::exit(3);\n}\n',
      });

      const result = tests(root);

      expect(result.stderr).not.toMatch(VIOLATION);
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails for an ignored test anywhere in the workspace, and a crate with only ignored tests has none',
    () => {
      const ignored = FRAME_LIB.replace('    #[test]\n', '    #[test]\n    #[ignore = "lento"]\n');

      const result = tests(workspace({ [`${FRAME}/src/lib.rs`]: ignored }));

      expect(result.stderr).toContain(`${FRAME}/Cargo.toml: [ignored-test] prueba con #[ignore] (tests::adds_header)`);
      expect(result.stderr).toContain(`${FRAME}/Cargo.toml: [crate-without-tests]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-docs.sh runs the Rust part and SKIP_DOCS=1 skips it (015 T008, NC-015.9)', () => {
  const CHECK_DOCS = join(REPO_ROOT, 'scripts/dev/check-docs.sh');
  const undocumented = { [`${FRAME}/src/lib.rs`]: FRAME_LIB.replace('/// Tamaño con la cabecera.\n', '') };
  const docs = (root: string, env: NodeJS.ProcessEnv): ReturnType<typeof runIn> =>
    runIn(root, [BASH, CHECK_DOCS, '--rust-root', WS], { SKIP_DOCS: '', GITHUB_ACTIONS: '', CI: '', ...env });

  it(
    'fails for an undocumented function without SKIP_DOCS',
    () => {
      const result = docs(workspace(undocumented), {});

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: clippy con los lints de documentación');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'skips it with SKIP_DOCS=1 outside CI and fails with it in CI',
    () => {
      const root = workspace(undocumented);

      const skipped = docs(root, { SKIP_DOCS: '1' });
      expect(skipped.status).toBe(0);
      expect(skipped.stdout).toContain('AVISO: SKIP_DOCS=1');
      expect(docs(root, { SKIP_DOCS: '1', GITHUB_ACTIONS: 'true' }).status).toBe(1);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('scripts/rust/deny.toml rejects a license outside the list (011 T032)', () => {
  // Dependencia local fuera del workspace, con la licencia dada: cargo-deny la revisa sin bajar nada.
  const withLicense = (license: string): string =>
    workspace({
      [`${FRAME}/Cargo.toml`]: crateManifest(
        'frame',
        '\n[dependencies]\nvendored = { path = "../../../../../vendored" }\n',
      ),
      'vendored/Cargo.toml': `[package]\nname = "vendored"\nversion = "0.1.0"\nedition = "2024"\nlicense = "${license}"\n`,
      'vendored/src/lib.rs': '',
    });
  const deny = (root: string): ReturnType<typeof runIn> =>
    runIn(root, [
      'cargo',
      'deny',
      '--manifest-path',
      `${WS}/Cargo.toml`,
      '--config',
      join(REPO_ROOT, 'scripts/rust/deny.toml'),
      '--offline',
      '--locked',
      'check',
      'licenses',
      'bans',
      'sources',
    ]);

  it.each(['MIT', 'GPL-2.0-only WITH Classpath-exception-2.0'])(
    'accepts %s',
    (license) => {
      const result = deny(withLicense(license));

      expect(result.stdout + result.stderr).toContain('licenses ok');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'rejects GPL-3.0-only',
    () => {
      const result = deny(withLicense('GPL-3.0-only'));

      expect(result.status).not.toBe(0);
      expect(result.stdout + result.stderr).toContain('licenses FAILED');
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});
