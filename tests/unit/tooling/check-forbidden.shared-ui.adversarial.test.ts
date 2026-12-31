// Pruebas adversariales del control de prueba aislada de shared-ui (015 T032 (c), FR-041, SC-011). Cada caso es un
// defecto encontrado por test-breaker: un falso verde (un componente o átomo sin prueba que pasa) o un falso rojo
// sobre código idiomático de Angular 22 (L-014). Cada prueba arma su árbol temporal y corre el control real.
import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const DIR = 'src/frontend/shared-ui/atoms/chip';
const RULE = 'shared-ui-component-without-test';

// Componente mínimo OnPush, como los reales de shared-ui.
const component = (name: string): string =>
  `import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({ selector: 'dbm-${name.toLowerCase()}', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
export class ${name} {}
`;

// Prueba que sí renderiza Chip con TestBed; solo cambia de dónde lo importa.
const renderingSpec = (imports: string): string => `${imports}
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

describe('Chip', () => {
  it('renders', () => {
    expect(TestBed.createComponent(Chip).nativeElement).toBeTruthy();
  });
});
`;

function check(files: Readonly<Record<string, string>>): { status: number | null; stderr: string } {
  const { status, stderr } = runNode('scripts/check-forbidden.ts', ['--root', makeTree(files)]);
  return { status, stderr };
}

afterEach(removeTrees);

describe('T032 (c) adversarial: false greens', () => {
  // FR-041 pide una prueba aislada con render, entradas y salidas. Un archivo que importa la clase y tiene un caso que
  // no la renderiza (ni TestBed.createComponent ni un anfitrión que la use) no prueba el componente.
  it.each([
    ['a case that only checks the class is defined', "it('exists', () => {\n  expect(Chip).toBeDefined();\n});"],
    ['an empty case next to a bare reference', "void Chip;\nit('passes', () => {\n  expect(1).toBe(1);\n});"],
  ])('rejects a spec with %s, which never renders the component', (_label, body) => {
    const spec = `import { expect, it } from 'vitest';\nimport { Chip } from './chip';\n\n${body}\n`;
    const result = check({ [`${DIR}/chip.ts`]: component('Chip'), [`${DIR}/chip.spec.ts`]: spec });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`[${RULE}]`);
  });

  // FR-041: «cada átomo, molécula, organismo y template tiene su prueba aislada». Una directiva o un pipe de
  // shared-ui/atoms es un átomo reutilizable y hoy pasa sin ninguna prueba.
  it.each([
    [
      'directive',
      "import { Directive } from '@angular/core';\n\n@Directive({ selector: '[dbmAutofocus]' })\nexport class Autofocus {}\n",
    ],
    [
      'pipe',
      "import { Pipe } from '@angular/core';\n\n@Pipe({ name: 'dbmUpper' })\nexport class Upper {\n  transform(v: string): string {\n    return v.toUpperCase();\n  }\n}\n",
    ],
  ])('rejects a shared-ui %s without any spec', (_label, code) => {
    const result = check({ [`${DIR}/piece.ts`]: code });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`[${RULE}]`);
  });
});

describe('T032 (c) adversarial: false reds on idiomatic Angular', () => {
  // El spec renderiza la clase real; solo la importa por un barrel de la misma carpeta o con su nombre exportado.
  it('accepts a spec that imports the component through the barrel of its folder', () => {
    const files = {
      [`${DIR}/chip.ts`]: component('Chip'),
      [`${DIR}/index.ts`]: "export { Chip } from './chip';\n",
      [`${DIR}/chip.spec.ts`]: renderingSpec("import { Chip } from './index';"),
    };
    const result = check(files);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('accepts a component exported under another name and imported by that name', () => {
    const renamed = `${component('Chip').replace('export class Chip', 'class Chip')}\nexport { Chip as DbmChip };\n`;
    const files = {
      [`${DIR}/chip.ts`]: renamed,
      [`${DIR}/chip.spec.ts`]: renderingSpec("import { DbmChip as Chip } from './chip';"),
    };
    const result = check(files);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});

describe('T032 (c) adversarial: a component outside a test file is a piece', () => {
  // FR-041 pide la prueba aislada de cada componente de shared-ui; un archivo que no es prueba (*.spec, *.test o
  // *.bench) no queda afuera por su nombre: un anfitrión escrito en un helper como chip.testing.ts también pide su spec.
  it('demands a spec for a host component kept in a helper file that is not a test', () => {
    const host = component('ChipHost').replace("template: ''", "imports: [Chip], template: '<dbm-chip />'");
    const files = {
      [`${DIR}/chip.ts`]: component('Chip'),
      [`${DIR}/chip.testing.ts`]: `import { Chip } from './chip';\n${host}`,
      [`${DIR}/chip.spec.ts`]: renderingSpec("import { Chip } from './chip';"),
    };
    const result = check(files);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${DIR}/chip.testing.ts:4: [${RULE}]`);
    expect(result.stderr).toContain('importe ChipHost');
    expect(result.stderr).not.toContain(`${DIR}/chip.ts:`);
  });
});
