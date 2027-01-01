// Vault siempre bloqueado (001 T043): el doble que usa `core` hasta 003 T012. Todavía no hay entrega de la clave
// maestra desde el shell (012 T019), así que no hay nada que descifrar y ningún perfil puede usar sus credenciales.
// Patrón: ninguno; es la implementación mínima del puerto.
import type { SecretVault } from '@application/ports/SecretVault';

/** Vault sin clave maestra: nunca se desbloquea y no guarda nada. */
export class LockedSecretVault implements SecretVault {
  /**
   * Siempre `false`: este vault no recibe la clave maestra.
   *
   * @returns `false`.
   */
  isUnlocked(): boolean {
    return false;
  }

  /**
   * No hace nada: no hay nada en memoria que borrar. `core` lo llama al cerrar, antes de cerrar la App DB (§26.6, pila
   * de deshacer en orden inverso).
   *
   * Errores: ninguno; nunca lanza.
   *
   * @returns `undefined`.
   */
  lock(): void {
    // Sin clave maestra ni secretos descifrados, no hay nada que poner en cero.
  }
}
