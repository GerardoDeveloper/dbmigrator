// Guarda de stdout (012 FR-005 (a)): después de tomarla, process.stdout y console escriben en stderr, y solo el flujo
// devuelto llega al stdout real del protocolo.
import { Console } from 'node:console';
import { PassThrough, type Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { claimStdout, type ConsoleHost } from '@infrastructure/system/StdoutGuard';

function collect(stream: PassThrough): () => string {
  const chunks: Buffer[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  return () => Buffer.concat(chunks).toString('utf8');
}

describe('claimStdout', () => {
  it('returns the real stdout and diverts process.stdout and console to stderr', () => {
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const owner: { stdout: Writable; stderr: Writable } = { stdout, stderr };
    // Consola inicial que escribe en el stdout de prueba: la guarda tiene que reemplazarla.
    const host: ConsoleHost = { console: new Console({ stdout, stderr }) };
    const readOut = collect(stdout);
    const readErr = collect(stderr);

    const protocol = claimStdout(owner, host);
    protocol.write('frame');
    owner.stdout.write('stray-write\n');
    host.console.log('stray-log');
    host.console.info('stray-info');
    host.console.error('diagnostic');

    expect(protocol).toBe(stdout);
    expect(owner.stdout).toBe(stderr);
    expect(readOut()).toBe('frame');
    expect(readErr()).toBe('stray-write\nstray-log\nstray-info\ndiagnostic\n');
  });
});
