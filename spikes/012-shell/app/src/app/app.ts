import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ProbeDialog } from './probe-dialog';
import { installHooks } from './spike-probes';
import { CoreMessage, reportReady, subscribeCore } from './tauri-bridge';
import { viewChild } from '@angular/core';

/** Cuántos milisegundos espera el recorrido de overlays entre apertura y cierre. */
const OVERLAY_SETTLE_MS = 150;

/** Pantalla única del spike: muestra el latido del sidecar y componentes de Material para probar la CSP. */
@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatMenuModule,
    MatProgressBarModule, MatSelectModule, MatSnackBarModule, MatTableModule, MatTooltipModule],
  templateUrl: './app.html',
})
export class App {
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly menuTrigger = viewChild(MatMenuTrigger);
  private readonly select = viewChild(MatSelect);
  private reported = false;

  protected readonly engines = ['PostgreSQL', 'MySQL', 'SQLite'];
  protected readonly columns = ['name'];
  protected readonly heartbeatSeq = signal(0);
  protected readonly nodeVersion = signal('-');
  protected readonly sqliteVersion = signal('-');

  /** Se suscribe al sidecar y publica las sondas del spike en `window`. */
  constructor() {
    installHooks(() => this.openOverlays());
    void subscribeCore((message) => this.onCoreMessage(message));
  }

  /**
   * Procesa un mensaje del sidecar y avisa al shell la primera vez que se pinta un latido.
   *
   * @param message Saludo o latido.
   * @returns void
   */
  private onCoreMessage(message: CoreMessage): void {
    if (message.type === 'hello') {
      this.nodeVersion.set(String(message['node']));
      const sqlite = message['sqlite'] as { ok: boolean; version?: string };
      this.sqliteVersion.set(sqlite.ok ? String(sqlite.version) : 'ERROR');
      return;
    }
    const seq = Number(message['seq']);
    this.heartbeatSeq.set(seq);
    if (!this.reported) {
      this.reported = true;
      requestAnimationFrame(() => void reportReady(seq));
    }
  }

  /** Abre el diálogo de prueba. */
  protected openDialog(): void {
    this.dialog.open(ProbeDialog);
  }

  /**
   * Abre diálogo, menú, select y snackbar para que la CSP los evalúe, y los cierra.
   *
   * @returns Promesa que se resuelve cuando terminó el recorrido.
   */
  async openOverlays(): Promise<void> {
    const wait = () => new Promise<void>((resolve) => setTimeout(resolve, OVERLAY_SETTLE_MS));
    this.dialog.open(ProbeDialog);
    await wait();
    this.dialog.closeAll();
    this.menuTrigger()?.openMenu();
    await wait();
    this.menuTrigger()?.closeMenu();
    this.select()?.open();
    await wait();
    this.select()?.close();
    this.snackBar.open('Aviso de prueba', 'OK', { duration: 300 });
    await wait();
  }
}
