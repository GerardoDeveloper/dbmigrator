// Pruebas adversariales de check:forbidden (001 T007, test-breaker ronda 1): variantes de los patrones prohibidos que
// el control deja pasar y código legítimo de las tareas que siguen que el control bloquea. Todo patrón prohibido se
// escribe con escapes Unicode («\u002E», «\u0061») para que este archivo no se marque a sí mismo.
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const CLI = 'scripts/check-forbidden.ts';
const DISABLE = 'eslint-dis\u0061ble';
const PENDING = 'T\u004FDO';

function check(root: string): { status: number | null; stderr: string } {
  const { status, stderr } = runNode(CLI, ['--root', root]);
  return { status, stderr };
}

afterEach(removeTrees);

describe('check:forbidden lets violations through', () => {
  it.each([
    // Una directiva sin justificación seguida de código que casualmente tiene « -- ».
    ['src/backend/domain/a.ts', `/* ${DISABLE} max-params */ export const s = 'a -- b';\n`],
    // Configuración en línea: apaga la regla sin escribir la directiva de desactivación.
    ['src/backend/domain/b.ts', '/* eslint max-params: "\u006Fff" */\nexport const s = 1;\n'],
    ['src/backend/main/c.ts', "console['l\u006Fg']('x');\n"],
    ['tests/unit/d.test.ts', "it['\u006Fnly']('x', () => {});\n"],
    ['tests/unit/e.test.ts', "it.skip\n  ('x', () => {});\n".replace('.skip', '\u002Eskip')],
    ['src/backend/domain/f.ts', `// ${PENDING}s: quedan dos casos\nexport const s = 1;\n`],
  ])('rejects %s', (file, content) => {
    expect(check(makeTree({ [file]: content })).status).toBe(1);
  });

  // Formas de escribir el nombre de un motor que se usan como identificador de motor en el código.
  it.each([
    ["if (engine === 'sql_server') {}\n"],
    ["if (engine === 'sql-server') {}\n"],
    ['export const SQL_SERVER = 1;\n'],
    ["if (driver === 'oracledb') {}\n"],
    ["if (engine === 'pg') {}\n"],
  ])('rejects the engine identifier in %s outside plugins', (content) => {
    expect(check(makeTree({ 'src/backend/application/use-case.ts': content })).status).toBe(1);
  });

  it('rejects an engine name in a file name outside plugins', () => {
    expect(check(makeTree({ 'src/backend/application/postgres-mapper.ts': 'export const x = 1;\n' })).status).toBe(1);
  });

  it('scans a source file that is a symlink', () => {
    const root = makeTree({ 'outside/real.ts': `// ${PENDING}: completar\n`, 'src/backend/domain/keep.ts': '' });
    symlinkSync(join(root, 'outside/real.ts'), join(root, 'src/backend/domain/linked.ts'));

    expect(check(root).status).toBe(1);
  });

  it('requires the ADR of a Java driver directory', () => {
    expect(check(makeTree({ 'src/backend/drivers/jvm/db2/Driver.java': 'class Driver {}\n' })).status).toBe(1);
  });
});

describe('check:forbidden at scale', () => {
  // Tamaño extremo (015 FR-045, sin spread acumulativo): un archivo generado con muchas violaciones tiene que
  // terminar con la lista y el total, no con un RangeError de la pila.
  it('reports every violation of a file with 200 000 violating lines', () => {
    const content = `// ${PENDING} x\n`.repeat(200_000);

    const result = check(makeTree({ 'src/backend/domain/generated.ts': content }));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('200000 violación(es)');
  });
});

describe('check:forbidden blocks legitimate code of the next tasks', () => {
  // depcruise y ESLint permiten better-sqlite3 en infrastructure (App DB y TraceStore, feature 002); el import
  // obligatorio del paquete no puede hacer fallar check:forbidden.
  it('allows importing better-sqlite3 in infrastructure', () => {
    const files = {
      'src/backend/infrastructure/trace-store/open.ts':
        "import Database from 'better-sqlite3';\nexport const D = Database;\n",
    };

    const result = check(makeTree(files));

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('allows common words and identifiers that contain an engine name', () => {
    const files = {
      'src/backend/application/a.ts': 'export const accessToken = 1; // excelente, mongoose, Johana, postgrest\n',
    };

    expect(check(makeTree(files)).status).toBe(0);
  });

  it('allows a justified suppression with CRLF line endings and a BOM', () => {
    const content = `\uFEFF// ${DISABLE}-next-line no-console -- el CLI escribe su ayuda\r\nexport const a = 1;\r\n`;

    expect(check(makeTree({ 'src/backend/domain/a.ts': content })).status).toBe(0);
  });
});
