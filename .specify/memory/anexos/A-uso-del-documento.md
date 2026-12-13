# Anexo A — Cómo debe usarse el documento (reglas 1–22)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §0 (líneas 17–43).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 0. CÓMO DEBE USAR CLAUDE CODE ESTE DOCUMENTO

1. Leer el documento completo antes de escribir código, empezando por la **Sección 28** (errores frecuentes y protocolo de trabajo), que es de cumplimiento obligatorio.
2. Ejecutar las fases de la **Sección 18** en orden estricto. No avanzar a la fase N+1 sin cumplir los criterios de aceptación de la fase N.
3. Al terminar cada fase:
   - Ejecutar `npm run verify` (Sección 28.5) y los tests de la fase. Deben pasar sin errores ni warnings; registrar la salida real en `docs/PROGRESS.md`.
   - Crear un commit con el formato `feat(fase-N): <resumen>` (Conventional Commits).
   - Actualizar `docs/PROGRESS.md` marcando la fase y anotando decisiones tomadas.
4. Si una instrucción es ambigua, elegir la opción **más segura** y **más simple**, y registrarla en `docs/DECISIONS.md` (formato ADR corto).
5. Nunca desactivar reglas de seguridad (Sección 10) para "hacer que funcione".
6. Nunca usar `any` en TypeScript. Usar `unknown` + validación con Zod.
7. No inventar APIs de librerías: si hay duda sobre una firma, consultar la documentación oficial o los tipos en `node_modules`.
8. Crear `CLAUDE.md` en la raíz del repo con un resumen de las reglas de las Secciones 4.2, 4.3, 9.3, 10, 16, 19, 20, 25, 27 y 28 para mantener contexto entre sesiones.
9. Prioridades ante un conflicto entre requisitos (en este orden): **integridad de los datos** > **seguridad** > **no afectar la producción** > **trazabilidad** > **rendimiento** > comodidad de la UI.
10. Antes de escribir código de un motor concreto, verificar si la necesidad puede resolverse de forma genérica (Sección 7.0). Solo si no es posible, implementarlo dentro de `src/plugins/<motor>` con las prácticas de la Sección 7.5.
11. Ningún código puede cargar en memoria una tabla o un resultado completo (Sección 9.3).
12. Si dos secciones parecen contradecirse, prevalece la más específica; si no hay una más específica, prevalece la de número mayor (las secciones 22–29 son posteriores y refinan a las anteriores). Registrar la contradicción en `DECISIONS.md`.
13. Las pantallas se implementan siguiendo la **Sección 27** (UX/UI); la Sección 11 define el contenido funcional de cada una.
14. Antes de implementar una fase, crear una matriz de requisitos: requisito, archivo esperado, prueba, criterio de aceptación, dependencia y riesgo.
15. Ningún placeholder (`TODO`, `FIXME`, `NotImplemented`, `throw new Error('pending')` o función vacía) puede quedar en una fase marcada como completada.
16. No implementar un plugin completo antes de que el contrato genérico, la suite de contratos y el prototipo de comunicación main↔engine estén en verde.
17. Una opción no puede existir solo en la UI: requiere contrato Zod, tipo de dominio, persistencia, validación, trazabilidad, comportamiento de ejecución y test.
18. Toda acción que escriba, borre, trunque, renombre o altere una BD debe pasar por un servicio central de autorización operativa.
19. No usar `process.env` como configuración de migración o seguridad en producción salvo valores de arranque no sensibles y documentados.
20. Toda operación de BD debe correlacionarse con `runId`, `planVersionId`, `tablePlanId`, `chunkId` cuando aplique, `idempotencyKey` y `application_name`/equivalente.
21. Una falla ambigua jamás se resuelve con retry automático: primero debe clasificarse como `commit_uncertain` o `recovery_required`.
22. Si un requisito no puede demostrarse mediante una prueba, debe registrarse como limitación, no como garantía.
