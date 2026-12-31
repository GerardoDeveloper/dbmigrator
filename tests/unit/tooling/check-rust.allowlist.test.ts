// check-rust.py check, reglas del diseño por lista de lo permitido (015 T033d y T036d): el grafo real de cargo (drivers
// de motores y caminos transitivos por el registro), `publish = false`, rust-toolchain.toml con el canal de tools.lock,
// todo Cargo.toml del workspace es miembro y el Cargo.lock al día. Cada caso siembra una falla sobre GOOD_WORKSPACE.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';
import {
  CARGO_TEST_TIMEOUT_MS,
  CHECK_RUST,
  crateManifest,
  FRAME,
  GOOD_WORKSPACE,
  LINTS_FILE,
  runIn,
  rustTree,
  WS,
} from './rust-fixture.ts';

afterAll(removeTrees);

const PYTHON = '/usr/bin/python3';
const RUST_VERSION = /^RUST_VERSION=(.+)$/mu.exec(readFileSync(join(REPO_ROOT, 'docker/dev/tools.lock'), 'utf8'))?.[1];

function check(files: Readonly<Record<string, string>>): ReturnType<typeof runIn> {
  return runIn(rustTree({ ...GOOD_WORKSPACE, ...files }), [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);
}

describe('check-rust.py check: a generic crate reaches nothing forbidden in the resolved graph', () => {
  it(
    'fails when a generic crate declares an engine driver',
    () => {
      const result = check({ [`${FRAME}/Cargo.toml`]: crateManifest('frame', '\n[dependencies]\ntokio-postgres = "0.7"\n') });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${FRAME}/Cargo.toml: [crate-depends-on-engine] declara tokio-postgres:`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails when tauri arrives through a registry crate with an innocent name, and shows the path',
    () => {
      const result = check({ [`${FRAME}/Cargo.toml`]: crateManifest('frame', '\n[dependencies]\nwebview-shim = "1"\n') });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('[crate-depends-on-tauri] alcanza tauri por frame → webview-shim → tauri:');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'lets an app crate use that same registry crate (control)',
    () => {
      const result = check({
        [`${WS}/app-crates/ui/Cargo.toml`]: crateManifest(
          'ui',
          '\n[dependencies]\nframe = { path = "../../crates/frame" }\nwebview-shim = "1"\n',
        ),
      });

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py check: own crates and manifests', () => {
  it(
    'fails for a member crate without publish = false',
    () => {
      const manifest = crateManifest('frame').replace('publish = false\n', '');
      const result = check({ [`${FRAME}/Cargo.toml`]: manifest });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${FRAME}/Cargo.toml: [crate-publishable]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails for a nested workspace inside the shell, which is not a member',
    () => {
      const result = check({
        [`${WS}/tools/gen/Cargo.toml`]:
          '[package]\nname = "gen"\nversion = "0.1.0"\nedition = "2024"\npublish = false\n\n[workspace]\n',
        [`${WS}/tools/gen/src/main.rs`]: 'fn main() {}\n',
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${WS}/tools/gen: [crate-not-member]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'ends with code 2 and a message when the Cargo.lock is missing (cargo metadata --locked)',
    () => {
      const result = runIn(makeTree(GOOD_WORKSPACE), [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);

      expect(result.status).toBe(2);
      expect(result.stderr).toContain('check-rust: cargo metadata falló');
      expect(result.stderr).not.toContain('Traceback');
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py check: rust-toolchain.toml is the only allowed tool config', () => {
  it(
    'accepts the channel of docker/dev/tools.lock with components and profile (control)',
    () => {
      const result = check({
        [`${WS}/rust-toolchain.toml`]: `[toolchain]\nchannel = "${RUST_VERSION ?? ''}"\ncomponents = ["clippy", "rustfmt"]\nprofile = "minimal"\n`,
      });

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each([
    ['another channel', '[toolchain]\nchannel = "nightly"\n', 'channel = '],
    ['a key outside the list', `[toolchain]\nchannel = "${RUST_VERSION ?? ''}"\npath = "/opt/other"\n`, 'path'],
  ])(
    'rejects %s',
    (_case, content, shown) => {
      const result = check({ [`${WS}/rust-toolchain.toml`]: content });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${WS}/rust-toolchain.toml: [tool-config-not-allowed]`);
      expect(result.stderr).toContain(shown);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each(['rustfmt.toml', `${WS}/.rustfmt.toml`, `${WS}/rust-toolchain`])(
    'rejects %s',
    (file) => {
      const result = check({ [file]: 'max_width = 200\n' });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${file}: [tool-config-not-allowed]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});
