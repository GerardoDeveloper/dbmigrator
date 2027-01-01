# `lib/redaction`

**Para quién**: quien registra o exporta datos que pueden traer un secreto (logs, reportes, respuestas de error) y
necesita copiarlos sin ese secreto. Supone conocer objetos y arreglos de JavaScript, y qué es un ciclo en un objeto.

`createRedactor(rules)` arma una función que copia un valor tipo JSON y reemplaza por un texto fijo (`censor`) el valor
de cada clave sensible, a cualquier profundidad. No muta el original y nunca devuelve el objeto recibido. Es un módulo
genérico de `src/backend/lib/` (015 FR-042): no conoce pino, la app ni los nombres de sus campos. Quien lo usa le pasa
los términos, el texto de reemplazo y la profundidad máxima. Lo usa `src/backend/infrastructure/logging/`, con los
términos de §10.7 (`password`, `secret`, `token`, `connectionString` y `passphrase`).

## Qué redacta

- **Por clave, no por valor.** Una clave es sensible si, normalizada, contiene alguno de los términos. Normalizar es
  pasar a minúsculas y quitar todo lo que no sea letra o dígito ASCII. Así `DB_Password`, `connection-string` y
  `accessToken` caen por `password`, `connectionString` y `token`.
- Un término dentro de la clave tapa también sus variantes. Un falso positivo solo esconde un dato de diagnóstico; un
  falso negativo filtraría un secreto, por eso la comparación es por contenido y no por igualdad.
- Una clave sensible se reemplaza entera, aunque su valor sea un objeto: no se recorre.
- Se reemplazan por `censor` también un ciclo, un valor más profundo que `maxDepth`, un getter que lanza y un Proxy que
  lanza. Lo que no se puede leer no sale.
- Las funciones y los símbolos no se copian. Los arreglos se copian elemento por elemento. Los primitivos, `bigint`
  incluido, pasan tal cual.

## Qué no redacta

- **Un secreto dentro de un texto libre sale tal cual.** La redacción solo mira claves. Si un texto trae
  `"password=hunter2"`, no lo toca. Por eso el puerto `Logger` pide que el mensaje sea texto fijo del código, y los datos
  variables vayan en campos (`src/backend/application/ports/Logger.ts`).
- Un valor secreto bajo una clave sin ningún término (`{ dato: 'hunter2' }`) no se redacta. Si el nombre del campo no
  contiene un término, quien usa el módulo tiene que agregarlo a su lista.
- Las claves de símbolo no se copian, así que no hay nada que redactar en ellas.

## Uso

Ejemplo de la prueba `tests/unit/lib/redaction/redaction.test.ts`:

```ts
import { createRedactor, isRedactedRecord } from '@lib/redaction';

const redact = createRedactor({ terms: ['password', 'connectionString', 'token'], censor: '[X]', maxDepth: 4 });

const out = redact({
  password: 'a',
  nested: { Password: 'b', DB_PASSWORD: 'c', 'connection-string': 'd', accessToken: 'e' },
  safe: 'kept',
});
// out: { password: '[X]', nested: { Password: '[X]', DB_PASSWORD: '[X]', 'connection-string': '[X]', accessToken: '[X]' }, safe: 'kept' }

isRedactedRecord(out); // true: un objeto copiado; un arreglo o un primitivo dan false
```

## Contrato

- `createRedactor(rules)` arma la función una sola vez. Un término vacío, o que queda vacío al normalizarse, se ignora:
  si no, censuraría todas las claves.
- La función de redacción nunca lanza y nunca devuelve el objeto recibido.
- No guarda estado entre llamadas: cada llamada recorre su propio valor.
- Complejidad: O(n·t) tiempo y O(n) memoria; n = nodos que se copian, t = suma del largo de los términos. Lee cada clave
  una sola vez (prueba de escala lineal).

## Pruebas

`tests/unit/lib/redaction/`: casos de claves, de ciclos y de Proxies hostiles, propiedades con semilla fija y la prueba
de escala. Para correrlas:

```bash
make test-unit
```
