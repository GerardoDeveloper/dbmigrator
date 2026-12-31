# `lib/uuid`

Para quien usa este módulo o lo cambia. Supone TypeScript y saber qué es un UUID; el RFC es opcional.

Generador de UUID v7 ([RFC 9562](https://www.rfc-editor.org/rfc/rfc9562) §5.7, método 1 de §6.2) con el reloj y la
aleatoriedad inyectados. Es un módulo genérico de `src/backend/lib/` (015 FR-042): no importa ninguna capa de la app y
no guarda estado global. Lo usa el adaptador del puerto `IdGenerator` en `src/backend/infrastructure/system/`
(001 T011).

## Qué da

- `createUuidV7Generator(sources)`: devuelve una función sin parámetros que da un UUID v7 nuevo, en minúscula y con
  forma 8-4-4-4-12.
- Los tipos `UuidV7Sources` (reloj y aleatoriedad) y `UuidV7Generator` (la función devuelta).

Cada generador tiene su propio estado. Dos generadores no se pisan, pero tampoco se ordenan entre sí.

## Uso

```ts
import { randomFillSync } from 'node:crypto';

import { createUuidV7Generator } from '@lib/uuid';

const nextUuid = createUuidV7Generator({ now: () => Date.now(), fillRandom: (bytes) => randomFillSync(bytes) });

const first = nextUuid();
const second = nextUuid();

first.length; // 36
first[14]; // '7': dígito de versión
first < second; // true: el orden se mantiene también como texto
```

Creá el generador una sola vez por flujo de identificadores. Si lo creás por llamada, cada UUID arranca en su propio
estado y el orden entre ellos se pierde.

## Garantías

- Versión `7` y variante `10` en cada UUID. Forma canónica en minúscula.
- Orden estricto dentro de un generador, también como texto. Si el reloj no avanza, el UUID sigue con el último
  milisegundo usado y suma 1 al contador. Si el reloj retrocede, pasa lo mismo.
- Contador de 42 bits: 12 bits en `rand_a` (tercer grupo), 14 en el cuarto grupo y 16 en el quinto. Cada milisegundo
  nuevo arranca con una semilla aleatoria. Si el contador se agota, el generador pasa al milisegundo siguiente con
  un contador nuevo.
- Los primeros 48 bits son los milisegundos que devuelve `now()`.
- O(1) en tiempo y memoria por UUID; un búfer de 10 bytes por generador.

## Qué lanza

- `RangeError` si `now()` no devuelve un entero entre 0 y 2^48 − 1.
- `RangeError` si el contador se agota en el último milisegundo representable (2^48 − 1).

Las dos excepciones salen de la función devuelta, no de `createUuidV7Generator`. Un reloj fuera de rango no consume
bytes aleatorios. Ninguna de las dos cambia el estado del generador.

## Sin bit de guarda

La semilla usa los 42 bits completos: no reserva un bit de guarda. Por eso el contador puede arrancar cerca de su
máximo y agotarse en pocos UUID dentro del mismo milisegundo. El generador resuelve el caso pasando al milisegundo
siguiente: el orden se mantiene, pero el tiempo del UUID queda adelantado. Es raro. La prueba
`moves to the next millisecond when the counter is exhausted` lo ejercita.

## Límites

- El orden estricto vale solo dentro de un mismo generador y mientras viva. Entre generadores distintos, o entre
  reinicios del proceso, no hay orden garantizado.
- Si el reloj retrocede, el tiempo del UUID queda adelantado hasta que el reloj lo alcance. Quien use ese tiempo como
  fecha tiene que saberlo.
- La unicidad depende de `fillRandom`: tiene que ser criptográficamente seguro. El módulo no puede comprobarlo.
- El módulo no valida lo que `fillRandom` escribe. El búfer se reusa entre UUID: si la función no lo llena, quedan los
  bytes del UUID anterior.
- No uses un UUID como secreto o token: el tiempo y el orden son visibles.

## Por qué no el paquete `uuid`

Su v7 guarda la secuencia monótona en el estado del módulo, compartido por todo el proceso, y los módulos de `lib`
reciben su estado por inyección. La implementación de RFC 9562 es corta y no suma una dependencia.

## Pruebas

`tests/unit/lib/uuid/`, con `npx vitest run --project unit tests/unit/lib/uuid`.
