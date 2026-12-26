## Qué cambia y por qué

<!-- Una o dos oraciones. Enlazar la tarea (T0xx) y la feature. -->

<!-- Rama base: develop. Los agentes empujan a `gerardo` y el PR va de `gerardo` a `develop`. -->

## Lista de verificación (feature 015)

- [ ] Código en inglés; comentarios y documentación en español de Argentina (`es-AR`).
- [ ] SOLID, Clean Code y límites de lint (funciones ≤ 40 líneas, ≤ 3 parámetros, complejidad ≤ 10, archivos ≤ 300 líneas).
- [ ] Sin capas ni abstracciones nuevas sin ADR.
- [ ] Eficiencia (015 FR-045): menor complejidad posible, declarada en las funciones que dependen de N, con prueba de escala donde corresponde; todo O(n²) o peor, justificado.
- [ ] Pruebas unitarias, de integración y E2E según corresponda; informe de `test-breaker` sin fallos abiertos.
- [ ] Ninguna prueba debilitada, salteada ni borrada (o justificación aceptada por el revisor).
- [ ] Pruebas de migración corridas en el perfil `test-hardened`.
- [ ] Controles OWASP afectados actualizados en `documentation/SECURITY.md`.
- [ ] `make verify` en verde dentro de Docker. Referencia a la **salida real**: entrada de `documentation/PROGRESS.md` con el comando, el código de salida y la ruta `reports/verify/<fecha-hora>.log` (no un resumen).
- [ ] Evidencia del ciclo de autocorrección (SC-007): intentos usados y, si toca la UI, consola de Chrome sin errores ni advertencias nuevas.
- [ ] Si toca AWS: `make test-aws` en verde contra AWS Emulator; ninguna llamada a una cuenta real (FR-026).
- [ ] Sin email ni otro dato personal del usuario en el `User-Agent`, cabeceras, URL o cuerpo de peticiones externas (FR-035).
- [ ] Reescritura (FR-034): ☐ no ☐ sí (motivo en `documentation/PROGRESS.md`; una sola por tarea).
- [ ] Documentación escrita por: ☐ Haiku (`doc-writer`) ☐ Sonnet (`doc-writer-arquitectura`) — nunca Opus ni Fable.
- [ ] Equipo (FR-044): encargos, modelo con el que corrió cada agente y rondas de devolución en `documentation/PROGRESS.md`.
- [ ] Aprobación de `code-reviewer` (veredicto distinto de «rehacer»).
