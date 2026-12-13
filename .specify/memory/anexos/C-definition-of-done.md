# Anexo C — Definition of Done global

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §20 (líneas 2007–2024).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 20. DEFINITION OF DONE (GLOBAL)

- [ ] Fases 0–13, 15 y 16 completas con criterios de aceptación cumplidos (la 14 es opcional).
- [ ] Lint, typecheck, dependency-cruiser, unit, contract, integración, caos y E2E en verde en Windows y Linux.
- [ ] Cobertura y mutation score según la tabla 16.8; `docs/TEST_MATRIX.md` sin símbolos sin test; 0 tests saltados.
- [ ] Criterios UX de 27.10 cumplidos; 0 violaciones axe serias/críticas.
- [ ] Barra de progreso global de 0% a 100% según 11.8.1 (monótona, 100% solo al terminar), con tests unitarios, property-based y E2E.
- [ ] Criterios `AC-F10-OPT-*` de 11.12.8: toda opción configurable desde la UI antes de iniciar la migración.
- [ ] `npm run verify` en verde; `check:forbidden` sin hallazgos.
- [ ] Cero `if/switch` por motor fuera de `src/plugins` (verificado por regla de lint).
- [ ] Benchmark de memoria: 100M filas dentro del presupuesto; throughput según 9.8.
- [ ] Todos los escenarios de contingencia (15.5) con test de caos.
- [ ] Validación de integridad detecta alteraciones de 1 byte (test).
- [ ] Trazabilidad completa: cada Run de prueba reconstruible íntegramente desde el TraceStore.
- [ ] Reporte con las 15 secciones, sin secretos ni datos de filas.
- [ ] `docs/SECURITY.md`, `ARCHITECTURE.md`, `PLUGIN_GUIDE.md`, `CONTINGENCY.md`, `CANONICAL_ENCODING.md`, `TEST_MATRIX.md`, `UX_REVIEW.md`, `UX_TESTING.md`, `SPEC_COVERAGE.md`, `PERFORMANCE.md` y `USER_GUIDE.md` completos.
- [ ] `npm audit --omit=dev` sin vulnerabilidades altas/críticas.
- [ ] Instaladores firmados y con checksums para Win x64/arm64 y Linux x64/arm64.
