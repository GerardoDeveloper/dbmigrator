// check-rust.py check: #[doc(hidden)] prohibido en el código Rust del workspace (esquiva missing_docs; 011 T011, 015
// T036d), la lista de motores de rust_layout.py igual a la de scripts/check-forbidden/engine-names.ts (015 T033(e)) y el
// informe de alcance acotado aunque el camino sea largo (015 FR-045).
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { ENGINE_NAMES } from '../../../scripts/check-forbidden/engine-names.ts';
import { removeTrees, REPO_ROOT } from './fixture-tree.ts';
import { CARGO_TEST_TIMEOUT_MS, CHECK_RUST, FRAME, GOOD_WORKSPACE, LINTS_FILE, runIn, rustTree, WS } from './rust-fixture.ts';
import { runBounded } from '../../support/bounded-spawn.ts';

afterAll(removeTrees);

const PYTHON = '/usr/bin/python3';
const SCRIPTS = join(REPO_ROOT, 'scripts/dev');
const PY_TIMEOUT_MS = 60_000;
// Margen del largo del informe entre N y 10·N: los dígitos de más en los nombres y la ruta.
const LONGEST_SLACK = 30;

// Corre un fragmento de Python con scripts/dev en el camino de importación y devuelve su stdout como JSON.
function python(code: string, args: readonly string[] = []): unknown {
  const prelude = `import json, sys\nsys.dont_write_bytecode = True\nsys.path.insert(0, ${JSON.stringify(SCRIPTS)})\n`;
  const result = runBounded(PYTHON, ['-I', '-c', prelude + code, ...args], { cwd: REPO_ROOT, timeoutMs: PY_TIMEOUT_MS });
  if (result.status !== 0) {
    throw new Error(`python falló (${String(result.status)}):\n${result.stderr}`);
  }
  return JSON.parse(result.stdout) as unknown;
}

describe('check-rust.py check rejects #[doc(hidden)] in the Rust code of the workspace', () => {
  const hidden: Readonly<Record<string, string>> = {
    'a1.rs': '#[doc(hidden)]\npub fn x() {}\n',
    'a2.rs': '//! M.\n#![doc(hidden)]\n',
    'a3.rs': '#[doc ( /* c */ hidden )]\npub fn x() {}\n',
    'a4.rs': '#[cfg_attr(test, doc(hidden))]\npub fn x() {}\n',
    'a5.rs': '#[doc(inline,\n    hidden)]\npub use x::y;\n',
    'a6.rs': '#[doc(r#hidden)]\npub fn x() {}\n',
    'a7.rs': 'macro_rules! m {\n    () => { #[doc(hidden)] pub fn y() {} };\n}\n',
    'a8.rs':
      'const S: &str = r#"a "q" ]"#;\nconst C: char = \'"\';\nconst E: char = \'\\\'\';\n' +
      "fn f<'a>(x: &'a str) -> &'a str { x }\nconst B: u8 = b'[';\n#[doc(hidden)]\npub fn x() {}\n",
  };
  const lineOf: Readonly<Record<string, number>> = { 'a2.rs': 2, 'a5.rs': 1, 'a7.rs': 2, 'a8.rs': 6 };
  const allowed: Readonly<Record<string, string>> = {
    'n1.rs': '// #[doc(hidden)]\n/// #[doc(hidden)]\n/* /* nested */ #[doc(hidden)] */\n//! #[doc(hidden)]\n/** #[doc(hidden)] */\n',
    'n2.rs':
      'const A: &str = "#[doc(hidden)]";\nconst B: &str = r##"#[doc(hidden)]"#"##;\nconst C: &[u8] = b"#[doc(hidden)]";\n' +
      'const D: &str = "\\"#[doc(hidden)]";\nconst F: &core::ffi::CStr = c"#[doc(hidden)]";\nconst G: &[u8] = br#"#[doc(hidden)]"#;\n',
    'n3.rs': '#[doc = "hidden"]\npub fn x() {}\n#[allow(dead_code)]\nfn hidden() { let doc = 1; let _ = doc; }\n',
  };
  const files = (names: Readonly<Record<string, string>>): Record<string, string> =>
    Object.fromEntries(Object.entries(names).map(([name, code]) => [`${FRAME}/src/${name}`, code]));

  it(
    'reports every form of the attribute, in any member, and nothing inside comments, strings or other attributes',
    () => {
      const root = rustTree({
        ...GOOD_WORKSPACE,
        ...files(hidden),
        ...files(allowed),
        [`${WS}/src/hidden.rs`]: '#[doc(hidden)]\npub fn z() {}\n',
      });

      const result = runIn(root, [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);

      expect(result.status).toBe(1);
      for (const name of Object.keys(hidden)) {
        expect(result.stderr).toContain(`${FRAME}/src/${name}:${String(lineOf[name] ?? 1)}: [doc-hidden]`);
      }
      expect(result.stderr).toContain(`${WS}/src/hidden.rs:1: [doc-hidden]`);
      for (const name of Object.keys(allowed)) {
        expect(result.stderr).not.toContain(`${FRAME}/src/${name}`);
      }
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});

describe('rust_layout.py: the engine names are those of check-forbidden', () => {
  it('has exactly the list of engine-names.ts', () => {
    const names = python('import rust_layout\nprint(json.dumps(sorted(rust_layout.ENGINE_NAMES)))');

    expect(names).toEqual([...ENGINE_NAMES].sort());
  });

  it('flags crates named after the compound and short engine names, and not an unrelated crate', () => {
    const crates = ['sql-server-rs', 'sap_ase', 'azure-sql-x', 'hana-client', 'foxpro', 'dbase3', 'aurora-data', 'serde'];

    const kinds = python(
      'from rust_layout import forbidden_kind\n' +
        'print(json.dumps([forbidden_kind({"name": n, "id": n}, set()) for n in sys.argv[1:]]))',
      crates,
    );

    expect(kinds).toEqual(['engine', 'engine', 'engine', 'engine', 'engine', 'engine', 'engine', null]);
  });
});

describe('rust_layout.check_reach: the report stays bounded on a long chain (015 FR-045)', () => {
  // Cadena p0 → p1 → … → p(n-1) → tauri, todos genéricos: cada uno la alcanza.
  const chain = (n: number): { count: number; longest: number; sample: string } =>
    python(
      'from rust_layout import check_reach\nfrom rust_manifests import Report\n' +
        'n = int(sys.argv[1]); ids = [f"p{i}" for i in range(n)]\n' +
        'own = [{"id": i, "name": i, "manifest_path": f"/ws/crates/{i}/Cargo.toml", "source": None, "dependencies": []} for i in ids]\n' +
        'tauri = {"id": "tauri", "name": "tauri", "manifest_path": "/reg/tauri/Cargo.toml", "source": "registry", "dependencies": []}\n' +
        'nodes = [{"id": ids[i], "deps": [{"pkg": (ids + ["tauri"])[i + 1]}]} for i in range(n)] + [{"id": "tauri", "deps": []}]\n' +
        'meta = {"packages": own + [tauri], "workspace_members": ids, "resolve": {"nodes": nodes}}\n' +
        'report = Report(); check_reach(meta, own, report)\n' +
        'print(json.dumps({"count": len(report.lines), "longest": max(map(len, report.lines)), "sample": report.lines[0]}))',
      [String(n)],
    ) as { count: number; longest: number; sample: string };

  it('reports every crate with a message whose length does not grow with the chain (N and 10·N)', () => {
    const small = chain(200);
    const large = chain(2000);

    expect(small.count).toBe(200);
    expect(large.count).toBe(2000);
    // Solo crecen los dígitos de los nombres (p1999 contra p199): unos pocos caracteres, no la cadena entera.
    expect(large.longest).toBeLessThan(small.longest + LONGEST_SLACK);
    expect(large.sample).toContain('alcanza tauri por p0 → p1');
    expect(large.sample).toContain('→ … → tauri');
  });
});
