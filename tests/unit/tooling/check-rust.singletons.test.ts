// check-rust.py check y los singletons globales en Rust (015 T029, FR-037): static mut, lazy_static! y un static con
// mutabilidad interior (Mutex, RwLock, RefCell, Cell, Atomic*, también dentro de OnceLock, LazyLock o thread_local!)
// fallan; un static inmutable, un OnceLock<T> que se escribe una vez y el texto de comentarios y cadenas pasan.
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { runBounded } from '../../support/bounded-spawn.ts';
import { removeTrees, REPO_ROOT } from './fixture-tree.ts';
import {
  CARGO_TEST_TIMEOUT_MS,
  CHECK_RUST,
  FRAME,
  GOOD_WORKSPACE,
  LINTS_FILE,
  runIn,
  rustTree,
  WS,
} from './rust-fixture.ts';

afterAll(removeTrees);

const PYTHON = '/usr/bin/python3';
const SCRIPTS = join(REPO_ROOT, 'scripts/dev');
const PY_TIMEOUT_MS = 60_000;

// Líneas que singleton_lines rinde para cada fuente, en una sola corrida de Python.
function singletonLines(sources: readonly string[]): number[][] {
  const code =
    'import io, json, sys\nsys.dont_write_bytecode = True\nsys.path.insert(0, sys.argv[1])\n' +
    'from rust_hidden import Chars\nfrom rust_singletons import singleton_lines\n' +
    'print(json.dumps([list(singleton_lines(Chars(io.StringIO(s)))) for s in json.loads(sys.argv[2])]))\n';
  const result = runBounded(PYTHON, ['-I', '-c', code, SCRIPTS, JSON.stringify(sources)], {
    cwd: REPO_ROOT,
    timeoutMs: PY_TIMEOUT_MS,
  });
  if (result.status !== 0) {
    throw new Error(`python falló (${String(result.status)}):\n${result.stderr}`);
  }
  return JSON.parse(result.stdout) as number[][];
}

const REJECTED: readonly (readonly [string, string, number])[] = [
  ['static mut', 'static mut COUNTER: u32 = 0;\n', 1],
  ['pub static mut', '//! M.\npub static mut STATE: Option<u8> = None;\n', 2],
  ['lazy_static!', 'lazy_static::lazy_static! {\n    static ref S: String = String::new();\n}\n', 1],
  ['a static Mutex', 'static LOCK: std::sync::Mutex<u8> = std::sync::Mutex::new(0);\n', 1],
  ['an OnceLock with a Mutex', 'static APP: OnceLock<Mutex<App>> = OnceLock::new();\n', 1],
  ['a LazyLock with a RwLock', 'static CACHE: LazyLock<RwLock<Vec<u8>>> = LazyLock::new(Default::default);\n', 1],
  ['an atomic counter', 'pub(crate) static NEXT: AtomicU64 = AtomicU64::new(0);\n', 1],
  ['a thread_local RefCell', 'thread_local! {\n    static BUF: RefCell<Vec<u8>> = RefCell::new(Vec::new());\n}\n', 2],
  ['an extern static mut', 'unsafe extern "C" {\n    static mut errno: i32;\n}\n', 2],
  ['a type split over lines', 'static S:\n    Arc<\n        Mutex<u8>> = todo();\n', 1],
];

const ALLOWED: readonly (readonly [string, string])[] = [
  ['an immutable static', 'static NAME: &str = "DBMigrator";\nstatic TABLE: [u8; 2] = [1, 2];\n'],
  ['a set-once OnceLock', 'static CONFIG: OnceLock<Config> = OnceLock::new();\n'],
  ['a const with a Cell', 'const ZERO: Cell<u8> = Cell::new(0);\n'],
  ["a 'static lifetime", 'fn f(x: &\'static mut u8) -> &\'static str { let _ = x; "" }\n'],
  ['a Mutex in a local', 'fn f() {\n    let m = Mutex::new(0);\n    drop(m);\n}\n'],
  ['comments and strings', '// static mut X: u8 = 0;\n/* lazy_static! {} */\nconst S: &str = "static mut Y";\n'],
  ['a Mutex in the value of an immutable static', 'static N: usize = size_of::<Mutex<u8>>();\n'],
];

describe('check-rust.py rejects global singletons in Rust', () => {
  it('reports each form on the line of its static and allows what is not shared mutable state', () => {
    const lines = singletonLines([...REJECTED.map(([, code]) => code), ...ALLOWED.map(([, code]) => code)]);

    REJECTED.forEach(([label, , line], index) => {
      expect({ label, lines: lines[index] }).toEqual({ label, lines: [line] });
    });
    ALLOWED.forEach(([label], index) => {
      expect({ label, lines: lines[REJECTED.length + index] }).toEqual({ label, lines: [] });
    });
  });

  it(
    'fails `check` with a static Mutex in a member and passes the good workspace',
    () => {
      const bad = rustTree({
        ...GOOD_WORKSPACE,
        [`${FRAME}/src/state.rs`]: 'static APP: OnceLock<Mutex<u8>> = OnceLock::new();\n',
      });
      const good = rustTree(GOOD_WORKSPACE);

      const failed = runIn(bad, [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);
      const passed = runIn(good, [PYTHON, CHECK_RUST, 'check', WS, LINTS_FILE]);

      expect(failed.status).toBe(1);
      expect(failed.stderr).toContain(`${FRAME}/src/state.rs:1: [global-singleton]`);
      expect(passed.status).toBe(0);
    },
    CARGO_TEST_TIMEOUT_MS,
  );
});
