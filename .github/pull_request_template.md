## Qué cambia y por qué

<!-- Una o dos oraciones. Enlazar la tarea (T0xx) y la feature. -->

## Lista de verificación (feature 015)

- [ ] Código en inglés; comentarios y documentación en español de Argentina (`es-AR`).
- [ ] SOLID, Clean Code y límites de lint (funciones ≤ 40 líneas, ≤ 3 parámetros, complejidad ≤ 10, archivos ≤ 300 líneas).
- [ ] Sin capas ni abstracciones nuevas sin ADR.
- [ ] Pruebas unitarias, de integración y E2E según corresponda; informe de `test-breaker` sin fallos abiertos.
- [ ] Ninguna prueba debilitada, salteada ni borrada (o justificación aceptada por el revisor).
- [ ] Pruebas de migración corridas en el perfil `test-hardened`.
- [ ] Controles OWASP afectados actualizados en `docs/SECURITY.md`.
- [ ] `make verify` en verde dentro de Docker (pegar la salida resumida).
- [ ] Documentación escrita por: ☐ Haiku (`doc-writer`) ☐ Sonnet (`doc-writer-arquitectura`) — nunca Opus ni Fable.
- [ ] Aprobación de `code-reviewer`.
