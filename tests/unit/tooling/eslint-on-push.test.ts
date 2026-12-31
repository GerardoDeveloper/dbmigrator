// OnPush en todo componente con la configuración real de ESLint (015 T032 (b), FR-041, SC-011): el equivalente de
// prefer-on-push-component-change-detection. En Angular 22.3 OnPush es el valor por defecto y la alternativa es
// `Eager` (`Default` es su alias obsoleto); se exige escribir OnPush. Los casos permitidos imitan los componentes
// reales de shared-ui y de app (señales, ng-content, Material, CDK, anfitriones de prueba) para que la regla no marque
// el idioma normal de Angular (L-014).
import { join } from 'node:path';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from './fixture-tree.ts';

const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfig: [tseslint.configs.disableTypeChecked] });
const FILE = 'src/frontend/shared-ui/atoms/chip/chip.ts';
const ON_PUSH = /^\[prefer-on-push-component-change-detection\]/u;
const CORE = "import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';\n";

async function onPushMessages(code: string, file = FILE): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(REPO_ROOT, file) });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages
    .filter((message) => message.ruleId === 'no-restricted-syntax' && ON_PUSH.test(message.message))
    .map((message) => message.message);
}

// Componente con las opciones que se le pasen dentro del objeto del decorador.
const component = (options: string, imports = CORE): string =>
  `${imports}\n@Component({\n  selector: 'dbm-chip',\n${options}  template: '<ng-content />',\n})\nexport class Chip {}\n`;

describe('T032 (b): a component without OnPush fails lint', () => {
  it.each([
    ['no changeDetection at all', ''],
    ['the Eager strategy of Angular 22', '  changeDetection: ChangeDetectionStrategy.Eager,\n'],
    ['the deprecated Default strategy', '  changeDetection: ChangeDetectionStrategy.Default,\n'],
    ['the strategy taken from a variable', '  changeDetection: STRATEGY,\n'],
    ['the numeric value of OnPush', '  changeDetection: 0,\n'],
    ['a computed key', "  ['changeDetection']: ChangeDetectionStrategy.OnPush,\n"],
    ['OnPush only inside a spread object', '  ...{ changeDetection: ChangeDetectionStrategy.OnPush },\n'],
  ])('rejects %s', async (_case, options) => {
    expect(await onPushMessages(component(options))).toHaveLength(1);
  });

  it.each([
    [
      'options in a variable',
      `${CORE}const OPTIONS = { selector: 'x', template: '' };\n@Component(OPTIONS)\nexport class X {}\n`,
    ],
    ['no options', `${CORE}@Component()\nexport class X {}\n`],
  ])('rejects a decorator with %s', async (_case, code) => {
    expect(await onPushMessages(code)).toHaveLength(1);
  });

  it.each([
    ['an aliased Component', "import { ChangeDetectionStrategy, Component as Cmp } from '@angular/core';\n"],
    [
      'an aliased ChangeDetectionStrategy',
      "import { ChangeDetectionStrategy as CD, Component } from '@angular/core';\n",
    ],
    ['a namespace import of @angular/core', "import * as core from '@angular/core';\n"],
  ])('rejects %s, which would hide a component from the rule', async (_case, imports) => {
    expect(await onPushMessages(`${imports}export const x = 1;\n`)).toHaveLength(1);
  });

  it('applies to features, app and test hosts as well as shared-ui', async () => {
    const files = [
      'src/frontend/features/runs/pages/runs-page.ts',
      'src/frontend/app/app.ts',
      'src/frontend/app/app.spec.ts',
    ];
    for (const file of files) {
      expect(await onPushMessages(component(''), file)).toHaveLength(1);
    }
  });
});

describe('T032 (b): the usual Angular code passes', () => {
  it('passes an atom with signals, ng-content and Angular Material', async () => {
    const code = `${CORE}import { MatButton } from '@angular/material/button';

@Component({
  selector: 'dbm-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton],
  host: { class: 'dbm-button' },
  template: '<button mat-flat-button [disabled]="disabled()" (click)="pressed.emit()"><ng-content /></button>',
})
export class Button {
  readonly disabled = input(false);
  readonly pressed = output();
}
`;
    expect(await onPushMessages(code)).toEqual([]);
  });

  it('passes a molecule that composes an atom and uses the CDK', async () => {
    const code = `${CORE}import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Button } from '../../atoms/button/button';

@Component({
  selector: 'dbm-dialog-actions',
  imports: [Button, CdkTrapFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div cdkTrapFocus><ng-content select="[actions]" /></div>',
})
export class DialogActions {
  readonly label = input.required<string>();
}
`;
    expect(await onPushMessages(code, 'src/frontend/shared-ui/molecules/dialog-actions/dialog-actions.ts')).toEqual([]);
  });

  it('passes a test host and leaves directives, pipes and services alone', async () => {
    const code = `import { ChangeDetectionStrategy, Component, Directive, Injectable, Pipe, signal } from '@angular/core';

@Component({ selector: 'dbm-host', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
class Host { readonly n = signal(0); }

@Directive({ selector: '[dbmFocus]' })
export class Focus {}

@Pipe({ name: 'dbmUpper' })
export class Upper { transform(v: string): string { return v.toUpperCase(); } }

@Injectable({ providedIn: 'root' })
export class Clock {}

export const used = Host;
`;
    expect(await onPushMessages(code, 'src/frontend/shared-ui/atoms/chip/chip.spec.ts')).toEqual([]);
  });

  it('does not mistake a call named Component outside a decorator for a component', async () => {
    expect(await onPushMessages('const Component = (o: object) => o;\nexport const c = Component({});\n')).toEqual([]);
  });
});
