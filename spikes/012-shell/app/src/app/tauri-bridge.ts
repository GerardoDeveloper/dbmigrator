import { Channel, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** Mensaje que el sidecar `core` envía por el shell (latido o saludo). */
export interface CoreMessage {
  readonly type: 'hello' | 'heartbeat';
  readonly [key: string]: unknown;
}

/**
 * Suscribe a los mensajes del sidecar por un `Channel` (no necesita permisos de `core:event`).
 *
 * @param onMessage Callback que recibe cada mensaje, incluido el historial corto del shell.
 * @returns Promesa que se resuelve cuando el shell aceptó la suscripción.
 * @throws Error si el comando `subscribe_heartbeat` no está permitido por las capacidades.
 * @remarks Este módulo es la única entrada a `@tauri-apps/api` (FR-009).
 */
export function subscribeCore(onMessage: (message: CoreMessage) => void): Promise<void> {
  const channel = new Channel<CoreMessage>();
  channel.onmessage = onMessage;
  return invoke<void>('subscribe_heartbeat', { channel });
}

/**
 * Avisa al shell que la UI ya mostró el primer latido (fin de la medición de arranque).
 *
 * @param seq Número del latido mostrado.
 * @returns Promesa que se resuelve cuando el shell lo registró.
 */
export function reportReady(seq: number): Promise<void> {
  return invoke<void>('report_ready', { seq, uiMs: performance.now() });
}

/**
 * Invoca un comando cualquiera por nombre. Solo lo usan las sondas de seguridad del spike (S4).
 *
 * @param command Nombre del comando, registrado o no.
 * @param args Argumentos del comando.
 * @returns El resultado del comando.
 * @throws El rechazo del shell cuando el comando no existe o no tiene permiso.
 */
export function rawInvoke(command: string, args?: Record<string, unknown>): Promise<unknown> {
  return invoke(command, args);
}

/**
 * Intenta escuchar un evento global de Tauri (necesita el permiso `core:event:allow-listen`).
 *
 * @param event Nombre del evento.
 * @returns Promesa que se rechaza si la capacidad no lo permite.
 */
export async function tryListen(event: string): Promise<void> {
  const unlisten = await listen(event, () => undefined);
  unlisten();
}
