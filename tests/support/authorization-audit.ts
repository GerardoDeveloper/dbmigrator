// Doble del registro de decisiones de autorización (001 T059): guarda en memoria lo que OperationAuthorizer registraría
// en `security_event`. Lo reemplaza el adaptador de 002 T037 sobre el escritor encadenado con HMAC. No entra en el
// producto.
import type {
  AuditFailure,
  AuthorizationAuditLog,
  AuthorizationDecision,
} from '@application/ports/AuthorizationAuditLog';
import { err, ok, type Result } from '@shared/result';

/** Cómo responde el doble: registra, devuelve un fallo esperado o lanza. */
export type AuditMode = 'record' | 'fail' | 'throw';

/**
 * Registro en memoria. Con `mode` distinto de `record` no guarda nada, como un almacén que no pudo escribir.
 */
export class InMemoryAuthorizationAuditLog implements AuthorizationAuditLog {
  readonly decisions: AuthorizationDecision[] = [];
  mode: AuditMode = 'record';

  /**
   * Guarda la decisión, o falla según `mode`.
   *
   * @param decision - Decisión a registrar.
   * @returns `ok` si la guardó; `err` con `AUDIT_WRITE_FAILED` en modo `fail`.
   * @throws {Error} En modo `throw`.
   */
  record(decision: AuthorizationDecision): Promise<Result<void, AuditFailure>> {
    if (this.mode === 'throw') {
      return Promise.reject(new Error('disco lleno en /secret/trace.db'));
    }
    if (this.mode === 'fail') {
      return Promise.resolve(err({ code: 'AUDIT_WRITE_FAILED' }));
    }
    this.decisions.push(decision);
    return Promise.resolve(ok(undefined));
  }
}
