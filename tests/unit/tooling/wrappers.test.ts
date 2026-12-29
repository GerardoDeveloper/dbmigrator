// Envoltorios de typecheck y de los proyectos de Vitest: avisan en una línea cuando todavía no hay entradas y se
// activan solos con el primer archivo (decisión 2 del encargo: nunca un salto silencioso).
import { copyFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const TYPECHECK = 'scripts/typecheck.ts';
const VITEST_PROJECT = 'scripts/vitest-project.ts';
const COMPONENT_TESTS = 'scripts/component-tests.ts';
const TSCONFIG = JSON.stringify({
  compilerOptions: { strict: true, noEmit: true, types: [] },
  include: ['src/**/*.ts'],
});

afterEach(removeTrees);

describe('typecheck wrapper', () => {
  it('warns and passes while the config has no input files', () => {
    const root = makeTree({ 'tsconfig.json': TSCONFIG, 'src/.gitkeep': '' });

    const run = runNode(TYPECHECK, ['tsconfig.json'], root);

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('AVISO: typecheck sin archivos todavía en tsconfig.json');
  });

  it('activates with the first file and fails on a type error', () => {
    const root = makeTree({ 'tsconfig.json': TSCONFIG, 'src/a.ts': 'export const n: number = "texto";\n' });

    const run = runNode(TYPECHECK, ['tsconfig.json'], root);

    expect(run.status).toBe(1);
    expect(run.stdout).toContain('TS2322');
    expect(run.stdout).not.toContain('AVISO');
  });

  // Las configuraciones del repositorio incluyen .mts y .cts: el error de tipos de un .cts (CommonJS) sale con su
  // archivo y su código, no como «sin archivos». El árbol temporal enlaza node_modules del repositorio por @types/node.
  it('type-checks a .cts file of src/backend with the repository configuration', () => {
    const root = makeTree({ 'src/backend/domain/clock.cts': "const now: number = 'ayer';\nmodule.exports = now;\n" });
    copyFileSync(join(REPO_ROOT, 'tsconfig.base.json'), join(root, 'tsconfig.base.json'));
    copyFileSync(join(REPO_ROOT, 'tsconfig.node.json'), join(root, 'tsconfig.node.json'));
    symlinkSync(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'));

    const run = runNode(TYPECHECK, ['tsconfig.node.json'], root);

    expect(run.stdout).not.toContain('AVISO');
    expect(run.stdout).toContain('src/backend/domain/clock.cts(1,7): error TS2322');
    expect(run.status).toBe(1);
  });

  it('passes on a correct file', () => {
    const root = makeTree({ 'tsconfig.json': TSCONFIG, 'src/a.ts': 'export const n: number = 1;\n' });

    expect(runNode(TYPECHECK, ['tsconfig.json'], root).status).toBe(0);
  });

  it('fails on an invalid config even without files', () => {
    const root = makeTree({
      'tsconfig.json': JSON.stringify({ compilerOptions: { notAnOption: true }, include: ['src'] }),
    });

    expect(runNode(TYPECHECK, ['tsconfig.json'], root).status).toBe(1);
  });

  it('fails without arguments', () => {
    expect(runNode(TYPECHECK, []).status).toBe(1);
  });
});

describe('vitest project wrapper', () => {
  it('rejects an unknown project', () => {
    const run = runNode(VITEST_PROJECT, ['nope']);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Proyecto de Vitest desconocido: nope');
  });

  it('warns and passes while the project has no test files, naming the task that brings them', () => {
    const run = runNode(VITEST_PROJECT, ['chaos'], makeTree({ 'tests/unit/a.test.ts': '' }));

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('AVISO: el proyecto chaos no tiene pruebas todavía (las trae 007');
  });

  it('runs Vitest as soon as the first test file exists', () => {
    const run = runNode(VITEST_PROJECT, ['chaos'], makeTree({ 'tests/chaos/a.test.ts': '' }));

    // Sin vitest.config.ts en el árbol temporal, Vitest no encuentra el proyecto y falla: prueba que corrió.
    expect(run.status).not.toBe(0);
    expect(run.stdout).not.toContain('AVISO');
  });

  it('keeps native tests out of unit and inside native', () => {
    const root = makeTree({ 'tests/unit/db.native.test.ts': '' });

    expect(runNode(VITEST_PROJECT, ['unit'], root).stdout).toContain('AVISO: el proyecto unit');
    expect(runNode(VITEST_PROJECT, ['native'], root).stdout).not.toContain('AVISO');
  });
});

describe('Angular component tests wrapper', () => {
  it('warns and passes while src/frontend has no spec files, naming the task that brings them', () => {
    const run = runNode(COMPONENT_TESTS, [], makeTree({ 'tests/unit/a.spec.ts': '' }));

    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      'AVISO: src/frontend no tiene pruebas de componentes (ningún src/frontend/**/*.spec.ts)',
    );
  });

  it('runs ng test as soon as the first spec file exists', () => {
    // --help: la ayuda la escribe ng, así que prueba que se lo llamó sin depender de un proyecto Angular armado.
    const run = runNode(COMPONENT_TESTS, ['--help'], makeTree({ 'src/frontend/app/app.spec.ts': '' }));

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('--coverage-include');
    expect(run.stdout).not.toContain('AVISO');
  });
});
