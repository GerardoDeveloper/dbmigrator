# `lib/uuid`

Generador de UUID v7 ([RFC 9562](https://www.rfc-editor.org/rfc/rfc9562) §5.7, método 1 de §6.2) con el reloj y la
aleatoriedad inyectados. Módulo genérico de `src/backend/lib/` (015 FR-042): no importa ninguna capa de la app ni
guarda estado global. Lo usa el adaptador del puerto `IdGenerator` en `src/backend/infrastructure/system/` (001 T011).

## Uso

```ts
import { randomFillSync } from 'node:crypto';

import { createUuidV7Generator } from '@lib/uuid';

const nextUuid = createUuidV7Generator({ now: () => Date.now(), fillRandom: (bytes) => randomFillSync(bytes) });
nextUuid(); // '019b…-…-7…-…', en minúscula
```

## Garantías

- Versión 7 y variante `10` en cada UUID; forma canónica en minúscula.
- Los UUID de un mismo generador quedan en orden estricto, también como texto: dentro del mismo milisegundo, un
  contador de 42 bits suma 1; si el reloj retrocede, se sigue con el último milisegundo usado; si el contador se agota,
  se pasa al milisegundo siguiente.
- Lanza `RangeError` si el reloj devuelve algo que no es un entero entre 0 y 2^48 − 1.
- O(1) en tiempo y memoria por UUID.

## Por qué no el paquete `uuid`

Su v7 guarda la secuencia monótona en estado del módulo, compartido por todo el proceso, y los módulos de `lib` reciben
su estado por inyección. La implementación de RFC 9562 es corta y no suma una dependencia.

## Pruebas

`tests/unit/lib/uuid/`, con `npx vitest run --project unit tests/unit/lib/uuid`.
