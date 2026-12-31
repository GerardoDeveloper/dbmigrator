# tla-tsTest

**Para quién**: quien escribe, ataca o revisa un modelo de `tla-ts`, de junior a senior.
**Qué supone**: que sabés TypeScript. No hace falta saber TLA+.

Acá viven todos los modelos de `tla-ts` del proyecto (015 FR-043, ADR-0026). Un modelo verifica un **diseño**: recorre todos los intercalados dentro de un dominio acotado. No verifica el código de la app.

Cómo escribir un buen modelo y cómo leer una traza: [`documentation/pruebas.md`](../../../documentation/pruebas.md#verificación-formal-con-tla-ts).

## Cómo se corre

```bash
make test-tla   # dentro de Docker; make verify también lo corre
```

`scripts/dev/test-tla.sh` corre cada modelo con `-noGenerateSpecTE -workers 1 -checkDeadlock -strictThrows` (NC-015.11). Los modelos corren en paralelo, hasta `nproc` a la vez. Cada uno tarda unos 3,5 s solo en arrancar, con Node 24.

El presupuesto por modelo sale de `DBM_TLA_BUDGET_SECONDS`: un entero de 1 a 60. Por defecto es 60. Otro valor sale con 2. Si se agota, el código del modelo es 124. El tope de 60 s no se sube: el modelo se achica o se parte.

Con `TERM`, `INT` o `HUP`, el script mata sus corridas y sale con 143, 130 o 129.

## Qué exige el corredor para aprobar

El código de `tla-ts` solo no alcanza. `tla-ts` 0.0.22 devuelve 0 sin comprobar nada en estos casos: un invariante con parámetros, un invariante `async`, un modelo sin exportaciones o uno con 0 estados. Por eso se exigen dos cosas más:

1. **Forma permitida** ([`scripts/check-tla-shape.ts`](../../../scripts/check-tla-shape.ts), con el parser de TypeScript). El modelo igual se corre, para ver su código y su traza.
2. **Evidencia**, con código 0 ([`scripts/dev/tla-evidence.awk`](../../../scripts/dev/tla-evidence.awk)): la búsqueda terminó sin errores, hubo más de 0 estados y no se salteó ninguna exportación.

Los dos dependen de cómo se comporta `tla-ts`. Al subir de versión, revisá juntos `tla-evidence.awk` y `scripts/check-tla-shape/export-kind.ts`.

## Cuándo va un modelo

Solo si el diseño tiene las tres cosas: concurrencia, fallas parciales o reanudación; una invariante o propiedad que la spec exige; e intercalados que ninguna otra prueba recorre enteros. Un modelo fuera de la lista de FR-043 lleva una oración que lo justifica.

## Modelos y requisitos

Todavía no hay modelos reales. Cada uno lo crea la tarea de su feature, y en ese cambio suma su fila con los FR y NC que modela.

| Diseño | Tarea que crea el modelo | Archivo | FR/NC |
|---|---|---|---|
| Ledger de lotes | 007 T040 | pendiente | pendiente |
| Parada de emergencia | 009 T025 | pendiente | pendiente |
| Ciclo de vida de procesos | 012 T018a | pendiente | pendiente |
| Entrega de la clave maestra (amplía el anterior) | 012 T018b | pendiente | pendiente |
| Bloqueo de instancia única y señales | 016 T074 | pendiente | pendiente |
| Marca de agua incremental | 017 T042 | pendiente | pendiente |

Sin modelos reales, `make test-tla` imprime un `AVISO`: no se verificó ningún diseño.

Los archivos de `fixtures/` prueban la herramienta y el corredor. No modelan el producto.

## Convenciones

El script exige estas. Si no se cumplen, falla:

- El archivo se llama `<tema>.tla.ts`, en minúsculas, cifras y guiones (*kebab-case*), y va en la raíz de esta carpeta.
- En `fixtures/` van solo los fixtures que el script conoce. Uno nuevo se agrega también a la lista `FIXTURES` de `test-tla.sh`, con su código esperado.
- Las primeras 5 líneas traen un comentario que cita un `FR-NNN` o una `NC-NNN`.
- No hay ningún `*.tla.ts` fuera de esta carpeta.
- No hay enlaces simbólicos.
- Además del `README.md`, no va ningún otro archivo.

### Forma de un modelo

También la exige el script:

- Cada exportación es una función síncrona con el tipo de retorno escrito: `void` o `boolean`.
- Cada parámetro es `nombre: Tipo`, sin `?`, sin valor por defecto, sin `...` y sin desestructurar.
- Hay al menos una acción y al menos un invariante o una propiedad.
- No hay `import` (tampoco `import type`), `export default`, `export { }`, clases exportadas, enums exportados ni `export let`. Tampoco se usan `module`, `exports`, `require` ni `globalThis`.
- Se pueden declarar y exportar tipos e interfaces.

| Exportación | Retorno | Parámetros | Etiqueta |
|---|---|---|---|
| Acción | `void` | con o sin | ninguna, `@fair` o `@strongFair` |
| Invariante | `boolean` | ninguno | ninguna |
| Vivacidad | `boolean` | con o sin | `@eventually`, `@alwaysEventually`, `@eventuallyAlways` o `@leadsTo` |
| Propiedad de paso | `boolean` | uno: el estado anterior | `@always` |
| Restricción | `boolean` | ninguno | `@constraint`. No cuenta como comprobación |

Para un invariante por trabajador, recorré los trabajadores adentro:

```ts
export const ok = (): boolean => WORKERS.every((w) => step[w] !== 'broken');
```

### Lo que controla la revisión

- Un archivo por diseño.
- Cada invariante y propiedad tiene TSDoc que nombra el FR del que sale. Sin FR, no se escribe.
- Dominios finitos, con tipos literales (`0 | 1 | 2`) y `@constraint`.
- Una acción exportada es un solo paso atómico del diseño real. Una acción que vuelve sin cambiar nada no avanza el estado.
- Cada `process.exit()` marca un estado que la spec da por terminado.

### Estado terminal legítimo

Se escribe con una acción exportada que, en ese estado, solo llama a `process.exit()`:

```ts
export const finish = (): void => {
  if (n < 2) return;
  process.exit();
};
```

- Si la acción cambia el estado y después sale, el modelo da 75.
- `process.exit(1)` da 14.
- Una acción que sale sin guarda apaga en los hechos la búsqueda de *deadlock*. Ningún control automático lo ve: lo vigila `code-reviewer`.

## Códigos de salida

| Código | Significado | Qué se hace |
|---|---|---|
| 0 | Sin contraejemplo en el dominio acotado | Seguir. No prueba nada fuera del dominio |
| 1, 255 | Error general. Un error de sintaxis da 255 | Leer la salida |
| 10 | `ASSUME` violado | Error del modelo |
| 11 | *Deadlock* | Leer la traza y decidir |
| 12 | Invariante violado | Leer la traza y decidir |
| 13 | Propiedad de vivacidad violada | Leer la traza y decidir |
| 14 | `assert` violado o `throw` en una acción | Leer la traza y decidir |
| 75, 76, 77 | Falla al evaluar el modelo. Un contador sin tope dio 75 | Error del modelo |
| 124 | Presupuesto agotado | Achicar o partir el modelo |
| 150, 151 | Error de parseo o de configuración | Error del modelo |

Un `throw` dentro de una acción da 14, porque el corredor usa `-strictThrows`.

Fixtures y su código esperado: `invariant-violated` 12, `deadlock` 11, `unexpected-throw` 14 e `invariant-holds` 0.

## Ciclo de evaluación

Con un código de 11 a 14:

1. Leé la traza estado por estado.
2. Escribí la causa en una línea.
3. Si es un defecto del diseño o del código, corregí eso y después el modelo.
4. Si el modelo no refleja la spec, corregí el modelo y citá el FR.

Rigen los límites del ciclo de autocorrección (FR-029 a FR-031 y FR-034).

## Prohibido (FR-043)

- Borrar o debilitar una invariante o propiedad que sale de un FR.
- Achicar un dominio para esconder un contraejemplo.
- Agregar `@fair` o `@strongFair` sin respaldo real.
- Usar `-continue` o `-deadlock`.
- Llamar a `process.exit()` sin una guarda que describa el estado terminal de la spec.
- Usar las etiquetas que `tla-ts` eliminó: `@initially`, `@terminating`, `@noDeadlock`, `@actionConstraint`, `@postcondition`, `@view`.
- «Arreglar» un fixture que tiene que fallar.

## Excepciones por control

| Control | Excepción | Por qué |
|---|---|---|
| knip | Los `*.tla.ts` son entradas, y `tla-ts` va en `ignoreDependencies` | El binario se llama desde bash y knip no lo ve |
| ESLint | Ninguna | Los modelos cumplen las mismas reglas |
| dependency-cruiser | No hay excepción. Hay dos reglas más: `tla-models-import-nothing` y `nothing-imports-tla-models` | Un modelo es autocontenido y la app no lo usa |
| `check:docs` | Fuera, solo esta carpeta | Los comprueba `make test-tla` |
| Cobertura, Stryker e inventario | Fuera, solo esta carpeta | Ninguna prueba de Vitest los ejecuta |
| Bundle | No hace falta excepción | Nada la importa (regla `nothing-imports-tla-models`) |

Si `tla-ts` se abandona, el respaldo es TLC sobre un modelo escrito a mano: ver [`documentation/pruebas.md`](../../../documentation/pruebas.md#respaldo-con-tlc).
