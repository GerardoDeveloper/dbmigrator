// Copia validada del pedido de autorización (001 T059, NC-001.9): solo los campos del contrato, congelados, y nada de
// un pedido con un valor fuera de las listas cerradas.
import { describe, expect, it } from 'vitest';

import { auditedRequestOf, copyRequest } from '@application/policies/AuthorizationRequestCopy';
import type { ConfirmationId, ProfileId, RunId } from '@domain/value-objects/Identifier';

const PROFILE = '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as ProfileId;
const RUN = '017f22e2-79b0-7cc3-98c4-dc0c0c07398a' as RunId;
const CONFIRMATION = '017f22e2-79b0-7cc3-98c4-dc0c0c07398b' as ConfirmationId;
const MINIMAL = { action: 'alter', target: { profileId: PROFILE }, environment: 'testing', confirmations: {} };

describe('copyRequest', () => {
  it('copies a minimal request into a new frozen object', () => {
    const copy = copyRequest(MINIMAL);

    expect(copy).toStrictEqual(MINIMAL);
    expect(copy).not.toBe(MINIMAL);
    expect(Object.isFrozen(copy) && Object.isFrozen(copy?.target) && Object.isFrozen(copy?.confirmations)).toBe(true);
  });

  it('keeps a valid run and confirmation', () => {
    const full = { ...MINIMAL, runId: RUN, confirmations: { confirmationId: CONFIRMATION } };

    expect(copyRequest(full)).toStrictEqual(full);
  });

  it.each<[string, unknown]>([
    ['a string', 'write'],
    ['an action in upper case', { ...MINIMAL, action: 'WRITE' }],
    ['confirmations that are not an object', { ...MINIMAL, confirmations: 'yes' }],
    ['a run in upper case', { ...MINIMAL, runId: RUN.toUpperCase() }],
  ])('rejects %s', (_case, request) => {
    expect(copyRequest(request)).toBeUndefined();
  });
});

describe('auditedRequestOf', () => {
  it('flattens the confirmation and keeps only the closed fields', () => {
    const copy = copyRequest({ ...MINIMAL, runId: RUN, confirmations: { confirmationId: CONFIRMATION } });

    expect(copy && auditedRequestOf(copy)).toStrictEqual({
      action: 'alter',
      target: { profileId: PROFILE },
      environment: 'testing',
      confirmationId: CONFIRMATION,
      runId: RUN,
    });
  });

  it('leaves out the optional fields that did not come', () => {
    const copy = copyRequest(MINIMAL);

    expect(copy && Object.keys(auditedRequestOf(copy))).toStrictEqual(['action', 'target', 'environment']);
  });
});
