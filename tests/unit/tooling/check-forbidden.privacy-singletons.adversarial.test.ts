// Pruebas adversariales de test-breaker sobre 015 T026 (user-data-in-request, FR-035) y T029 (global-singleton,
// FR-037). Buscan descuidos creíbles que se escapan y falsos positivos con código que la app va a escribir. Ninguna
// muestra trae un email entero en un literal de este archivo: se arma con join, porque check:forbidden revisa tests/.
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { lineSendsEmail } from '../../../scripts/check-forbidden/emails.ts';
import { scanPrivacyLines } from '../../../scripts/check-forbidden/line-rules.ts';
import type { RuleId } from '../../../scripts/check-forbidden/rules.ts';
import { scanScript } from '../../../scripts/check-forbidden/script-scan.ts';
import { runBounded } from '../../support/bounded-spawn.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const EMAIL = ['usuario', 'example.com'].join('@');
const PRODUCT = 'src/backend/infrastructure/updater/client.ts';
const SINGLETON_PATH = 'src/backend/infrastructure/clock/SystemClock.ts';
// Tope de una línea larga: con un recorrido lineal tarda milisegundos; con uno cuadrático, minutos.
const LONG_LINE_CHARS = 1_000_000;
const LONG_LINE_TIMEOUT_MS = 20_000;
const PY_TIMEOUT_MS = 60_000;

// Líneas en las que un archivo TS rompe una regla dada, revisado con el parser.
function ruleLines(text: string, rule: RuleId, path = PRODUCT): number[] {
  const lines: number[] = [];
  scanScript({ path, extension: '.ts', text, engines: undefined }, (found: RuleId, line: number) => {
    if (found === rule) {
      lines.push(line);
    }
  });
  return lines;
}

// Líneas que la regla de privacidad por línea marca en un archivo de texto (scripts, Rust, Python, YAML).
function textLines(text: string): number[] {
  const lines: number[] = [];
  scanPrivacyLines(text, (_rule, line) => {
    lines.push(line);
  });
  return lines;
}

describe('user-data-in-request: false positives with addresses that are not a user email', () => {
  // Un repositorio por SSH o una cadena de conexión con usuario no mandan un dato del usuario a un servicio: emailInUrl
  // ya excluye la autoridad, pero el nombre de la variable («url») las marca igual.
  it.each([
    ['a git remote in a url variable', `export const repoUrl = '${['git', 'github.com'].join('@')}:org/repo.git';\n`],
    [
      'a connection string in a url variable',
      `export const databaseUrl = 'postgres://${['app', 'db.internal'].join('@')}:5432/app';\n`,
    ],
  ])('does not report %s', (_label, text) => {
    expect(ruleLines(text, 'user-data-in-request')).toEqual([]);
  });

  // HEADER usa /i, así que «-a» y «-h» cuentan como «-A»/«-H» de curl: rsync -a y git commit -a con un autor fallan.
  it.each([
    ['rsync -a to a deploy host', `rsync -a ./dist ${['deploy', 'web.example.com'].join('@')}:/srv/app`],
    ['git commit -a with an author', `git commit -a --author="Nombre <${EMAIL}>" -m "fix"`],
    ['ssh -A to a bastion', `ssh -A ${['deploy', 'bastion.example.com'].join('@')}`],
  ])('does not report %s in a script', (_label, line) => {
    expect(lineSendsEmail(line)).toBe(false);
  });
});

describe('user-data-in-request: credible slips that escape', () => {
  // Una plantilla con sustituciones se une con espacios y el espacio corta la URL antes de la consulta con el email.
  it('reports a template URL with a substitution before the email', () => {
    const text = `const target = \`https://api.example.com/users/\${id}?contact=${EMAIL}\`;\nexport { target };\n`;

    expect(ruleLines(text, 'user-data-in-request')).toEqual([1]);
  });

  // `params` de HttpClient de Angular (o de axios) termina en la consulta de la URL, igual que URLSearchParams.
  it('reports an email in the params of an Angular HttpClient call', () => {
    const text = `export const load = (http: H) => http.get('https://api.example.com/v', { params: { c: '${EMAIL}' } });\n`;

    expect(ruleLines(text, 'user-data-in-request')).toEqual([1]);
  });

  // encodeURIComponent no cambia el dato: sigue viajando en la URL.
  it('reports an email wrapped in encodeURIComponent inside a fetch URL', () => {
    const text = `void fetch(\`https://api.example.com/?c=\${encodeURIComponent('${EMAIL}')}\`);\n`;

    expect(ruleLines(text, 'user-data-in-request')).toEqual([1]);
  });

  // rustfmt parte una llamada larga en varias líneas: el nombre de la cabecera queda en una y el email en otra. Es
  // justo el cliente del updater (Rust, 012 T021).
  it('reports a Rust header split by rustfmt across lines', () => {
    const text = `let req = client\n    .get(url)\n    .header(\n        "X-Contact",\n        "${EMAIL}",\n    );\n`;

    expect(textLines(text)).toEqual([5]);
  });

  // Un diccionario de cabeceras de Python en varias líneas: «"From": "…"» no coincide con «From:\s».
  it('reports a multi-line Python headers dict with From', () => {
    const text = `headers = {\n    "From": "${EMAIL}",\n}\nrequests.get(URL, headers=headers)\n`;

    expect(textLines(text)).toEqual([2]);
  });
});

describe('user-data-in-request: cost with a long line', () => {
  // EMAIL y URL_PATTERN no están anclados y su primera clase es codiciosa: cada posición de inicio recorre el resto de
  // la línea, O(c²). Un JSON o un JS minificado de 1 MB en una sola línea cuelga check:forbidden. Corre en un proceso
  // aparte con tope, porque un bucle síncrono no lo corta el tope de Vitest (L-018).
  it('scans a one-megabyte line without an email before the process cap', () => {
    const module = join(REPO_ROOT, 'scripts/check-forbidden/emails.ts');
    const code =
      `import { lineSendsEmail } from ${JSON.stringify(module)};\n` +
      `process.stdout.write(String(lineSendsEmail('a'.repeat(${String(LONG_LINE_CHARS)}))));\n`;
    const result = runBounded(process.execPath, ['--input-type=module', '-e', code], {
      cwd: REPO_ROOT,
      timeoutMs: LONG_LINE_TIMEOUT_MS,
    });

    expect(result.stdout).toBe('false');
  });
});

describe('global-singleton: eager singletons that escape', () => {
  // El Singleton ansioso clásico: constructor privado y una instancia estática de solo lectura. No es una colección,
  // así que isStaticState lo deja pasar.
  it('reports a static readonly instance with a private constructor', () => {
    const text = 'export class Clock {\n  static readonly INSTANCE = new Clock();\n  private constructor() {}\n}\n';

    expect(ruleLines(text, 'global-singleton', SINGLETON_PATH)).toEqual([2]);
  });

  // Un objeto contenedor de módulo es el reemplazo de un `let`: se muta por propiedad.
  it('reports a module holder object that is mutated', () => {
    const text =
      'const state: { current: number } = { current: 0 };\nexport const bump = (): void => {\n  state.current += 1;\n};\n';

    expect(ruleLines(text, 'global-singleton', SINGLETON_PATH)).toEqual([1]);
  });
});

describe('global-singleton: false positives with code the app will write', () => {
  // Un puerto de AWS o de un motor que lee una instancia de base por id (RDS «DB instance») no es un Singleton.
  it('does not report a repository method that reads a database instance by id', () => {
    const text = 'export class RdsInstances {\n  getInstance(id: string): number {\n    return id.length;\n  }\n}\n';

    expect(ruleLines(text, 'global-singleton', SINGLETON_PATH)).toEqual([]);
  });

  // `declare global` solo tipa globalThis; no crea estado.
  it('does not report a var inside declare global', () => {
    const text = 'declare global {\n  var dbmTestHook: (() => void) | undefined;\n}\nexport {};\n';

    expect(ruleLines(text, 'global-singleton', SINGLETON_PATH)).toEqual([]);
  });
});

describe('global-singleton in Rust: lexer edge cases', () => {
  // Un archivo con BOM (rustc lo acepta) no debe esconder un static mut en la primera línea.
  it('reports a static mut on the first line of a file with a BOM', () => {
    const code =
      'import io, json, sys\nsys.dont_write_bytecode = True\nsys.path.insert(0, sys.argv[1])\n' +
      'from rust_hidden import Chars\nfrom rust_singletons import singleton_lines\n' +
      'print(json.dumps([list(singleton_lines(Chars(io.StringIO(s)))) for s in json.loads(sys.argv[2])]))\n';
    const sources = ['\uFEFFstatic mut COUNTER: u32 = 0;\n', 'static mut A: u8 = 0;\r\nstatic mut B: u8 = 0;\r\n'];
    const result = runBounded(
      '/usr/bin/python3',
      ['-I', '-c', code, join(REPO_ROOT, 'scripts/dev'), JSON.stringify(sources)],
      {
        cwd: REPO_ROOT,
        timeoutMs: PY_TIMEOUT_MS,
      },
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([[1], [1, 2]]);
  });
});
