# `lib/abort`

**Para quién**: quien necesita esperar un trabajo asíncrono que puede cancelarse. Supone conocer `AbortSignal` y las
promesas de TypeScript.

Espera cancelable: `raceAbort(work, signal)` termina con `work` o con la cancelación de `signal`, lo que pase primero.
Es un módulo genérico de `src/backend/lib/` (015 FR-042): no importa ninguna capa de la app, no guarda estado global y
recibe la señal por parámetro. Lo usa `application/policies/RuleEvaluation.ts` (001 T059), para no quedarse esperando a
una regla cuando el pedido ya se canceló.

## Qué da

- `raceAbort(work, signal)`: devuelve el valor de `work` si termina primero; propaga su rechazo si llega antes que la
  cancelación; devuelve `ABORTED` si `signal` se cancela primero (también si ya estaba cancelada al llamar).
- `ABORTED`: el `unique symbol` con el que termina una espera cancelada. Se compara con `===`.

## Qué no hace

- No cancela `work`: solo deja de esperarlo. Quien quiera cortar el trabajo le pasa la misma `signal` a su operación.
- No pone plazo: no hay temporizador. El tiempo máximo lo da la señal que se le pase.
- No reintenta `work` ni distingue el motivo de la cancelación (no devuelve `signal.reason`).

## Uso

```ts
import { ABORTED, raceAbort } from '@lib/abort';

const controller = new AbortController();
const resultado = await raceAbort(Promise.resolve('listo'), controller.signal);

if (resultado === ABORTED) {
  // La señal se canceló antes que el trabajo: el valor de `work` no se usa.
}
```

## Garantías

- Quita su listener de la señal al terminar, gane quien gane: una señal de vida larga no acumula listeners.
- Si gana la cancelación, un rechazo posterior de `work` se atiende y no queda como promesa rechazada sin manejar.
- Si ya estaba cancelada, responde `ABORTED` sin esperar `work` y sin agregar listener.
- O(1) en tiempo y memoria, más lo que tarde `work`.

## Pruebas

`tests/unit/lib/abort/abort.test.ts`. Para correrlas:

```bash
npx vitest run --project unit tests/unit/lib/abort
```
