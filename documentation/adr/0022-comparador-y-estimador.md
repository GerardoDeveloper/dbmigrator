# ADR-0022: Comparador de esquemas y datos sobre la integridad de 008, con valores ocultos, y estimador como rango calibrado

> Para quién: quien implemente o revise la feature 018. Hace falta haber leído `documentation/specs/018-comparador-y-estimador/spec.md` y la feature 008 (integridad de datos).

**Estado**: Propuesto (2026-12-19) · **Decisor**: pendiente de ratificar por Gerardo. Redactado por el agente de documentación a partir del diseño del agente principal, por pedido de Gerardo (2026-12-19).

## Contexto
Gerardo pidió dos mejoras: un **comparador** de esquemas y datos entre origen y destino sin migrar, y un **estimador** de tiempo y volumen en el preflight. Cuatro tensiones marcan el diseño.

1. **Ya existe un motor de comparación.** 008 calcula digests por chunk, árbol de Merkle y localiza filas divergentes. Escribir otro motor duplicaría la codificación canónica y abriría la puerta a que dos comparaciones no coincidan.
2. **La comparación toca datos de personas.** Un diff por fila puede mostrar valores. Eso choca con la regla de que los reportes y trazas no llevan datos de filas (002 FR-003, FR-015).
3. **El origen es siempre solo lectura, y acá el destino también.** No debe quedar ningún objeto auxiliar, bloqueo de escritura ni estadística modificada en ninguno de los dos lados.
4. **Una estimación única engaña.** La duración depende de la red, de los servidores y de estadísticas que pueden estar viejas. Un número solo se lee como promesa.

## Opciones
**Comparador**
1. **Reutilizar el motor de 008 (digests, Merkle, `LocateDivergentRows`) con solo lectura en ambos lados.** Elegida.
2. Un comparador propio, por ejemplo fila a fila con `JOIN` entre bases o consultas que cargan las claves. Descartada: no escala (memoria O(1)), no funciona entre motores distintos y duplica la codificación canónica.
3. Delegar en herramientas externas de diff de datos. Descartada: licencias y dependencias fuera de la lista (001 FR-027), y sin la traza ni el HMAC del proyecto.

**Valores en el reporte**
1. **Ocultos por defecto; opt-in solo en reporte cifrado; nunca columnas sensibles.** Elegida.
2. Mostrar siempre los valores. Descartada: filtra datos a reportes que se comparten.
3. No mostrar nunca los valores. Descartada: sin ellos, ciertas diferencias (un redondeo, un espacio) son difíciles de entender; la persona debe poder decidir bajo su responsabilidad.

**Sistema vivo**
1. **Avisar «no atómico» y ofrecer una relectura de los chunks distintos.** Elegida.
2. Exigir un snapshot siempre. Descartada: no todos los motores lo ofrecen y a veces exige una transacción larga en producción.
3. Reintentar solo hasta coincidir. Descartada: esconde el problema y es un reintento automático.

**Estimador**
1. **Rango p50/p90 con calibración simple (mediana de real/estimado), sin aprendizaje automático.** Elegida.
2. Un único número. Descartada: se lee como promesa.
3. Modelo de aprendizaje automático. Descartada: sin datos suficientes, opaco y difícil de probar con determinismo.

**Estadísticas**
1. **Usar las del motor y marcar la confianza; nunca ejecutar `ANALYZE`.** Elegida. `ANALYZE` y equivalentes escriben en el origen.
2. Contar siempre con `COUNT(*)`. Descartada como opción por defecto: es una lectura completa de cada tabla; queda como opción.

## Decisión
1. El comparador es **un caso de uso de solo lectura sobre el motor de integridad de 008**: L0 conteos, digests L1/L2 por chunk con la codificación canónica y Merkle, y diff por fila acotado al chunk. Ambos lados se abren de solo lectura; no toma `TargetLock`; una guardia rechaza cualquier sentencia que no sea de lectura.
2. La comparación **no es un Run**: es una operación `compare` en el TraceStore con intención previa, HMAC propio por comparación y reporte por el generador de 002. Requiere una enmienda de 002 (NC-018.1).
3. El reporte muestra **claves y nombres de columna**. Los valores solo con opt-in, solo en reporte cifrado y nunca para columnas sensibles. Las claves se cifran con `sensitiveData`.
4. Se informa que la comparación **no es atómica** y se ofrece **una** relectura de los chunks distintos (clase `changed_during_compare`).
5. El estimador usa estadísticas del motor, `plan:measureSpeed`, las fases de NC-007.3 y las ventanas de 009. Siempre da **rango p50/p90**, con confianza y etiqueta «estimación». Se calibra con la mediana de real/estimado por par de motores y por equipo (mínimo 5 muestras, factor acotado).
6. Los puertos `SchemaComparator`, `ChunkDiffService` y `StatisticsProvider` se resuelven por *capabilities* y Strategy, sin `if/switch` por motor. `ChunkDiffService` también lo usa la feature 017 para detectar borrados.
7. El borrador de plan de sincronización usa `upsert`, solo para tablas con clave, y **no** genera borrados.

### Addendum 2026-12-28: valores, claves y criterios medibles (NC-018.12 a NC-018.14, ADR-0030)
Ajusta la decisión y la condición de revisión, que quedan como registro.
- Los valores de datos van solo en el reporte cifrado; nunca en la terminal. Con columnas sensibles o `sensitiveData`, las claves van como HMAC, no cifradas (NC-018.13).
- SC-006: el tiempo real es menor o igual al p90 en al menos el 90 % de las corridas; la parte bajo el p50 se informa aparte. SC-007: menos de 5 s sin contar `plan:measureSpeed` (NC-018.12).
- La operación `compare` suma el estado `paused` (NC-018.14).
- Sin plan, el tipo canónico es el común sin pérdida (008 NC-008.10).

## Consecuencias
**Positivas**
- Una sola codificación canónica: comparar una migración recién validada da cero diferencias (propiedad de prueba).
- Cero escrituras en cualquier lado; se prueba con usuarios sin permiso de escritura.
- Los datos de las personas no salen en reportes ni trazas por defecto.
- 017 reutiliza el mismo servicio para los borrados; no hay dos implementaciones.
- La estimación no promete lo que no puede cumplir.

**Negativas y costos**
- Hay que enmendar 002 para registrar operaciones sin Run.
- Puede hacer falta ampliar el protocolo de la 011 con el digest de un rango fuera de un Run (solo lectura).
- Comparar tablas enormes en producción lleva horas y compite con la carga: queda atado al Load Governor y a las ventanas.
- Las constantes del estimador (p90 = 1,5 × p50, 7 días de antigüedad, 5 muestras) son provisorias y hay que medirlas.
- El diff por fila no puede dar claves en tablas sin clave (NC-008.4), solo conteos.
- Una comparación de sistemas vivos puede mostrar diferencias que ya no existen; la relectura lo mitiga, no lo elimina.

## Condición de revisión
Se revisa si (a) Gerardo no ratifica alguna de las aclaraciones NC-018.1 a NC-018.11 (NC-018.11: claves como HMAC si hay columnas sensibles, hallazgo 26); (b) la medición de SC-006 muestra que el rango p50–p90 calibrado no cubre el 90 % de las corridas; (c) un motor no puede abrir una sesión de solo lectura o no ofrece estadísticas ni digest por rango (entonces va como `not_comparable` o se amplía el protocolo); (d) 002 cambia su modelo de operaciones y deja de necesitar la enmienda; o (e) se pide ver valores en reportes sin cifrar.

## Contradicciones encontradas
Las de `documentation/specs/018-comparador-y-estimador/spec.md`, sección «Contradicciones encontradas» (clave HMAC por instalación o por Run en 008, resuelta por NC-008.6; traza sin Run en 002; datos de filas en 002 FR-003 contra FR-015).
