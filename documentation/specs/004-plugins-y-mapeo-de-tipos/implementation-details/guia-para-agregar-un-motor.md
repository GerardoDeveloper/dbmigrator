# Cómo agregar un motor nuevo

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §7.6 (líneas 828–835).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 7.6 Cómo agregar un motor nuevo (`docs/PLUGIN_GUIDE.md`)
1. Copiar `src/plugins/_template`.
2. Completar `manifest.ts` (capabilities, límites, palabras reservadas, formulario).
3. Implementar los puertos obligatorios y los opcionales que el motor soporte.
4. Agregar la tabla de tipos `nativo ⇄ canónico`.
5. Agregar el servicio al `docker-compose.test.yml`.
6. Registrar en `plugins/registry.ts`.
7. Ejecutar `npm run test:contract -- --plugin=<motor>`: debe pasar al 100% sin tocar código fuera del plugin.
