// Contrato de OperationAuthorizer (001 T059, NC-001.9): `authorize(acción, destino, entorno, confirmaciones)` como un
// pedido, con `AbortSignal`, que devuelve `Result<Permit<acción>, Rejection>`; el permiso de una acción no vale para
// otra ni se puede armar sin pasar por una implementación, y el registro de decisiones solo acepta campos sin secretos.
import { describe, expect, expectTypeOf, it } from 'vitest';

import type { AuditedRequest, AuthorizationDecision } from '@application/ports/AuthorizationAuditLog';
import type { DatabaseMutationPort } from '@application/ports/DatabaseMutationPort';
import {
  OPERATION_ACTIONS,
  type AuthorizationRequest,
  type OperationAction,
  type OperationAuthorizer,
  type Permit,
  type Rejection,
} from '@application/ports/OperationAuthorizer';
import type { AuthorizationId, ProfileId } from '@domain/value-objects/Identifier';
import type { Result } from '@shared/result';

// Firma de `authorize` para una acción dada, sin necesitar una implementación.
type AuthorizeFor<A extends OperationAction> = (
  request: AuthorizationRequest<A>,
  signal: AbortSignal,
) => Promise<Result<Permit<A>, Rejection>>;

describe('OperationAuthorizer', () => {
  it('covers the five effects of NC-001.9', () => {
    expect(OPERATION_ACTIONS).toStrictEqual(['write', 'delete', 'truncate', 'rename', 'alter']);
  });

  it('takes a request and a signal and resolves to a Result with the permit of the requested action', () => {
    expectTypeOf<OperationAuthorizer['authorize']>().toExtend<AuthorizeFor<'truncate'>>();
    expectTypeOf<OperationAuthorizer['authorize']>().toExtend<AuthorizeFor<'write'>>();
    expectTypeOf<AuthorizationRequest<'truncate'>['action']>().toEqualTypeOf<'truncate'>();
    expectTypeOf<AuthorizationRequest['action']>().toEqualTypeOf<OperationAction>();
  });

  it('does not let the permit of one action stand for another', () => {
    expectTypeOf<Permit<'write'>>().not.toExtend<Permit<'truncate'>>();
    expectTypeOf<Permit<OperationAction>>().not.toExtend<Permit<'truncate'>>();
    expectTypeOf<Permit<'truncate'>>().toExtend<Permit<'truncate'>>();
  });

  it('does not let a caller forge a permit from its data', () => {
    const data = {
      authorizationId: '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as AuthorizationId,
      action: 'write',
      target: { profileId: '017f22e2-79b0-7cc3-98c4-dc0c0c07398a' as ProfileId },
      decidedAt: 0,
    } as const;
    // @ts-expect-error: sin la marca, los datos de un permiso no son un permiso.
    const forged: Permit<'write'> = data;
    expect(forged).toBe(data);
  });

  it('records only closed fields of the request', () => {
    expectTypeOf<keyof AuditedRequest>().toEqualTypeOf<
      'action' | 'target' | 'environment' | 'confirmationId' | 'runId'
    >();
    expectTypeOf<AuthorizationDecision['outcome']>().toEqualTypeOf<'permitted' | 'rejected'>();
  });

  it('marks mutation ports with a member no value can carry', () => {
    expectTypeOf<DatabaseMutationPort[keyof DatabaseMutationPort]>().toEqualTypeOf<undefined>();
  });
});
