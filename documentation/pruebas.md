# Guía de pruebas

**A quién va dirigida**: a quien escribe, ataca o revisa código de DBMigrator (personas y agentes), de junior a senior.

**Qué supone**: que sabés TypeScript, que conocés Vitest (`describe`, `it`, `expect`) y la notación O(n). Todo corre dentro de Docker.

> Esqueleto (015 T036a). Hoy están completas las secciones «Pruebas de escala» y «Prueba web en Chromium». Las demás las completa la tarea que figura en el índice.

## Índice

| Sección | Estado |
|---|---|
| Cómo correr las pruebas | pendiente: 015 T020 |
| Capas de prueba: unitarias, integración y E2E (FR-008) | pendiente: 015 T020 |
| Pruebas adversariales, propiedades, *fuzzing* y mutación (FR-009 a FR-012) | pendiente: 015 T010 y T020 |
| Entorno que emula producción (FR-019 a FR-022) | pendiente: 015 T012 a T016 y T020 |
| [Pruebas de escala](#pruebas-de-escala) | completa |
| [Prueba web en Chromium](#prueba-web-en-chromium) | completa (015 T022) |
| Prueba de heap de `core` y `engine` | pendiente: 015 T036a (d), Etapa 4 |
| Verificación formal con `tla-ts` | pendiente: 015 T034 (f) |

## Pruebas de escala

Una prueba de escala comprueba que una función crece como dice su documentación. Una prueba de ejemplo no lo ve: con 10 elementos, una función O(n²) también es rápida. El problema aparece con miles de tablas o millones de filas (015 FR-045, NC-015.7).

### Cuándo es obligatoria

Para cada función de TypeScript que:

- está en el camino caliente (por fila o por valor), o
- declara un N sobre datos o esquema sin tope (filas, *chunks*, tablas, columnas, claves foráneas, eventos).

### Cómo funciona

1. Elegís N. Tiene que ser un entero de al menos 1.000 (`MIN_SCALE_SIZE`). Con un N chico, las constantes pesan más que el crecimiento y el tope daría fallos falsos.
2. El caso corre dos veces, con N y con 10·N. Cada corrida usa un contador nuevo.
3. Se divide la cuenta grande por la chica.
4. Si el cociente supera el tope de lo declarado, la prueba falla.

| `growth` | Declara | Tope | Referencia |
|---|---|---|---|
| `'linear'` | O(n) | 12× | Uno lineal da 10×. Uno cuadrático da 100× |
| `'linearithmic'` | O(n log n) | 15× | Con N = 1.000 da unos 13,3× |

Un cociente igual al tope pasa. Crecer menos de lo declarado también pasa.

### Se cuentan operaciones, nunca tiempo

No uses reloj (`Date`, `performance.now()`, *timeouts*). El tiempo depende de la máquina y de la carga, y la prueba se vuelve inestable (constitución, Art. VIII). La entrada también tiene que ser fija: si necesitás datos desordenados, usá un generador con semilla, no `Math.random`.

Las operaciones las cuenta un `OperationCounter`. Hay dos formas de avisarle:

- `countCalls(fn, counter)` envuelve una función y suma 1 por llamada. Es la más común: sirve para una clave, un comparador o un método de un puerto falso.
- `counter.tick(n)` suma `n` a mano. Sirve dentro de un iterador o un doble propio. `n` es un entero no negativo.

### Una medición en cero falla

Si alguna de las dos corridas no contó nada, la prueba falla con «no contó ninguna operación». Sin ese control, un doble mal conectado daría una prueba en verde que no midió nada.

### Lo que no se instrumenta no se cuenta

El contador solo ve lo que pasa por `countCalls` o `tick`. Un `includes`, `indexOf` o `Set.has` nativo es invisible.

Cuidado con este caso: una función cuenta una lectura por elemento y además hace `array.includes(x)` dentro del bucle. Es O(n²), pero la cuenta crece 10× y **la prueba pasa**. Para evitarlo:

- contá la operación que puede repetirse de más (por ejemplo, pasando la comparación como función inyectada), y
- en la revisión, compará la complejidad declarada con el código. La prueba de escala no reemplaza esa lectura.

### Ejemplo

La función está en `tests/fixtures/scale/unique-by.ts`:

```ts
// Bien: O(n) tiempo y O(n) memoria; n = elementos. Un Set guarda las claves vistas y `key` se llama una vez por
// elemento.
export function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    const itemKey = key(item);
    if (!seen.has(itemKey)) {
      seen.add(itemKey);
      unique.push(item);
    }
  }
  return unique;
}
```

Su prueba, adaptada de `tests/unit/tooling/scale.test.ts` (el original además compara la medición exacta):

```ts
import { describe, expect, it } from 'vitest';

import { uniqueBy } from '../../fixtures/scale/unique-by.ts';
import { assertScale, countCalls, MIN_SCALE_SIZE, type ScaleCase } from '../../support/scale.ts';

// Claves todas distintas: el peor caso de la búsqueda lineal.
const distinctItems = (n: number): string[] => Array.from({ length: n }, (_, i) => `k${String(i)}`);

describe('uniqueBy', () => {
  it('grows linearly', () => {
    const scaleCase: ScaleCase = {
      size: MIN_SCALE_SIZE,
      growth: 'linear',
      run: (n, counter) => {
        uniqueBy(
          distinctItems(n),
          countCalls((item: string) => item, counter),
        );
      },
    };

    expect(() => assertScale(scaleCase)).not.toThrow();
  });
});
```

Escribí `assertScale` dentro de un `expect`. Así ESLint reconoce que la prueba tiene una aserción.

El mismo archivo trae `uniqueByScan`, la versión mala: busca cada clave recorriendo lo que ya guardó. `scale.test.ts` comprueba que la prueba de escala la rechaza. Se detecta porque cada comparación vuelve a llamar a `key`, que está instrumentada.

Cuando escribas una prueba de escala, elegí el **peor caso** de entrada. En el ejemplo, con claves repetidas, `uniqueByScan` casi no recorre nada y pasaría.

### Funciones async

Una corrida async (un pipeline o un iterador async) usa el tipo `AsyncScaleRun`: devuelve una `Promise<void>` y la prueba la espera antes de contar. Así se mide la corrida entera. Si se midiera solo hasta el primer `await`, una O(n²) pasaría por O(n).

La forma de la aserción es la de `tests/unit/tooling/scale.async.test.ts`:

```ts
await expect(assertScale({ size: MIN_SCALE_SIZE, growth: 'linear', run: quadratic })).rejects.toThrow(
  /Crece más que linear: .*tope ×12/u,
);
await expect(measureScale({ size: MIN_SCALE_SIZE, growth: 'linear', run })).resolves.toEqual({
  small: 1000,
  large: 10_000,
  ratio: 10,
  limit: 12,
});
```

- Una corrida sincrónica no puede devolver una promesa. Su tipo `ScaleRun` devuelve `undefined`, así que TypeScript rechaza una función `async` en ese lugar. Para una corrida async, usá `AsyncScaleRun`.
- Si una corrida sincrónica deja una promesa sin cumplir cuando termina, la medición falla con «dejó trabajo asincrónico sin esperar». Lo que se cuente después de un `await` quedaría fuera de la medición, y la prueba no puede medir en silencio. Devolvé la promesa desde `run` para que la prueba la espere. Una promesa que ya se cumplió al volver la corrida no cuenta como pendiente.
- Una corrida async que no cuenta ninguna operación falla igual, con «no contó ninguna operación».

### Límite

La prueba mide una entrada y las operaciones que instrumentaste. No demuestra que la complejidad sea la mínima: eso lo juzga `code-reviewer`.

## Prueba web en Chromium

**Qué hace.** `tests/e2e/web-shell.spec.ts` abre en Chromium la página que sirve `make dev-web` y falla si ocurre cualquiera de estas tres cosas (015 FR-030):

- **Consola**: un mensaje de tipo `error` o `warning`, un `console.assert` que falla, o una excepción sin atrapar.
- **Red**: una petición que no llega a responder, o que responde con un código 400 o más.
- **Accesibilidad**: axe-core encuentra una violación de gravedad `serious` o `critical` con las reglas WCAG 2.0 A y AA, WCAG 2.1 A y AA, y WCAG 2.2 AA. Las violaciones `moderate` y `minor` quedan en el informe y no bloquean.

La consola se observa durante 2 s después de que el renderer se ve, no solo hasta el evento `load`. Por qué: un error que dispara un temporizador o la primera respuesta del IPC llega después de la carga, y la prueba tiene que verlo.

La consola y la red se revisan con `expect.soft`: la prueba llega hasta el final y reporta todas las fallas juntas, en vez de cortar en la primera. La accesibilidad corta al final, en la aserción.

Una segunda prueba del mismo archivo comprueba que el servidor acepta `127.0.0.1` y `localhost` como cabecera `Host`, y rechaza otro nombre con 403. Esa es la defensa contra DNS rebinding que la prueba verifica.

`web-shell.spec.ts` corre dos veces, con el esquema de color del sistema en claro y en oscuro (`colorScheme`), para que una falla de consola o de axe en uno de los temas no pase inadvertida.

Otras dos pruebas de la misma carpeta cubren el resto de la UI:

- `tests/e2e/theme-i18n.spec.ts` revisa el tema en claro y en oscuro: el fondo tiene que ser claro u oscuro según el esquema, sin violaciones de contraste. También comprueba que la fuente Inter y el catálogo de textos salen de la propia app, sin pedidos a otro origen.
- `tests/e2e/csp.spec.ts` arma el build de producción y lo sirve con una CSP sin `unsafe-eval` ni `unsafe-inline`. No usa `make dev-web`, porque el cliente de recarga en caliente del servidor de desarrollo abre un WebSocket que no es de la app.

**Cómo se corre.** `make test-e2e-web` hace tres pasos, en este orden:

1. `scripts/dev/e2e-web.sh` comprueba que el puerto de `DBM_WEB_BASE_URL` esté libre. Si otro servidor lo ocupa, falla sin correr nada: la prueba no puede correr contra un renderer ajeno.
2. El mismo script levanta `npm run dev:web`, espera a que responda, corre Playwright y baja el servidor, aunque la prueba falle.
3. `scripts/dev/test-e2e-web-oracle-adversarial.sh` corre la prueba del renderer contra cuatro páginas con una falla sembrada cada una. Cada una tiene que hacer fallar la prueba. Si una pasa, el oráculo no detecta esa falla y el paso falla.

Corre solo en la imagen `e2e`, porque Chromium sale sin su sandbox ahí (ver `documentation/docker-excepciones.md`).

**Dónde queda la evidencia.** Todo va a `reports/`, que no se versiona:

- `reports/playwright/results/`: una carpeta por prueba, con `console.json`, `network.json`, `axe.json` y `screenshot.png`. Si una prueba falla, también la traza.
- `reports/playwright/html/`: el informe HTML de Playwright.
- `reports/dev-web/server.log`: la salida del servidor de Angular.

**Qué no hace.** No reemplaza el E2E de la app real con tauri-driver (`make test-e2e`, 015 T011, pendiente). Chromium no es el WebView de la app: en Linux es WebKitGTK y en Windows WebView2. Esta prueba cubre el renderer en un navegador, no el shell.
