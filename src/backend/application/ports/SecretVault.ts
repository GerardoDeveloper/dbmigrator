// Puerto del vault de secretos (001 T043, §26.1 paso 5; 003 FR-007, NC-012.2). Hoy solo lo que usa el ciclo de vida de
// `core`: saber si está desbloqueado y bloquearlo al cerrar. Lo implementa `LockedSecretVault` en
// infrastructure/secrets hasta que 003 T012 lo reemplace por el vault real y agregue lo que falta (desbloqueo, lectura
// de credenciales, bloqueo por inactividad).

/**
 * Vault de los secretos de los perfiles. Patrón: puerto de un Adapter (Art. XVIII), porque el almacén de claves y el
 * cifrado son tecnología externa.
 */
export interface SecretVault {
  /** `true` si hay una clave maestra en memoria y se pueden leer credenciales. */
  isUnlocked(): boolean;
  /** Borra de memoria la clave maestra y lo descifrado. Idempotente; nunca lanza. */
  lock(): void;
}
