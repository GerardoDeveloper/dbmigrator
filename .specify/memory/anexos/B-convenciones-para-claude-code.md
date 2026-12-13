# Anexo B — Convenciones y reglas para Claude Code

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §19 (líneas 1982–2003).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 19. CONVENCIONES Y REGLAS PARA CLAUDE CODE

1. Aplicar el protocolo de la Sección 28.1, la Sección 25 (Clean Code) y la checklist 25.4 en cada cambio.
2. Respetar la regla de dependencias (4.2). Si algo "necesita" romperla, falta un puerto: crearlo.
3. Prohibido `if/switch` por motor fuera de `src/plugins`. Las diferencias se expresan con capabilities o puertos opcionales.
4. TypeScript estricto, sin `any`, sin `@ts-ignore`; `@ts-expect-error` solo con justificación.
5. Validar con Zod todo lo que cruza un límite de proceso o viene de afuera.
6. Nunca SQL por concatenación de valores; identificadores solo vía `DdlDialect.quoteIdent` sobre la whitelist introspectada.
7. `AbortSignal` en toda operación larga.
8. BigInt/decimales como string o `bigint` de punta a punta; nunca `Number()` sobre ellos.
9. Fechas y horas con las representaciones de 6.5 (nunca `Date` para datos migrados); sesiones de BD en UTC; serialización ISO-8601.
10. Nada de acumulación de filas en memoria (9.3).
11. Todo efecto relevante emite su evento de trazabilidad (Sección 23).
12. Textos de UI solo vía i18n.
13. Cada módulo nuevo con su test; cada plugin con contract tests.
14. Dependencias nuevas justificadas en `docs/DECISIONS.md` (licencia MIT/Apache/BSD, mantenimiento activo, sin vulnerabilidades).
15. Documentación y comentarios en español; código en inglés.
16. Commits atómicos con Conventional Commits.
17. Error de compilación nativa → `npx electron-builder install-app-deps` antes de cualquier otro cambio.
18. Test de integración fallido por entorno → `npm run db:up` y reintentar; no modificar el test.
19. Pantallas: seguir la Sección 27; ningún color, tamaño o texto fuera de los tokens y de i18n.
20. Toda prohibición de este documento que pueda automatizarse se implementa como regla de lint, script de `check:forbidden` o test (28.5).
