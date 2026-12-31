// Contrato de OperationAuthorizer (001 T059, NC-001.9): `authorize(acción, destino, entorno, confirmaciones)` como un
// pedido, con `AbortSignal`, que devuelve `Result<Permit, Rejection>`; el permiso no se puede armar sin pasar por una
// implementación, y el registro de decisiones solo acepta campos sin secretos.
import { describe, expect, expectTypeOf, it } from 'vitest';

import type { AuditedRequest, AuthorizationDecision } from '@application/ports/AuthorizationAuditLog';
import type { DatabaseMutationPort } from '@application/ports/DatabaseMutationPort';
import {
  OPERATION_ACTIONS,
  type AuthorizationRequest,
  type OperationAuthorizer,
  type Permit,
  type PermitData,
  type Rejection,
} from '@application/ports/OperationAuthorizer';
import type { AuthorizationId, ProfileId } from '@domain/value-objects/Identifier';
import type { Result } from '@shared/result';

describe('OperationAuthorizer', () => {
  it('covers the five effects of NC-001.9', () => {
    expect(OPERATION_ACTIONS).toStrictEqual(['write', 'delete', 'truncate', 'rename', 'alter']);
  });

  it('takes a request and a signal and resolves to a Result', () => {
    expectTypeOf<OperationAuthorizer['authorize']>().parameters.toEqualTypeOf<[AuthorizationRequest, AbortSignal]>();
    expectTypeOf<OperationAuthorizer['authorize']>().returns.toEqualTypeOf<Promise<Result<Permit, Rejection>>>();
  });

  it('does not let a caller forge a permit from its data', () => {
    const data: PermitData = {
      authorizationId: '017f22e2-79b0-7cc3-98c4-dc0c0c07398f' as AuthorizationId,
      action: 'write',
      target: { profileId: '017f22e2-79b0-7cc3-98c4-dc0c0c07398a' as ProfileId },
      decidedAt: 0,
    };
    // @ts-expect-error: sin la marca, los datos de un permiso no son un permiso.
    const forged: Permit = data;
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
