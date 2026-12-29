import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'dbm-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // El nombre del producto es el único texto visible hasta que llegue i18n (010 T002).
  template: `
    <main>
      <h1>DBMigrator</h1>
    </main>
  `,
})
export class App {}
