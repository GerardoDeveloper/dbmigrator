// check-rust.py check, licenses y doc-flags (015 T033d y T036d, 011 T011 y T032): reglas que se deciden con cargo
// metadata y los manifiestos, sin compilar. Cada caso siembra una falla sobre el workspace bueno de rust-fixture.ts.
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
  REAL_LINTS,
  runIn,
  rustTree,
  UI,
  WS,
  workspaceWithLints,
} from './rust-fixture.ts';

afterAll(removeTrees);

const PYTHON = '/usr/bin/python3';

function check(files: Readonly<Record<string, string>>): { status: number | null; stderr: string; stdout: string } {
  const root = rustTree({ ...GOOD_WORKSPACE, ...files });
  return runIn(root, [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);
}

describe('check-rust.py check: the good workspace passes (positive control)', () => {
  it(
    'reports no violations for the shell, an app crate and a generic crate with README',
    () => {
      const result = check({});

      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('check-rust check: 0 violación(es)');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'lets an app crate depend on tauri: app-crates/ is not a generic crate',
    () => {
      const result = check({ [`${UI}/Cargo.toml`]: crateManifest('ui', '\n[dependencies]\ntauri = "2"\n') });

      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'lets a generic crate depend on another generic crate and on a registry crate',
    () => {
      const result = check({
        [`${FRAME}/Cargo.toml`]: crateManifest(
          'frame',
          '\n[dependencies]\ncodec = { path = "../codec" }\nserde = "1"\n',
        ),
        [`${WS}/crates/codec/Cargo.toml`]: crateManifest('codec'),
        [`${WS}/crates/codec/src/lib.rs`]: '//! Codec.\n',
        [`${WS}/crates/codec/README.md`]: '# codec\n\nCódec.\n',
      });

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py check: a generic crate does not declare tauri or an app crate (T033d)', () => {
  it.each([
    ['a dependency', '\n[dependencies]\ntauri = "2"\n', 'tauri'],
    ['a dev-dependency', '\n[dev-dependencies]\ntauri-build = "2"\n', 'tauri-build'],
    ['a build-dependency', '\n[build-dependencies]\ntauri-utils = "2"\n', 'tauri-utils'],
    ['a target dependency', '\n[target.\'cfg(unix)\'.dependencies]\ntauri-plugin-shell = "2"\n', 'tauri-plugin-shell'],
    [
      'a renamed dependency',
      '\n[dependencies]\nwindow = { package = "tauri", version = "2" }\n',
      'window (package = tauri)',
    ],
    ['the WebView runtime', '\n[dependencies]\nwry = "0.50"\n', 'wry'],
  ])(
    'fails with tauri as %s',
    (_case, tail, shown) => {
      const result = check({ [`${FRAME}/Cargo.toml`]: crateManifest('frame', tail) });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${FRAME}/Cargo.toml: [crate-depends-on-tauri] declara ${shown}:`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails with tauri inherited from the workspace (workspace = true)',
    () => {
      const result = check({
        [`${WS}/Cargo.toml`]: `${GOOD_WORKSPACE[`${WS}/Cargo.toml`] ?? ''}\n[workspace.dependencies]\ntauri = "2"\n`,
        [`${FRAME}/Cargo.toml`]: crateManifest('frame', '\n[dependencies]\ntauri = { workspace = true }\n'),
      });

      expect(result.stderr).toContain('[crate-depends-on-tauri] declara tauri:');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each([
    ['an app crate', 'settings = { path = "../../app-crates/settings" }', 'settings'],
    ['the shell itself', 'dbmigrator-shell = { path = "../.." }', 'dbmigrator-shell'],
    [
      'a renamed app crate',
      'cfg = { package = "settings", path = "../../app-crates/settings" }',
      'cfg (package = settings)',
    ],
  ])(
    'fails when it depends on %s',
    (_case, dependency, shown) => {
      const result = check({
        [`${WS}/app-crates/settings/Cargo.toml`]: crateManifest('settings'),
        [`${WS}/app-crates/settings/src/lib.rs`]: '//! Ajustes.\n',
        [`${FRAME}/Cargo.toml`]: crateManifest('frame', `\n[dev-dependencies]\n${dependency}\n`),
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${FRAME}/Cargo.toml: [crate-depends-on-app] declara ${shown}:`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py check: every folder of crates/ is a member crate with a README (T033(f))', () => {
  it.each([
    ['without README.md', { [`${FRAME}/README.md`]: '' }, 'crate-without-readme'],
    ['with a README.md of only spaces', { [`${FRAME}/README.md`]: ' \n\t\n' }, 'crate-without-readme'],
  ])(
    'fails for a crate %s',
    (_case, files, rule) => {
      const tree = { ...files };
      const result = check(tree);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${FRAME}: [${rule}]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails for a loose file in crates/ and ignores hidden ones',
    () => {
      const result = check({ [`${WS}/crates/notes.rs`]: '//! suelto\n', [`${WS}/crates/.gitkeep`]: '' });

      expect(result.stderr).toContain(`${WS}/crates/notes.rs: [file-outside-crate]`);
      expect(result.stderr).not.toContain('.gitkeep');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails for a crate folder that is not a workspace member',
    () => {
      const result = check({
        [`${WS}/Cargo.toml`]: workspaceWithLints(REAL_LINTS).replace('"crates/*"', '"crates/frame"'),
        [`${WS}/crates/orphan/Cargo.toml`]: crateManifest('orphan'),
        [`${WS}/crates/orphan/README.md`]: '# orphan\n\nSuelto.\n',
      });

      expect(result.stderr).toContain(`${WS}/crates/orphan: [crate-not-member]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py check: the workspace brings the lint table whole and every crate inherits it (T036d, 011 T011)', () => {
  it.each([
    ['without clippy::perf', REAL_LINTS.replace(/^perf = .*$/mu, '')],
    [
      'with clippy::perf in deny',
      REAL_LINTS.replace('level = "forbid", priority = -1', 'level = "deny", priority = -1'),
    ],
    ['without forbidden_lint_groups', REAL_LINTS.replace(/^forbidden_lint_groups = .*$/mu, '')],
    ['with missing_docs allowed', REAL_LINTS.replace('missing_docs = "warn"', 'missing_docs = "allow"')],
  ])(
    'fails %s',
    (_case, lints) => {
      const result = check({ [`${WS}/Cargo.toml`]: workspaceWithLints(lints) });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${WS}/Cargo.toml: [workspace-lints-missing]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'reports the missing table even though cargo then refuses the members that inherit it',
    () => {
      const result = check({ [`${WS}/Cargo.toml`]: workspaceWithLints('') });

      expect(result.status).toBe(2);
      expect(result.stderr).toContain(`${WS}/Cargo.toml: [workspace-lints-missing]`);
      expect(result.stderr).toContain('check-rust: cargo metadata falló');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it(
    'fails when the workspace adds a lint that loosens and accepts one that tightens',
    () => {
      const lints = REAL_LINTS.replace(
        '[workspace.lints.clippy]\n',
        '[workspace.lints.clippy]\nuseless-vec = "allow"\nunwrap_used = "deny"\n',
      );
      const result = check({ [`${WS}/Cargo.toml`]: workspaceWithLints(lints) });

      expect(result.stderr).toContain(
        '[workspace-lints-loosened] [workspace.lints] suma clippy::useless_vec en «allow»',
      );
      expect(result.stderr).not.toContain('unwrap_used');
    },
    CARGO_TEST_TIMEOUT_MS,
  );

  it.each([
    ['a generic crate without [lints]', FRAME, '[package]\nname = "frame"\nversion = "0.1.0"\nedition = "2024"\n'],
    [
      'an app crate with its own lints',
      UI,
      '[package]\nname = "ui"\nversion = "0.1.0"\nedition = "2024"\n\n[lints.clippy]\nperf = "allow"\n',
    ],
  ])(
    'fails for %s',
    (_case, dir, manifest) => {
      const result = check({ [`${dir}/Cargo.toml`]: manifest, [`${UI}/src/lib.rs`]: '//! UI.\n' });

      expect(result.stderr).toContain(`${dir}/Cargo.toml: [crate-lints-not-inherited]`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py check: no .cargo/config of the repo changes the compiler flags', () => {
  it.each([
    {
      name: 'build.rustflags in the workspace',
      file: `${WS}/.cargo/config.toml`,
      content: '[build]\nrustflags = ["--cap-lints=allow"]\n',
      key: 'build.rustflags',
    },
    {
      name: 'a rustc wrapper in a parent folder',
      file: 'src/.cargo/config.toml',
      content: '[build]\nrustc-wrapper = "/bin/true"\n',
      key: 'build.rustc-wrapper',
    },
    {
      name: 'target rustflags in the old file name',
      file: '.cargo/config',
      content: '[target.\'cfg(unix)\']\nrustflags = ["-Awarnings"]\n',
      key: 'target.cfg(unix).rustflags',
    },
    {
      // Antes se aceptaba; con la lista de permitidos vacía, el repo no configura cargo ni con un alias.
      name: 'a config that only sets aliases',
      file: `${WS}/.cargo/config.toml`,
      content: '[alias]\nlint = "clippy"\n',
      key: 'alias.lint',
    },
  ])(
    'fails with $name',
    ({ file, content, key }) => {
      const result = check({ [file]: content });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${file}: [cargo-config-flags] ${key}:`);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('check-rust.py licenses: cargo-deny allows exactly the licenses of ci.yml (011 T032)', () => {
  it('passes with the real ci.yml and deny.toml (positive control)', () => {
    const result = runIn(REPO_ROOT, [
      PYTHON,
      CHECK_RUST,
      'licenses',
      '.github/workflows/ci.yml',
      'scripts/rust/deny.toml',
    ]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('fails in both directions when the lists differ', () => {
    const root = makeTree({
      'ci.yml':
        'jobs:\n  a:\n    steps:\n      - with:\n          allow-licenses: >-\n            MIT, Apache-2.0,\n            ISC\n          other: x\n',
      'deny.toml': '[licenses]\nallow = ["MIT", "Apache-2.0", "GPL-3.0-only"]\n',
    });

    const result = runIn(root, [PYTHON, CHECK_RUST, 'licenses', 'ci.yml', 'deny.toml']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('deny.toml: [license-not-in-ci] permite GPL-3.0-only');
    expect(result.stderr).toContain('deny.toml: [license-missing] no permite ISC');
    expect(result.stderr).not.toContain('other');
  });

  it('fails with a usage error when ci.yml has no allow-licenses', () => {
    const root = makeTree({ 'ci.yml': 'jobs: {}\n', 'deny.toml': '[licenses]\nallow = []\n' });

    expect(runIn(root, [PYTHON, CHECK_RUST, 'licenses', 'ci.yml', 'deny.toml']).status).toBe(2);
  });
});

describe('check-rust.py doc-flags: the documentation lints come from the single source (011 T011)', () => {
  it.each([
    ['allow', '-A'],
    ['forbid', '-F'],
  ])('prints the warn lints of workspace-lints.toml with %s', (mode, flag) => {
    const result = runIn(REPO_ROOT, [PYTHON, CHECK_RUST, 'doc-flags', LINTS_FILE, mode]);

    expect(result.status).toBe(0);
    expect(result.stdout.trim().split('\n')).toEqual(
      [
        'missing_docs',
        'clippy::missing_docs_in_private_items',
        'clippy::missing_errors_doc',
        'clippy::missing_panics_doc',
        'clippy::undocumented_unsafe_blocks',
      ].flatMap((lint) => [flag, lint]),
    );
  });

  it('rejects a source table with a level other than forbid or warn', () => {
    const root = makeTree({ 'lints.toml': '[workspace.lints.clippy]\nperf = "deny"\n' });

    const result = runIn(root, [PYTHON, CHECK_RUST, 'doc-flags', join(root, 'lints.toml'), 'allow']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('niveles fuera de forbid/warn');
  });
});
