// Vault siempre bloqueado (001 T043): el doble del SecretVault hasta 003 T012. Nunca se desbloquea y bloquearlo, las
// veces que sea, no falla.
import { describe, expect, it } from 'vitest';

import { LockedSecretVault } from '@infrastructure/secrets/LockedSecretVault';

describe('LockedSecretVault', () => {
  it('stays locked, also after being locked again', () => {
    const vault = new LockedSecretVault();

    expect(vault.isUnlocked()).toBe(false);
    vault.lock();
    vault.lock();
    expect(vault.isUnlocked()).toBe(false);
  });
});
