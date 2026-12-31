# `lib/abort`

Espera cancelable: `raceAbort(work, signal)` termina con `work` o con la cancelación de `signal`, lo que pase primero.
Es un módulo genérico de `src/backend/lib/` (015 FR-042): no importa ninguna capa de la app ni guarda estado global.
Lo usa el autorizador de `src/backend/application/policies/` (001 T059).

## Qué da

- `raceAbort(work, signal)`: devuelve el valor de `work`, propaga su rechazo si llega primero, o devuelve `ABORTED` si
  la señal se cancela antes (también si ya estaba cancelada).
- `ABORTED`: el `unique symbol` con el que termina la espera cancelada.

## Garantías

- Quita su *listener* de la señal al terminar, gane quien gane: una señal de vida larga no acumula *listeners*.
- Si gana la cancelación, un rechazo posterior de `work` se atiende y no queda como promesa rechazada sin manejar.
- No cancela `work`: solo deja de esperarlo. Quien quiera cortar el trabajo le pasa la misma señal.
- O(1) en tiempo y memoria, más lo que tarde `work`.

## Pruebas

`tests/unit/lib/abort/`, con `npx vitest run --project unit tests/unit/lib/abort`.
