// verify-rust.sh endurecido (011 T011, T012; 015 T036d): cargo test --doc solo en los paquetes con biblioteca (el shell real
// es un workspace solo con binarios) y un entorno de cargo, rustc y clippy por lista de lo permitido: una variable del
// entorno no cambia el compilador, sus banderas, el runner de las pruebas ni la configuración de clippy.
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { makeTree, removeTrees } from './fixture-tree.ts';
import { CARGO_TEST_TIMEOUT_MS, FRAME, FRAME_LIB, GOOD_WORKSPACE, REAL_LINTS, runIn, VERIFY_RUST, WS } from './rust-fixture.ts';

afterAll(removeTrees);

const BASH = '/bin/bash';
const FAKE_DENY = 'fake-bin/cargo-deny';
// cargo-deny falso: guarda el entorno que recibe (el mismo que reciben cargo y clippy) y pasa.
const FAKE_DENY_SCRIPT = '#!/bin/sh\nenv > "$PWD/deny-env.txt"\nexit 0\n';
// Envoltorio de rustc que apaga todos los lints: lo que un entorno hostil usaría para esquivar clippy.
const CAPPER = 'fake-bin/capper';
const CAPPER_SCRIPT = '#!/bin/sh\nexec "$@" --cap-lints=allow\n';
// Uso inútil de vec! (clippy::useless_vec, del grupo perf, en forbid): la falla sembrada.
const USELESS_VEC = '\n/// Largo.\n#[must_use]\npub fn len() -> usize {\n    let v = &vec![1, 2, 3];\n    v.len()\n}\n';
const PERF_VIOLATION = { [`${FRAME}/src/lib.rs`]: FRAME_LIB + USELESS_VEC };
// CA propia del árbol de prueba. Tiene que existir: cargo (openssl-probe) reemplaza SSL_CERT_FILE por la CA del sistema
// cuando apunta a un archivo que no está, así que una ruta del entorno de quien corre la prueba la haría depender de él.
const SEEDED_CA = 'seeded-ca.crt';
const TRIPLE = process.arch === 'arm64' ? 'AARCH64_UNKNOWN_LINUX_GNU' : 'X86_64_UNKNOWN_LINUX_GNU';
// Un workspace como el shell real de 012 T001: un solo paquete, solo con binario.
const BIN_ONLY: Readonly<Record<string, string>> = {
  [`${WS}/Cargo.toml`]:
    '[package]\nname = "dbmigrator-shell"\nversion = "0.1.0"\nedition = "2024"\npublish = false\n\n' +
    `[lints]\nworkspace = true\n\n[workspace]\nresolver = "3"\n\n${REAL_LINTS}`,
  [`${WS}/src/main.rs`]: '//! Shell.\n\nfn main() {}\n',
};

// Arma el árbol (el workspace bueno salvo `base`) con los ejecutables falsos y el Cargo.lock, y devuelve su raíz.
function workspace(files: Readonly<Record<string, string>>, base = GOOD_WORKSPACE): string {
  const root = makeTree({ ...base, [FAKE_DENY]: FAKE_DENY_SCRIPT, [CAPPER]: CAPPER_SCRIPT, ...files });
  chmodSync(join(root, FAKE_DENY), 0o755);
  chmodSync(join(root, CAPPER), 0o755);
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

describe('verify-rust.sh --docs on a workspace without library targets', () => {
  it(
    'passes and warns that there are no doc tests, instead of failing with «no library targets»',
    () => {
      const result = verifyRust(workspace({}, BIN_ONLY), ['--docs']);

      expect(result.stderr).not.toContain('FALLA');
      expect(result.stdout + result.stderr).not.toContain('no library targets');
      expect(result.stdout).toContain('AVISO');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('verify-rust.sh: the environment cannot loosen the checks (allow-list)', () => {
  it.each([
    ['RUSTC_WRAPPER', `fake-bin/capper`],
    ['CARGO_BUILD_RUSTC_WRAPPER', `fake-bin/capper`],
    ['RUSTC_WORKSPACE_WRAPPER', `fake-bin/capper`],
    ['CARGO_BUILD_RUSTFLAGS', '--cap-lints=allow'],
    [`CARGO_TARGET_${TRIPLE}_RUSTFLAGS`, '--cap-lints=allow'],
    ['RUSTFLAGS', '--cap-lints=allow'],
  ])(
    'still fails clippy on a perf violation with %s set',
    (name, value) => {
      const root = workspace(PERF_VIOLATION);
      const resolved = value.startsWith('fake-bin/') ? join(root, value) : value;

      const result = verifyRust(root, [], { [name]: resolved });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: clippy');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'still fails clippy when the cargo home config sets a rustc wrapper',
    () => {
      const root = workspace({ ...PERF_VIOLATION, 'home/config.toml': '' });
      writeFileSync(join(root, 'home/config.toml'), `[build]\nrustc-wrapper = ${JSON.stringify(join(root, CAPPER))}\n`);

      const result = verifyRust(root, [], { CARGO_HOME: join(root, 'home') });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: clippy');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'still fails cargo test on a failing test when a target runner is set in the environment',
    () => {
      const root = workspace({ [`${FRAME}/src/lib.rs`]: FRAME_LIB.replace('size(1), 5', 'size(1), 6') });

      const result = verifyRust(root, [], { [`CARGO_TARGET_${TRIPLE}_RUNNER`]: '/bin/true' });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('FALLA: cargo test');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'keeps the cache folders, the proxy and the CA, and drops the clippy configuration (positive control)',
    () => {
      const root = workspace({ [SEEDED_CA]: 'CA de prueba\n' });
      const ca = join(root, SEEDED_CA);

      const result = verifyRust(root, [], {
        HTTPS_PROXY: 'http://proxy.invalid:3128',
        SSL_CERT_FILE: ca,
        CLIPPY_CONF_DIR: join(root, 'clippy'),
        CLIPPY_ARGS: '-Aclippy::all',
      });

      expect(result.stderr).not.toContain('FALLA');
      expect(result.status).toBe(0);
      const env = readFileSync(join(root, 'deny-env.txt'), 'utf8').split('\n');
      for (const kept of ['HTTPS_PROXY=http://proxy.invalid:3128', `SSL_CERT_FILE=${ca}`, 'CARGO_NET_OFFLINE=true']) {
        expect(env).toContain(kept);
      }
      expect(env).toContain(`CARGO_TARGET_DIR=${join(root, 'target')}`);
      expect(env.filter((line) => line.startsWith('CLIPPY_'))).toEqual([]);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});
