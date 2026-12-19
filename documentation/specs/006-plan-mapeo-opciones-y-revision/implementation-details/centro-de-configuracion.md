# Configuración global y centro de configuración previo a la migración

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §11.11 (líneas 1448–1463); §11.12 (líneas 1465–1565).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 11.11 Pantalla de Configuración (global de la app)
Persistida en la base interna, validada con Zod (`AppSettings`):
- **General**: idioma (es/en), tema (claro/oscuro/sistema), carpeta de reportes por defecto, abrir al iniciar el último borrador.
- **Valores por defecto de migración**: un objeto `MigrationOptions` completo (mismo esquema de 11.6), usado como valores iniciales de cada nuevo plan.
- **Seguridad**: contraseña maestra (activar/cambiar), bloqueo por inactividad (minutos), requerir TLS siempre, permitir guardar contraseñas, nivel de cifrado de archivos temporales, retención de rechazos/backups (días), borrado seguro de temporales.
- **Conexiones**: timeout de conexión por defecto, tamaño de pool por defecto, keepalive.
- **Logs**: nivel (error/warn/info/debug), retención (días), tamaño máximo por archivo, abrir carpeta.
- **Rendimiento**: límite global de workers, memoria máxima total.
- **Actualizaciones**: buscar actualizaciones automáticamente (on/off), canal (estable/beta).
- **Privacidad**: telemetría anónima (desactivada por defecto), crash reports (desactivado por defecto).
- **Trazabilidad**: nivel de detalle (standard/detailed/forensic), retención por tipo de traza, TraceStore externo (perfil de conexión), exportar trazas.
- **Producción**: umbrales del Load Governor por defecto, ventanas de mantenimiento, atajo de parada de emergencia, modo de consistencia por defecto, exigir staging-swap o backup en destinos productivos.
- **Robustez**: reinicios automáticos máximos del motor, timeout de heartbeat, umbrales de memoria y disco.
- **Avanzado**: exportar/importar configuración, restablecer valores de fábrica (con confirmación), ver ruta de datos de la app.
- Botones "Guardar" y "Descartar cambios"; detectar cambios no guardados al salir.
- Todas las secciones se construyen con el centro de configuración de **11.12** (catálogo único, interruptores, búsqueda, herencia, zona de riesgo).

### 11.12 Centro de configuración previo a la migración (todas las opciones, fáciles de activar y desactivar)

> Requisito: **antes de iniciar** una migración, el usuario puede ver, activar, desactivar y modificar **todas** las configuraciones que afectan a esa migración, de forma simple, desde un único lugar, y entender el efecto de cada cambio. Ninguna opción que influya en el Run puede quedar oculta, fija en el código o accesible solo editando archivos.

#### 11.12.1 Dónde se accede (mismo componente en todos los casos)
- **Configuración → "Valores por defecto de migración"**: edita los valores globales que heredan los planes nuevos.
- **Wizard → Paso 4 "Opciones"**: edita la configuración del plan actual (por defecto, la global).
- **Revisión**: cada bloque de opciones tiene el enlace "Editar" que abre el centro de configuración en la opción correspondiente y vuelve a Revisión al guardar (las confirmaciones dadas se invalidan si el cambio las afecta).
- **Reanudar un Run interrumpido**: antes de reanudar se muestran las opciones que todavía se pueden cambiar (11.12.6).
- Componente único `features/options/OptionsCenter` (prohibido duplicar formularios de opciones en varias pantallas).

#### 11.12.2 Catálogo de configuraciones (fuente única, generada desde datos)
Toda opción está declarada **una sola vez** en `src/shared/contracts/settings-catalog.ts` como un `SettingDescriptor`. La UI, la validación, la documentación (`docs/SETTINGS.md`, generado) y los tests se derivan de ese catálogo; agregar una opción = agregar un descriptor (Open/Closed).

```ts
export interface SettingDescriptor<T = unknown> {
  key: SettingKey;                       // ruta dentro de MigrationOptions o AppSettings, p. ej. 'integrity.levels'
  group: SettingGroup;                   // 'performance' | 'errors' | 'consistency' | 'target' | 'integrity' | 'governor' | 'windows' | 'dataProtection' | 'trace' | 'security' | 'connections' | 'logs' | 'app'
  scope: ReadonlyArray<'global' | 'plan' | 'table' | 'profile'>;  // niveles donde se puede fijar
  control: 'switch' | 'segmented' | 'select' | 'number' | 'slider' | 'bytes' | 'duration' | 'multiselect' | 'schedule' | 'text';
  labelKey: string; helpKey: string;     // claves i18n (texto corto + explicación de una o dos líneas)
  impact: ReadonlyArray<'performance' | 'integrity' | 'security' | 'production_load' | 'reversibility'>;
  risk: 'safe' | 'caution' | 'danger';   // 'danger' → solo en "Zona de riesgo", con confirmación
  recommended: (ctx: SettingContext) => T;          // valor recomendado según entorno, motores y volumen
  isAvailable: (ctx: SettingContext) => Availability; // { available: true } | { available: false, reasonKey } (capabilities, versión, edición)
  dependsOn?: ReadonlyArray<{ key: SettingKey; when: (v: unknown) => boolean }>; // se deshabilita si no se cumple
  editableDuringRun: boolean;            // ver 11.12.6
  isAdvanced: boolean;                   // se muestra en "Opciones avanzadas"
}
```
- **Opciones específicas de cada motor** (por ejemplo `synchronous_commit = off` de PostgreSQL, `unique_checks = 0` de MySQL, database snapshot de SQL Server, `APPEND_VALUES` de Oracle, todas las "opcionales, desactivadas por defecto" de 7.5 y 29): cada plugin las declara como `SettingDescriptor` en `manifest.settings` con su esquema Zod; se guardan en `options.engineSpecific[engineId]` y la UI las muestra en el grupo "Opciones de <motor>" solo si ese motor participa en el plan. El núcleo no conoce su significado: solo las valida con el esquema del plugin y se las entrega.
- `SettingContext` = entorno de origen y destino, capabilities y versiones de los motores, volumen estimado, estrategia de las tablas.
- Un test verifica que **cada** campo de `MigrationOptions` (11.6) y de `AppSettings` (11.11) tiene su descriptor y viceversa (no hay opciones sin UI ni descriptores huérfanos).

#### 11.12.3 Herencia y valor efectivo
Orden de precedencia (el de la derecha gana): **valores de fábrica → configuración global → perfil de conexión** (límites de carga, TLS) **→ plan → tabla**.
- `EffectiveOptionsResolver` (función pura en `application`) calcula el valor efectivo de cada opción y **de dónde proviene**. Tiene unit tests para cada nivel y combinación, y property-based tests de precedencia.
- La UI muestra junto a cada opción su origen con una etiqueta discreta ("Por defecto", "Global", "Perfil prod-ventas", "Este plan", "Tabla orders") y el botón "Restablecer" que la devuelve al valor heredado.
- Las opciones con `scope` que incluye `table` se pueden sobrescribir por tabla desde el Paso 3 (Mapeo) o desde la pestaña "Por tabla" del centro de configuración (tabla virtualizada con filtros: tablas con cambios, tablas grandes, sin PK).

#### 11.12.4 Diseño de la pantalla
```
┌ Configuración de la migración ─────────────────────────────── [Buscar opción… Ctrl+K] ┐
│ Perfil: (•) Seguro para producción  ( ) Equilibrado  ( ) Máxima velocidad  ( ) Personalizado │
│                                                                                        │
│ INTERRUPTORES RÁPIDOS                                                                  │
│ [■] Simulación (dry-run)            [■] Verificación completa del destino (L2)          │
│ [■] Control de carga (governor)     [■] Carga en tablas temporales (staging-swap)       │
│ [■] Backup antes de borrar          [■] Datos sensibles (cifrar rechazos y trazas)      │
│ [□] Desactivar triggers del destino [■] Re-migrar bloques con diferencias               │
│ [■] Reanudar automáticamente        [■] Respetar ventanas de mantenimiento              │
│                                                                                        │
│ ▸ Rendimiento            3 cambios   ▸ Integridad           —                           │
│ ▸ Errores y reintentos   —           ▸ Control de carga     1 cambio  ⚠                  │
│ ▸ Consistencia           —           ▸ Protección de datos  —                           │
│ ▸ Destino                1 cambio    ▸ Trazabilidad         —                           │
│ ▸ Zona de riesgo (opciones peligrosas, requieren confirmación)                         │
│ ────────────────────────────────────────────────────────────────────────────────────── │
│ Tenés 5 cambios sin guardar   [Ver cambios] [Restablecer todo] [Descartar] [Guardar]    │
└────────────────────────────────────────────────────────────────────────────────────────┘
```
- **Interruptores rápidos**: las 8 a 10 opciones booleanas de mayor impacto como `Switch` grandes con etiqueta clara y una línea de ayuda; un clic activa o desactiva. Los interruptores de riesgo muestran su consecuencia al desactivarlos ("Sin control de carga la migración puede afectar a la base productiva").
- **Perfiles predefinidos** (27.5): aplicar uno cambia todas las opciones a la vez y muestra la lista de lo que cambió; cualquier cambio manual pasa a "Personalizado". El usuario puede **guardar sus propios perfiles** con nombre, editarlos, duplicarlos, exportarlos e importarlos (JSON validado con Zod, `presetSchemaVersion`).
- **Grupos colapsables** con un contador de cambios y un ícono ⚠ si alguna opción del grupo genera advertencias.
- **Búsqueda** por nombre, ayuda o clave técnica; al elegir un resultado se abre su grupo y se enfoca la opción.
- **Controles adecuados al tipo**: `Switch` para booleanos (nunca casillas sueltas), selector segmentado para 2–4 opciones, `NumberInput` con unidades y límites visibles, entrada de bytes con unidad (MB/GB), duración con unidad, editor visual de ventanas de mantenimiento (días + horas + zona horaria).
- **Opciones no disponibles**: se muestran deshabilitadas (no se ocultan) con el motivo ("SQL Server 2008 no soporta hash del lado del servidor", "El destino no soporta upsert").
- **Dependencias**: si una opción depende de otra, se deshabilita con la explicación y un enlace a la opción de la que depende.
- **Advertencias en línea** al instante (por ejemplo `global_snapshot` sobre una primaria productiva), con la misma redacción que se verá en Revisión.
- **Estimación del efecto**: los cambios de rendimiento y paralelismo actualizan en vivo la memoria estimada, las conexiones que se usarán por servidor y la duración estimada.
- **"Ver cambios"**: diff de los valores actuales contra los heredados y contra el perfil elegido, con "Deshacer" por opción.
- **Zona de riesgo**: opciones `risk: 'danger'` (desactivar el governor, TLS heredado, `sql_log_bin = 0`, `synchronous_commit = off`, desactivar L2 en producción, `trustServerCertificate`) agrupadas con borde rojo; activarlas pide confirmación con la consecuencia explicada y queda registrado en `security_event`.
- **Teclado y accesibilidad**: toda la pantalla operable por teclado (espacio activa o desactiva un `Switch`), `aria-describedby` hacia la ayuda de cada opción, estado nunca comunicado solo con color.
- **Guardado**: los cambios del plan se guardan en el borrador automáticamente; los cambios globales requieren "Guardar" (barra fija con conteo de cambios y aviso al salir sin guardar).

#### 11.12.5 Validación y relación con Revisión
- Validación en vivo con el mismo esquema Zod y las reglas cruzadas de 11.6 (sin duplicarlas en la UI: el renderer usa el esquema de `shared/contracts`).
- Un error bloquea "Siguiente" y "Guardar"; una advertencia no bloquea pero queda listada en Revisión.
- Revisión muestra la **configuración efectiva completa**, resaltando lo que difiere de los valores recomendados y su origen.
- Al confirmar, la configuración efectiva (con el origen de cada valor) se congela en `plan_version` y forma parte del hash del plan; el reporte final la incluye (24.2, punto 4).

#### 11.12.6 Después de iniciar
- Una vez iniciado el Run, la configuración queda **congelada**: los cambios requieren cancelar y crear un plan nuevo (o clonar).
- Excepción: las opciones con `editableDuringRun: true` se pueden ajustar en vivo desde Ejecución (panel "Ajustes en vivo"): límites del governor (MB/s, filas/s, conexiones), paralelismo **solo hacia abajo** (subirlo exige pausa), ventanas de mantenimiento y nivel de log. Cada ajuste se aplica en el próximo límite de lote, se envía al motor con `UpdateGovernorLimits`/`UpdateLiveSettings` y se registra en el TraceStore (`event` con valor anterior y nuevo, operador y hora) y en el reporte.
- Al reanudar un Run interrumpido se pueden cambiar únicamente las opciones `editableDuringRun` y las credenciales; el resto es parte del plan confirmado.

#### 11.12.7 IPC adicional (agregar a 12.1)
| Canal | Request | Response |
|---|---|---|
| `settings:catalog` | `{ context: SettingContextInput }` | descriptores serializables (sin funciones: disponibilidad, recomendado y dependencias ya evaluados) |
| `options:resolveEffective` | `{ planDraftId }` | `{ values, sources, warnings, errors, estimates }` |
| `presets:list` / `presets:save` / `presets:delete` / `presets:export` / `presets:import` | perfil de opciones | perfil / lista / `{ path }` |
| `run:updateLiveSettings` | `{ runId, changes }` (solo claves `editableDuringRun`) | `{ applied, rejected }` |

#### 11.12.8 Criterios de aceptación (`AC-F10-OPT-*`)
- Cada campo de `MigrationOptions` y `AppSettings` se puede ver y modificar desde la UI (test generado desde el catálogo que recorre todos los descriptores en E2E).
- Activar o desactivar cualquier interruptor rápido requiere un solo clic y su efecto se refleja en Revisión y en el plan congelado.
- El valor efectivo y su origen son correctos en todas las combinaciones de herencia (unit + property-based).
- Las opciones no disponibles se explican; las dependencias se respetan; las opciones peligrosas exigen confirmación y quedan auditadas.
- Los cambios en vivo solo aceptan claves `editableDuringRun` (el motor rechaza el resto aunque lleguen por IPC) y quedan trazados.
- Toda la pantalla pasa la auditoría axe y se puede usar solo con teclado.
