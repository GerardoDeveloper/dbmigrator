// Configuración del proyecto (001 T001 a T003, T006 y T008): versiones exactas, Node fijado, estructura, scripts
// de §5.1 traducidos con supersede.md y umbrales de §16.8 cableados.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import * as prettier from 'prettier';
import { describe, expect, it } from 'vitest';

import { LAYER_THRESHOLDS } from '../../../scripts/quality-thresholds.ts';
import { VITEST_PROJECTS } from '../../../scripts/vitest-projects.ts';
import config from '../../../vitest.config.ts';
import { REPO_ROOT } from './fixture-tree.ts';

const read = (file: string): string => readFileSync(join(REPO_ROOT, file), 'utf8');
const json = (file: string): Record<string, unknown> => JSON.parse(read(file)) as Record<string, unknown>;
const pkg = json('package.json') as { engines: { node: string }; scripts: Record<string, string> } & Record<
  string,
  unknown
>;
const NODE_VERSION = '24.21.0';
// Lo que exige NC-001.5 dentro de `npm run verify`; check:docs va aparte (015 T008). test:coverage corre unit y native.
const VERIFY_STEPS = [
  'lint',
  'typecheck',
  'depcruise',
  'knip',
  'check:forbidden',
  'test:coverage',
  'test:components',
  'test:inventory',
];

describe('versions', () => {
  it('pins Node 24.21.0 in engines, .nvmrc and .node-version', () => {
    expect(pkg.engines.node).toBe(NODE_VERSION);
    expect(read('.nvmrc').trim()).toBe(NODE_VERSION);
    expect(read('.node-version').trim()).toBe(NODE_VERSION);
  });

  it('pins every dependency to an exact version (FR-004)', () => {
    const deps = { ...(pkg['dependencies'] as object), ...(pkg['devDependencies'] as object) } as Record<
      string,
      string
    >;

    expect(Object.entries(deps).filter(([, version]) => !/^\d+\.\d+\.\d+$/.test(version))).toEqual([]);
  });

  it('uses TypeScript 6.0.x and Angular 22.x (NC-001.4)', () => {
    const dev = pkg['devDependencies'] as Record<string, string>;

    expect(dev['typescript']).toMatch(/^6\.0\.\d+$/);
    expect(dev['@angular/build']).toMatch(/^22\./);
  });

  it('keeps package-lock.json versioned and saves exact versions', () => {
    expect(existsSync(join(REPO_ROOT, 'package-lock.json'))).toBe(true);
    expect(read('.npmrc')).toContain('save-exact=true');
  });

  it('declares lf line endings for every text file', () => {
    expect(read('.gitattributes')).toMatch(/^\* text=auto eol=lf$/m);
  });
});

describe('structure (T001)', () => {
  it.each(['domain', 'application', 'infrastructure', 'plugins', 'engine-host', 'main', 'shared', 'lib'])(
    'has src/backend/%s',
    (layer) => {
      expect(existsSync(join(REPO_ROOT, 'src/backend', layer))).toBe(true);
    },
  );

  // T001 no crea el shell ni las carpetas de drivers: las crea su tarea, con su manifiesto. La prueba no se rompe cuando
  // esa tarea llega; sí falla si alguien crea la carpeta vacía o sin manifiesto (el esqueleto que T001 no tiene que dejar).
  it.each([
    ['src/backend/shell', ['Cargo.toml']],
    ['src/backend/drivers/go', ['go.mod']],
    ['src/backend/drivers/jvm', ['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts']],
  ])('creates %s only together with its manifest', (folder, manifests) => {
    const path = join(REPO_ROOT, folder);
    const hasManifest = manifests.some((manifest) => existsSync(join(path, manifest)));

    expect(!existsSync(path) || hasManifest).toBe(true);
  });
});

describe('package.json scripts (§5.1, NC-001.5)', () => {
  it('runs the full verification list in order', () => {
    expect(pkg.scripts['verify']).toBe(VERIFY_STEPS.map((step) => `npm run ${step}`).join(' && '));
  });

  // Sin native, el código que carga better-sqlite3 (infrastructure) quedaría en 0 % y el umbral de §16.8 fallaría.
  it('measures coverage over the unit and native projects together', () => {
    expect(pkg.scripts['test:coverage']).toBe('node scripts/vitest-project.ts unit --project native --coverage');
  });

  it.each(Object.entries(pkg.scripts))('does not use Electron or cross-env: %s', (_name, command) => {
    expect(command).not.toMatch(/electron|cross-env|docker compose/);
  });

  it.each(['dev', 'build', 'test:e2e', 'dist:win', 'dist:linux'])('%s fails with the pending-task message', (name) => {
    expect(pkg.scripts[name]).toMatch(/^bash scripts\/dev\/pending\.sh \S+ ".+"$/);
  });

  it('has a script for every Vitest project', () => {
    const scripts = Object.values(pkg.scripts).join('\n');

    for (const project of VITEST_PROJECTS) {
      expect(scripts).toContain(`node scripts/vitest-project.ts ${project.name}`);
    }
  });

  it('runs the pending-task script, which fails naming the enabling task', () => {
    const run = spawnSync('/bin/bash', ['-c', pkg.scripts['dev'] ?? ''], { cwd: REPO_ROOT, encoding: 'utf8' });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('lo habilita 012 T001');
  });
});

// 015 T022: el servidor de Angular escucha en todas las interfaces solo dentro del contenedor, que publica el puerto en el
// 127.0.0.1 del anfitrión; `npm run dev:web` a secas queda en localhost.
describe('make dev-web (015 T022)', () => {
  // make por ruta absoluta, como bash en las demás pruebas: la imagen dev lo trae en /usr/bin (no depende del PATH).
  const MAKE = '/usr/bin/make';

  it('listens on 0.0.0.0 inside the container', () => {
    // Sin las variables de un make que la llame (make verify): así imprime solo la receta, sin «Entering directory».
    const env = { ...process.env, MAKEFLAGS: '', MAKELEVEL: '' };
    const args = ['-n', '--no-print-directory', 'dev-web', 'DBM_IN_CONTAINER=1'];
    const run = spawnSync(MAKE, args, { cwd: REPO_ROOT, encoding: 'utf8', env });

    expect(run.status).toBe(0);
    expect(run.stdout.trim()).toBe('bash scripts/dev/npm-run.sh dev:web -- --host 0.0.0.0');
  });

  it('keeps npm run dev:web on the default host, localhost', () => {
    const serve = json('angular.json') as { projects: { dbmigrator: { architect: { serve: { options: object } } } } };

    expect(pkg.scripts['dev:web']).toBe('ng serve');
    expect(serve.projects.dbmigrator.architect.serve.options).not.toHaveProperty('host');
  });
});

describe('vitest.config.ts (T006, §16.8)', () => {
  it('defines one project per test type and forbids .only', () => {
    expect(VITEST_PROJECTS.map((project) => project.name)).toEqual([
      'unit',
      'native',
      'contract',
      'integration',
      'chaos',
      'bench',
    ]);
    expect(config.test?.allowOnly).toBe(false);
  });

  it('wires the coverage thresholds of every layer', () => {
    const coverage = config.test?.coverage;
    const thresholds = coverage !== undefined && 'thresholds' in coverage ? coverage.thresholds : undefined;

    for (const layer of LAYER_THRESHOLDS) {
      expect(thresholds).toHaveProperty([layer.glob], { lines: layer.lines, branches: layer.branches });
    }
  });

  // La cobertura de Vitest excluye el frontend: su única guarda son los umbrales de `ng test`, atados acá a §16.8.
  it('applies the renderer thresholds to the Angular component tests', () => {
    const renderer = LAYER_THRESHOLDS.find((threshold) => threshold.layer === 'renderer');

    expect(json('angular.json')).toHaveProperty('projects.dbmigrator.architect.test.options.coverageThresholds', {
      lines: renderer?.lines,
      branches: renderer?.branches,
    });
  });

  // 015 T034: la exclusión vale solo para la carpeta de modelos, no para el resto del backend.
  it('keeps the tla-ts models, and only them in the backend, out of coverage and mutation', async () => {
    const stryker = (await import(join(REPO_ROOT, 'stryker.config.mjs'))) as { default: { mutate: string[] } };
    const coverage = config.test?.coverage;
    const excluded = coverage !== undefined && 'exclude' in coverage ? (coverage.exclude ?? []) : [];

    expect(excluded.filter((glob) => glob.includes('backend'))).toEqual(['src/backend/tla-tsTest/**']);
    expect(stryker.default.mutate.filter((glob) => glob.startsWith('!src/backend'))).toEqual([
      '!src/backend/tla-tsTest/**',
    ]);
  });

  it('matches the §16.8 table and the minimums of NC-001.16 for the layers it does not name', () => {
    expect(LAYER_THRESHOLDS.map((t) => [t.layer, t.lines, t.branches, t.mutation])).toEqual([
      ['domain', 98, 95, 85],
      ['application', 95, 90, 80],
      ['infrastructure', 85, 80, 70],
      ['plugins', 85, 80, 70],
      ['lib', 95, 90, 80],
      ['shared', 95, 90, 80],
      ['main', 85, 80, 70],
      ['engine-host', 85, 80, 70],
      ['renderer', 80, 75, undefined],
    ]);
  });
});

describe('hooks and formatting (T004, §28.5)', () => {
  it('runs lint-staged before each commit and the full verification before each push', () => {
    expect(read('.husky/pre-commit')).toMatch(/^npx --no-install lint-staged$/m);
    expect(read('.husky/pre-push')).toMatch(/^npm run verify$/m);
  });

  it.each([
    'documentation/specs/001-fundacion-plataforma/spec.md',
    '.specify/memory/constitution.md',
    '.claude/agents/x.json',
    'spikes/011-go/x.ts',
    'infra/aws/x.json',
    '.github/workflows/ci.yml',
    'README.md',
    '.angular/cache/22.3.2/dbmigrator/dev-server/vite/deps/core.js',
  ])('keeps Prettier away from %s', async (file) => {
    const info = await prettier.getFileInfo(join(REPO_ROOT, file), { ignorePath: join(REPO_ROOT, '.prettierignore') });

    expect(info.ignored).toBe(true);
  });

  it('formats the TypeScript tooling', async () => {
    const info = await prettier.getFileInfo(join(REPO_ROOT, 'scripts/check-forbidden.ts'), {
      ignorePath: join(REPO_ROOT, '.prettierignore'),
    });

    expect(info.ignored).toBe(false);
  });
});
