# Riesgos y mitigaciones

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §21 (líneas 2028–2049).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 21. RIESGOS Y MITIGACIONES

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Módulos nativos fallan al compilar en algún SO/arquitectura | Alto | `@electron/rebuild` en CI por plataforma; drivers puros JS donde sea posible (`pg`, `mysql2`, `tedious`, `oracledb` Thin) |
| Pérdida de precisión numérica | Alto | BigInt/decimal como string de punta a punta; tests de valores límite |
| Diferencias de zona horaria | Medio | Sesiones en UTC; tests con timestamps con zona |
| Tablas sin PK no reanudables a mitad | Medio | Chunking físico (ctid/ROWID) cuando exista; si no, recarga completa; advertencia en Revisión |
| Linux sin keyring | Medio | Contraseña maestra obligatoria (10.3) |
| Usuario sobrescribe el destino equivocado | Crítico | Revisión obligatoria, confirmación tipada, backup previo, staging-swap, validación origen≠destino |
| Impacto en la BD productiva (bloqueos, carga, lag) | Crítico | Load Governor, lock_timeout corto, réplicas, modo per_chunk, ventanas, parada de emergencia (Sección 22) |
| Snapshots largos causan bloat/undo | Alto | Modos de consistencia con impacto explicado; flashback SCN en Oracle; monitoreo de xmin/undo |
| Corrupción silenciosa de datos | Crítico | Validación L1–L7 con codificación canónica, Merkle y re-migración de chunks |
| Volumen PB excede la capacidad de un equipo | Alto | Ejecución multi-día reanudable; ejecutar cerca de los datos; diseño multinodo con leases (v2); sidecar Go/Rust |
| Crash del driver nativo tumba la app | Alto | Proceso motor aislado (utilityProcess) + supervisor + reanudación |
| TraceStore crece demasiado | Medio | Niveles de detalle, retención configurable, TraceStore externo |
| Abstracción genérica degrada el rendimiento | Medio | Fast path passthrough por plugin; hot path sin abstracciones por fila; benchmarks en CI |
| Windows 7/8 solicitado | Bajo | Fuera de soporte; build legacy solo bajo pedido explícito |
| Errores típicos del agente de código (APIs inventadas, stubs, tests debilitados) | Alto | Sección 28: protocolo, guardas automáticas y mutation testing |
| UI confusa lleva a errores operativos | Alto | Sección 27: valores seguros por defecto, revelación progresiva, confirmaciones graduadas y pruebas de usabilidad |
| Versiones antiguas de SQL Server (2008–2014): TLS obsoleto, sintaxis y vistas faltantes, textos truncados, code pages | Alto | Sección 29: features por versión como datos, TLS heredado aislado y confirmado, `SET TEXTSIZE`, decodificación por colación, matriz de tests por versión |
| Colaciones distintas generan duplicados o falsos mismatch | Alto | Preflight de colisiones (9.2), comparación binaria o digest multiset (9.6) |
