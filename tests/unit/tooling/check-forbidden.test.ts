// check:forbidden (001 T007, quickstart escenario 3): cada regla con su caso que falla y el caso que pasa.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { findEngineName } from '../../../scripts/check-forbidden/engine-names.ts';
import { makeTree, removeTrees, runNode, REPO_ROOT } from './fixture-tree.ts';
import { SAMPLES } from './forbidden-samples.ts';

const CLI = 'scripts/check-forbidden.ts';

function check(files: Readonly<Record<string, string>>): { status: number | null; stderr: string } {
  const { status, stderr } = runNode(CLI, ['--root', makeTree(files)]);
  return { status, stderr };
}

afterEach(removeTrees);

describe('check:forbidden text rules', () => {
  it.each([
    ['pending-marker', 'src/backend/domain/a.ts', SAMPLES.pendingUpper],
    ['pending-marker', 'tests/unit/a.test.ts', SAMPLES.fixme],
    ['pending-marker', 'src/backend/drivers/go/cmd/main.go', SAMPLES.pendingUpper],
    ['focused-or-skipped-test', 'tests/unit/a.test.ts', SAMPLES.focusedIt],
    ['focused-or-skipped-test', 'tests/unit/b.test.ts', SAMPLES.skippedDescribe],
    ['focused-or-skipped-test', 'tests/unit/c.test.ts', SAMPLES.skipIf],
    ['focused-or-skipped-test', 'tests/unit/d.test.ts', SAMPLES.todoTest],
    ['console-log', 'src/backend/main/a.ts', SAMPLES.consoleLog],
    ['console-log', 'scripts/tool.ts', SAMPLES.consoleLog],
    ['ts-ignore', 'src/backend/lib/a.ts', SAMPLES.tsIgnore],
    ['ts-ignore', 'src/backend/lib/b.ts', SAMPLES.tsNocheck],
    ['unjustified-lint-suppression', 'src/backend/shared/a.ts', SAMPLES.unjustifiedDisable],
    ['console-log', 'vitest.config.ts', SAMPLES.consoleLog],
  ])('fails with %s in %s and reports file:line', (rule, file, content) => {
    const result = check({ [file]: `const ok = 1;\n${content}` });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${file}:2: [${rule}]`);
  });

  it('passes on clean code, a justified suppression and the Spanish word «todo» in lowercase', () => {
    const result = check({
      'src/backend/domain/a.ts': `// revisa todo el lote\nexport const total = 1;\n${SAMPLES.justifiedDisable}`,
      'tests/unit/a.test.ts': "it('runs', () => {});\n",
    });

    expect(result.status).toBe(0);
  });

  it('ignores markdown, json and node_modules', () => {
    const result = check({
      'src/backend/domain/notes.md': SAMPLES.pendingUpper,
      'src/backend/shared/i18n/es-AR.json': '{ "engine": "PostgreSQL" }',
      'tests/node_modules/pkg/index.js': SAMPLES.consoleLog,
    });

    expect(result.status).toBe(0);
  });

  it('lists every violation sorted by file and line', () => {
    const result = check({
      'src/backend/b.ts': `${SAMPLES.consoleLog}${SAMPLES.fixme}`,
      'src/backend/a.ts': SAMPLES.consoleLog,
    });
    const lines = result.stderr.split('\n').filter((line) => line.startsWith('src/'));

    expect(lines.map((line) => line.split(' ')[0])).toEqual([
      'src/backend/a.ts:1:',
      'src/backend/b.ts:1:',
      'src/backend/b.ts:2:',
    ]);
  });
});

describe('check:forbidden engine names', () => {
  it.each(['src/backend/application/a.ts', 'src/backend/domain/a.ts', 'src/frontend/app/a.ts', 'src/backend/lib/a.ts'])(
    'fails when %s names an engine',
    (file) => {
      const result = check({ [file]: 'export const isPostgres = true;\n' });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${file}:1: [engine-name-outside-plugins]`);
    },
  );

  it('allows engine names in plugins, drivers and tests', () => {
    const result = check({
      'src/backend/plugins/postgres/index.ts': "export const id = 'postgres';\n",
      'src/backend/drivers/go/internal/x.go': '// mssql\n',
      'tests/contract/mysql.contract.test.ts': "it('mysql', () => {});\n",
    });

    expect(result.status).toBe(0);
  });

  it.each([
    ['isPostgres', 'Postgres'],
    ['POSTGRES_URL', 'POSTGRES'],
    ['MySQL', 'MySQL'],
    ['mssqlDriver', 'mssql'],
    ['mysql8', 'mysql'],
    ['SQL Server 2008', 'SQL Server'],
    ['use db2 here', 'db2'],
    ['better-sqlite3', 'sqlite'],
    ['PostgreSQL', 'PostgreSQL'],
  ])('detects the engine in %s', (text, expected) => {
    expect(findEngineName(text)).toBe(expected);
  });

  it.each(['Johana', 'oracles', 'mongoose', 'xdb2', 'excelente', 'accessToken', '', 'mysqlx'])(
    'does not flag %s',
    (text) => {
      expect(findEngineName(text)).toBeUndefined();
    },
  );
});

describe('check:forbidden driver ADRs', () => {
  const adr = 'documentation/adr/drivers/mssql.md';

  it('fails when a Go driver folder has no ADR', () => {
    const result = check({ 'src/backend/drivers/go/mssql/conn.go': 'package mssql\n' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/backend/drivers/go/mssql:1: [driver-without-adr]');
  });

  it('fails when a Java driver folder has no ADR', () => {
    const result = check({ 'src/backend/drivers/jvm/db2/Db2.java': 'class Db2 {}\n' });

    expect(result.stderr).toContain('src/backend/drivers/jvm/db2:1: [driver-without-adr]');
  });

  it('passes with the ADR and ignores support folders and proto', () => {
    const result = check({
      'src/backend/drivers/go/mssql/conn.go': 'package mssql\n',
      [adr]: '# ADR\n',
      'src/backend/drivers/go/cmd/driver/main.go': 'package main\n',
      'src/backend/drivers/go/internal/lib/frame/frame.go': 'package frame\n',
      'src/backend/drivers/jvm/lib/frame/Frame.java': 'class Frame {}\n',
      'src/backend/drivers/proto/driver.proto': 'syntax = "proto3";\n',
    });

    expect(result.status).toBe(0);
  });

  it('treats an unknown folder as an engine and an unknown language as a violation', () => {
    const result = check({
      'src/backend/drivers/go/newengine/a.go': 'package newengine\n',
      'src/backend/drivers/rust/x/lib.rs': 'fn main() {}\n',
    });

    expect(result.stderr).toContain('src/backend/drivers/go/newengine:1: [driver-without-adr]');
    expect(result.stderr).toContain('src/backend/drivers/rust:1: [driver-unknown-language]');
  });
});

describe('check:forbidden on its own sources', () => {
  // Las reglas, estas pruebas y las muestras contienen los patrones solo en forma escapada: copiadas a un árbol
  // temporal (sin excepción alguna para sus rutas) no tienen que dar ninguna violación. El repositorio entero lo
  // revisa `npm run check:forbidden` dentro de `verify`.
  it('does not flag its own rules, tests or samples', () => {
    const own = ['scripts/check-forbidden.ts', 'scripts/check-forbidden', 'tests/unit/tooling'];
    const files = Object.fromEntries(
      own
        .flatMap((path) =>
          path.endsWith('.ts') ? [path] : readdirSync(join(REPO_ROOT, path)).map((name) => `${path}/${name}`),
        )
        .map((path) => [path, readFileSync(join(REPO_ROOT, path), 'utf8')]),
    );

    const result = check(files);

    expect(Object.keys(files).length).toBeGreaterThan(5);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
