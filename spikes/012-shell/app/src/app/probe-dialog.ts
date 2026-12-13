import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';

/** Diálogo de Material mínimo para comprobar que su overlay respeta la CSP. */
@Component({
  selector: 'app-probe-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Diálogo de prueba</h2>
    <mat-dialog-content>Material/CDK bajo CSP sin unsafe-inline.</mat-dialog-content>
    <mat-dialog-actions><button mat-button mat-dialog-close>Cerrar</button></mat-dialog-actions>
  `,
})
export class ProbeDialog {}
