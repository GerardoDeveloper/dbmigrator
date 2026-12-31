# ADR-0026: `tla-ts` como verificador de modelos de los diseños concurrentes

> Para quién: quien escribe o revisa un diseño con concurrencia, fallas parciales o reanudación, y quien mantiene el contenedor `dev`. Hace falta conocer el Art. XIV de la constitución (pruebas) y `documentation/specs/015-calidad-pruebas-docker/spec.md` (FR-043). No hace falta saber TLA+.

**Estado**: Aceptado (2026-12-26; Gerardo aprobó la opción recomendada y ratificó NC-015.1, NC-007.18, NC-009.8, NC-012.10, NC-016.17 y NC-017.11; la prueba con Node 24.21.0 en el contenedor `dev` sigue en 015 T034) · **Decisor**: Gerardo (pedido del 2026-12-20: usar `tla-ts` cuando sea necesario y útil, con todas sus pruebas en una carpeta `tla-tsTest`, y que los agentes evalúen y corrijan los resultados con las buenas prácticas de la herramienta).

## Contexto
El proyecto tiene diseños donde lo difícil es el **orden** en que pasan las cosas, no el cálculo: el protocolo de lote con ledger y reanudación (007), la parada de emergencia (009), la muerte del shell con sus hijos (012), el bloqueo de instancia única con señales (016) y la marca de agua de las cadenas incrementales (017). Una prueba de ejemplo, una de propiedades o una de caos **muestrea** los intercalados; no los recorre todos. Un defecto de orden (un lote duplicado tras una caída justo después del `COMMIT`) puede pasar todas las pruebas y aparecer en producción, donde se pierde o duplica un dato migrado (prioridad 1 del proyecto: integridad).

Un verificador de modelos recorre **todos** los estados alcanzables de un modelo con dominios acotados y, ante una violación, devuelve el camino exacto (la traza contraejemplo). El estándar de hecho es TLA+ con TLC.

`tla-ts` (spike del 2026-12-20, local) es un paquete npm (`tla-ts` 0.0.22, licencia MIT, un solo autor). Transpila un modelo escrito en TypeScript (`<tema>.tla.ts`) a TLA+ y lo explora con una reimplementación de TLC en TypeScript; también acepta `.tla` con su `.cfg`. Lo probado en el spike: un modelo de exclusión mutua con un bug da el código 12 con la traza estado por estado; la versión corregida da 0; sin `@fair`, la propiedad de vivacidad falla con 13; tarda menos de 1 s. Corre en Node 22 (el proyecto usa 24.21.0: se verifica en T034). Los códigos de salida son 0 ok, 10 `ASSUME`, 11 *deadlock*, 12 invariante, 13 vivacidad, 14 `assert`, 75 a 77 falla al evaluar, 150 y 151 parseo y configuración, 1 y 255 error general.

## Opciones
1. **No usar verificación formal.** Descartada: deja sin cubrir justo los diseños donde un error de orden destruye datos, y las pruebas de caos de 007 T032 y 009 T021 son muestreo.
2. **TLC de Java (`tla2tools.jar`) sobre modelos `.tla`.** Es la referencia, con años de uso. Descartada como camino principal: exige una JVM en `dev` (ya hay un JDK, pero para otro fin), obliga a que los agentes escriban TLA+ en lugar de TypeScript, el lenguaje que ya usan para el resto. **Queda como respaldo**: `tla-ts` reimplementa TLC y lee `.tla` y `.cfg`, así que el mismo modelo se puede correr con TLC si `tla-ts` falla o se abandona.
3. **Apalache (verificación simbólica sobre TLA+).** Descartada: otra herramienta que instalar, otro lenguaje de anotaciones, y los modelos del proyecto son chicos y de dominios acotados, donde la exploración exhaustiva alcanza.
4. **`tla-ts`, fijado y acotado por un criterio explícito.** Elegida: los modelos se escriben en el lenguaje del proyecto, corren con `npm`, no suman JVM y siguen la convención del autor. Se usa **solo** cuando el diseño cumple el criterio de FR-043 (concurrencia, fallas parciales o reanudación, y un invariante de la spec que otras técnicas no recorren entero).

## Decisión
- Se adopta **`tla-ts` 0.0.22** como verificador de modelos, con versión **exacta** (sin `^`) en `package.json`, integridad en `package-lock.json` y `TLA_TS_VERSION` con la integridad del paquete en `docker/dev/tools.lock` (FR-014). Subir de versión es un cambio revisado.
- Todas las pruebas `tla-ts` viven en **`src/backend/tla-tsTest/`**, un archivo `<tema>.tla.ts` por diseño, autocontenido (no importa código de la app) y con cada invariante citando su FR/NC. La ubicación dentro de `src/backend/` es una interpretación para cumplir 001 FR-007a (NC-015.1, por ratificar).
- `make test-tla` corre cada modelo con `-noGenerateSpecTE -workers 1` y un presupuesto de tiempo por modelo (60 s), y entra en `make verify`.
- Primeros modelos: ledger de lotes (007 T040), parada de emergencia (009 T025), ciclo de vida de procesos (012 T018), bloqueo y señales (016 T074) y marca de agua (017 T042).
- Los agentes **evalúan** el código de salida, leen la traza y **corrigen** el diseño o el código, o el modelo cuando no refleja la spec. Nunca debilitan una propiedad, achican un dominio para esconder un contraejemplo, agregan `@fair` sin respaldo real ni usan `-continue`/`-deadlock` (FR-043).

```mermaid
flowchart TD
    D["Diseño con concurrencia o reanudación"] --> Q{"¿Cumple el criterio de FR-043?"}
    Q -->|"no"| O["Pruebas unitarias, de propiedades y de contrato"]
    Q -->|"sí"| M["Modelo en src/backend/tla-tsTest/"]
    M --> R["make test-tla"]
    R -->|"0"| V["Se sigue; el código se prueba aparte"]
    R -->|"11 a 14"| X["Traza contraejemplo"]
    X --> A["Defecto del diseño o del código: se corrige eso"]
    X --> B["El modelo no refleja la spec: se corrige el modelo"]
    A --> R
    B --> R
```

## Consecuencias
- **Positivas**: los defectos de orden se hallan antes de escribir el código o de montar la prueba de caos; la traza contraejemplo es una reproducción mínima; el costo es de minutos de CPU, sin cuenta ni red (FR-036); cada propiedad queda atada a un FR.
- **Negativas y riesgos**: (1) **herramienta nueva**: publicada hace días, serie 0.0.x (22 versiones de parche; ajuste 2026-12-21, H-57) y un solo mantenedor, por lo que su API puede cambiar o dejar de mantenerse; (2) el modelo verifica el **diseño**, no el código: un modelo que no refleja el código da una falsa seguridad; (3) un código 0 significa «sin contraejemplo en el dominio acotado», no «correcto»; (4) los agentes pueden caer en la tentación de «arreglar» el modelo para que pase; (5) más archivos y una regla de lint con excepciones.
- **Mitigaciones**: versión exacta con integridad; modelos chicos de un solo protocolo; cada modelo se actualiza en la misma tarea que cambia el diseño; las prohibiciones de FR-043 y el punto de la lista de revisión (`code-reviewer`); la ruta de respaldo con TLC sobre el `.tla`/`.cfg` equivalente (T034 verifica si `tla-ts` exporta el modelo o si hay que escribirlo a mano); y la regla de rigor de FR-034 para un modelo que solo pasa con un parche.
- Suma una dependencia de desarrollo (no entra en el instalador) y, por el criterio de corte de ADR-0018, esta decisión fue SDD.

## Condición de revisión
Se revisa si (a) `tla-ts` deja de publicar, cambia su API de forma incompatible entre dos versiones consecutivas que usamos o aparece un fallo de la herramienta que dé una respuesta distinta de TLC sobre el mismo modelo; (b) un modelo tarda más de 60 s con un dominio que ya no se puede acotar sin esconder casos; (c) pasan dos features sin que un modelo halle nada y el costo de mantenerlos supera lo que aportan; o (d) se decide usar TLC o Apalache como camino principal.

## Nota (2026-12-31, NC-015.11)
Las banderas de la sección «Decisión» no alcanzan. `tla-ts` 0.0.22 no busca *deadlock* en un modelo `.ts` sin `-checkDeadlock`, y un `throw` en una acción pasa como correcto sin `-strictThrows`. `make test-tla` suma esas dos banderas. La decisión de usar `tla-ts` no cambia. Opción elegida por el agente, pendiente de ratificación por Gerardo (`documentation/specs/015-calidad-pruebas-docker/spec.md`, NC-015.11).

Tampoco alcanza el código 0: `tla-ts` lo devuelve sin evaluar un invariante con parámetros o `async`, un modelo sin exportaciones o uno con 0 estados. El corredor exige además una forma permitida y evidencia en la salida. Las dos dependen de la versión: al subirla, se revisan juntos `scripts/dev/tla-evidence.awk` y `scripts/check-tla-shape/export-kind.ts`.

## Nota (2026-12-31, 015 T034 (h)): respaldo con TLC

Corrige lo que dicen las opciones y las mitigaciones sobre el respaldo. `tla-ts` **no** exporta un modelo que TLC pueda correr. La línea de comandos no exporta. La API `compile` devuelve un módulo que depende de `ESRuntime`, que el paquete no entrega: TLC 1.7.4 corta con el código 150.

El respaldo es reescribir a mano cada modelo en `.tla` con su `.cfg` y correrlo con el TLC original, que usa los mismos códigos. El procedimiento está en `documentation/pruebas.md`. El costo de abandonar `tla-ts` es, entonces, mayor que el previsto: crece con la cantidad de modelos. `tla2tools.jar` no se instala en `dev` ahora; habría que fijarlo con hash en `tools.lock`.

Otra diferencia con las consecuencias: ESLint no necesitó excepciones para `src/backend/tla-tsTest/`.
