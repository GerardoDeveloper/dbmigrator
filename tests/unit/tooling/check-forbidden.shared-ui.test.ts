// check:forbidden y la prueba aislada de cada componente de shared-ui (015 T032 (c), FR-041, SC-011): toda clase con
// @Component de src/frontend/shared-ui/ tiene en su carpeta un *.spec.ts que corre `ng test`, importa esa clase de su
// archivo con un import de valor y tiene al menos un caso. Los componentes y las pruebas imitan los reales de
// shared-ui (señales, ng-content, Angular Material, un anfitrión de prueba OnPush). Cada prueba arma su árbol temporal.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { COMPONENT_SPECS } from '../../../scripts/check-forbidden/shared-ui-components.ts';
import { makeTree, removeTrees, REPO_ROOT, runNode } from './fixture-tree.ts';

const ATOM = 'src/frontend/shared-ui/atoms/chip/chip.ts';
const ATOM_SPEC = 'src/frontend/shared-ui/atoms/chip/chip.spec.ts';
const RULE = 'shared-ui-component-without-test';

// Un átomo como los reales: señales de entrada y salida, contenido por ng-content y un componente de Angular Material.
const CHIP = `import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatChip } from '@angular/material/chips';

export type ChipTone = 'neutral' | 'danger';

@Component({
  selector: 'dbm-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatChip],
  template: '<mat-chip [class]="tone()" (removed)="removed.emit()"><ng-content /></mat-chip>',
})
export class Chip {
  readonly tone = input<ChipTone>('neutral');
  readonly removed = output();
}
`;

// La prueba con su anfitrión, como button.spec.ts: el átomo se usa como lo usaría una página, y el caso renderiza el
// anfitrión con TestBed.createComponent.
const RENDER_HOST =
  "it('renders', () => {\n  expect(TestBed.createComponent(ChipHost).nativeElement).toBeTruthy();\n});";
const specOf = (imports: string, body = RENDER_HOST, hosted = 'Chip'): string =>
  `import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

${imports}

@Component({
  selector: 'dbm-chip-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [${hosted}],
  template: '<dbm-chip tone="danger">Quitar</dbm-chip>',
})
class ChipHost {}

describe('Chip', () => {
  ${body}
});
`;

const GOOD_SPEC = specOf("import { Chip } from './chip';");

function check(files: Readonly<Record<string, string>>): { status: number | null; stderr: string } {
  const { status, stderr } = runNode('scripts/check-forbidden.ts', ['--root', makeTree(files)]);
  return { status, stderr };
}

afterEach(removeTrees);

describe('check:forbidden accepts a shared-ui component with its isolated test', () => {
  it('passes with the atom and its spec next to it', () => {
    const result = check({ [ATOM]: CHIP, [ATOM_SPEC]: GOOD_SPEC });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.each([
    ['an explicit .ts extension', "import { Chip } from './chip.ts';"],
    ['the @renderer alias', "import { Chip } from '@renderer/shared-ui/atoms/chip/chip';"],
    [
      'an import with a type next to the class',
      "import { Chip, type ChipTone } from './chip';\nvoid (0 as unknown as ChipTone);",
    ],
  ])('counts a spec that imports the class with %s', (_label, imports) => {
    const result = check({ [ATOM]: CHIP, [ATOM_SPEC]: specOf(imports) });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it.each([
    [
      'TestBed.createComponent on the class itself',
      specOf(
        "import { Chip } from './chip';",
        "it('renders', () => {\n  expect(TestBed.createComponent(Chip)).toBeTruthy();\n});",
      ),
    ],
    ['a host that imports a namespace member', specOf("import * as chip from './chip';", RENDER_HOST, 'chip.Chip')],
    ['a host that imports it through an export * barrel', specOf("import { Chip } from './index';")],
  ])('counts a spec that renders the class with %s', (_label, spec) => {
    const barrel = { 'src/frontend/shared-ui/atoms/chip/index.ts': "export * from './chip';\n" };
    const result = check({ [ATOM]: CHIP, [ATOM_SPEC]: spec, ...barrel });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('counts an adversarial spec as well as the main one', () => {
    const spec = 'src/frontend/shared-ui/atoms/chip/chip.adversarial.spec.ts';

    expect(check({ [ATOM]: CHIP, [spec]: GOOD_SPEC }).status).toBe(0);
  });

  it('asks nothing of helpers without @Component, of empty levels or of a missing shared-ui', () => {
    const helper = 'src/frontend/shared-ui/atoms/chip/chip-tone.ts';

    expect(check({ [ATOM]: CHIP, [ATOM_SPEC]: GOOD_SPEC, [helper]: 'export const TONES = 2;\n' }).status).toBe(0);
    expect(check({ 'src/frontend/shared-ui/organisms/.gitkeep': '' }).status).toBe(0);
    expect(check({ 'src/frontend/app/app.ts': 'export const app = 1;\n' }).status).toBe(0);
  });

  it('accepts a molecule that composes an atom, each with its own spec', () => {
    const molecule =
      "import { Component } from '@angular/core';\nimport { Chip } from '../../atoms/chip/chip';\n" +
      "@Component({ selector: 'dbm-tag-list', imports: [Chip], template: '<ng-content />' })\nexport class TagList {}\n";
    const moleculeSpec = specOf(
      "import { TagList } from './tag-list';\nimport { Chip } from '../../atoms/chip/chip';",
      RENDER_HOST,
      'TagList, Chip',
    );
    const files = {
      [ATOM]: CHIP,
      [ATOM_SPEC]: GOOD_SPEC,
      'src/frontend/shared-ui/molecules/tag-list/tag-list.ts': molecule,
      'src/frontend/shared-ui/molecules/tag-list/tag-list.spec.ts': moleculeSpec,
    };

    expect(check(files).status).toBe(0);
  });

  // El patrón del control tiene que ser el mismo que corre ng test: si angular.json cambia, el control también.
  it('uses the include pattern of the test target in angular.json', () => {
    const angular = JSON.parse(readFileSync(join(REPO_ROOT, 'angular.json'), 'utf8')) as {
      projects: Record<string, { architect: { test: { options: { include: string[] } } } }>;
    };
    const includes = Object.values(angular.projects).map((project) => project.architect.test.options.include);

    expect(includes).toEqual([[COMPONENT_SPECS]]);
  });
});

describe('check:forbidden rejects a shared-ui component without its isolated test', () => {
  it.each([
    ['no spec at all', {}],
    ['a spec that does not import the component', { [ATOM_SPEC]: specOf('const Chip = class {};') }],
    ['a spec that imports only its types', { [ATOM_SPEC]: specOf("import type { Chip } from './chip';") }],
    ['a spec with a type-only specifier', { [ATOM_SPEC]: specOf("import { type Chip } from './chip';") }],
    ['a spec that only loads the file', { [ATOM_SPEC]: specOf("import './chip';\nconst Chip = class {};") }],
    [
      'a spec that only re-exports it',
      { [ATOM_SPEC]: specOf("export { Chip } from './chip';\nconst Chip = class {};") },
    ],
    [
      'a host that is never created',
      {
        [ATOM_SPEC]: specOf(
          "import { Chip } from './chip';",
          "it('has a host', () => {\n  expect(ChipHost).toBeDefined();\n});",
        ),
      },
    ],
    [
      'a component built with new next to an empty host',
      {
        [ATOM_SPEC]: specOf(
          "import { Chip } from './chip';",
          "it('builds', () => {\n  expect(TestBed.createComponent(ChipHost)).toBeTruthy();\n  expect(new Chip()).toBeTruthy();\n});",
          '',
        ),
      },
    ],
    [
      'a barrel of another folder',
      {
        'src/frontend/shared-ui/atoms/other/index.ts': "export { Chip } from '../chip/chip';\n",
        [ATOM_SPEC]: specOf("import { Chip } from '../other/index';"),
      },
    ],
    ['a spec without cases', { [ATOM_SPEC]: specOf("import { Chip } from './chip';", 'void Chip;') }],
    ['a .test.ts that ng test does not run', { 'src/frontend/shared-ui/atoms/chip/chip.test.ts': GOOD_SPEC }],
    [
      'a spec in another folder',
      {
        'src/frontend/features/tags/pages/tags.spec.ts': specOf(
          "import { Chip } from '../../../shared-ui/atoms/chip/chip';",
        ),
      },
    ],
    ['a spec of a sibling file', { [ATOM_SPEC]: specOf("import { Chip } from './chip-old';") }],
  ])('fails with %s', (_label, extra: Record<string, string>) => {
    const result = check({ [ATOM]: CHIP, ...extra });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${ATOM}:6: [${RULE}]`);
  });

  it('fails for the component a spec does not import when one file declares two', () => {
    const two = `${CHIP}\n@Component({ selector: 'dbm-badge', template: '' })\nexport class Badge {}\n`;
    const result = check({ [ATOM]: two, [ATOM_SPEC]: GOOD_SPEC });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Badge');
    expect(result.stderr).not.toContain('importe Chip');
  });

  // KISS: el control sigue nombres importados; una forma que no sigue tiene que fallar cerrada, no pasar.
  it.each([
    [
      'is only default-exported',
      CHIP.replace('export class Chip', 'export default class Chip'),
      "import Chip from './chip';",
    ],
    ['is destructured from a namespace import', CHIP, "import * as chip from './chip';\nconst { Chip } = chip;"],
  ])('fails, even when the spec renders it, for a component that %s', (_label, component, imports) => {
    const result = check({ [ATOM]: component, [ATOM_SPEC]: specOf(imports) });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${ATOM}:6: [${RULE}]`);
  });

  it('fails when shared-ui exists but is not a directory', () => {
    const result = check({ 'src/frontend/shared-ui': 'not a folder\n' });

    expect(result.stderr).toContain('ENOTDIR');
    expect(result.status).not.toBe(0);
  });
});

describe('check:forbidden asks the same of shared-ui directives and pipes', () => {
  const DIRECTIVE =
    "import { Directive } from '@angular/core';\n\n@Directive({ selector: '[dbmAutofocus]' })\nexport class Autofocus {}\n";
  const PIPE =
    "import { Pipe } from '@angular/core';\n\n@Pipe({ name: 'dbmUpper' })\nexport class Upper {\n" +
    '  transform(value: string): string {\n    return value.toUpperCase();\n  }\n}\n';
  const directiveFile = 'src/frontend/shared-ui/atoms/autofocus/autofocus.ts';
  const pipeFile = 'src/frontend/shared-ui/atoms/upper/upper.ts';
  const directiveSpec = 'src/frontend/shared-ui/atoms/autofocus/autofocus.spec.ts';
  const pipeSpec = 'src/frontend/shared-ui/atoms/upper/upper.spec.ts';
  const builds = (name: string): string =>
    `it('builds', () => {\n  expect(new ${name}().transform('a')).toBe('A');\n});`;

  it.each([
    [
      'a directive in the imports of a created host',
      {
        [directiveFile]: DIRECTIVE,
        [directiveSpec]: specOf("import { Autofocus } from './autofocus';", RENDER_HOST, 'Autofocus'),
      },
    ],
    [
      'a pipe in the imports of a created host',
      { [pipeFile]: PIPE, [pipeSpec]: specOf("import { Upper } from './upper';", RENDER_HOST, 'Upper') },
    ],
    [
      'a pipe that the spec instantiates and calls',
      { [pipeFile]: PIPE, [pipeSpec]: specOf("import { Upper } from './upper';", builds('Upper'), '') },
    ],
  ])('passes with %s', (_label, files: Record<string, string>) => {
    const result = check(files);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('fails for a directive that its spec only instantiates', () => {
    const spec = specOf(
      "import { Autofocus } from './autofocus';",
      "it('builds', () => {\n  expect(new Autofocus()).toBeTruthy();\n});",
      '',
    );
    const result = check({ [directiveFile]: DIRECTIVE, [directiveSpec]: spec });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${directiveFile}:3: [${RULE}] directiva de shared-ui`);
  });
});

describe('check:forbidden checks shared-ui components in linear time', () => {
  // Escala sin reloj (015 FR-045): con N y 10·N carpetas, cada una con un componente con su prueba y otro sin ella,
  // el total informado es exactamente N y 10·N. Una prueba que se cruzara de carpeta o un componente perdido lo cambian.
  it.each([1000, 10_000])('reports exactly one violation for each of %i folders', (count) => {
    const root = makeTree({});
    for (let index = 0; index < count; index += 1) {
      const dir = join(root, 'src/frontend/shared-ui/atoms', `c${String(index)}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'chip.ts'),
        `${CHIP}\n@Component({ selector: 'dbm-badge', template: '' })\nexport class Badge {}\n`,
      );
      writeFileSync(join(dir, 'chip.spec.ts'), GOOD_SPEC);
    }

    const result = runNode('scripts/check-forbidden.ts', ['--root', root]);

    expect(result.stderr).toContain(`check:forbidden: ${String(count)} violación(es)\n`);
  });
});
