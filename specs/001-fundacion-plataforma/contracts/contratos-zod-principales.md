# Contratos principales (Zod): perfil de conexión, plan de migración y transformaciones

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §6.2 (líneas 464–552).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 6.2 Contratos principales (Zod, en `shared/contracts`)

```ts
// EngineId NO es un enum cerrado (sería acoplar el núcleo a motores concretos): es un identificador
// en kebab-case que se valida en tiempo de ejecución contra el DialectRegistry (plugins registrados).
export const EngineId = z.string().regex(/^[a-z][a-z0-9-]{1,31}$/);
export const Environment = z.enum(['development', 'testing', 'staging', 'production']);

// Perfil de conexión: lo que se persiste. NUNCA contiene la contraseña en claro.
export const ConnectionProfile = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(100),
  engine: EngineId,
  environment: Environment.default('production'),        // por defecto el más conservador
  isReplica: z.boolean().default(false),
  // Campos de conexión: su presencia/obligatoriedad la define el descriptor del plugin
  // (manifest.connectionForm), que aporta un esquema Zod adicional por motor.
  host: z.string().trim().max(255).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  database: z.string().trim().min(1).max(1024),           // ruta de archivo en SQLite; service name en Oracle
  username: z.string().max(255).optional(),
  authMethod: z.enum(['password', 'ntlm', 'kerberos', 'none']).default('password'), // el manifest declara cuáles admite cada motor
  secretRef: z.string().optional(),
  savePassword: z.boolean().default(true),
  tls: z.object({
    mode: z.enum(['disable', 'prefer', 'require', 'verify-ca', 'verify-full']).default('verify-full'),
    caPath: z.string().optional(), certPath: z.string().optional(), keyPath: z.string().optional(),
    allowLegacyProtocols: z.boolean().default(false),    // TLS 1.0/1.1 solo por conexión, ver 29.3
  }).prefault({}),
  sshTunnel: z.object({
    host: z.string().min(1), port: z.number().int().min(1).max(65535).default(22),
    username: z.string().min(1), authType: z.enum(['password', 'privateKey']),
    secretRef: z.string().optional(), privateKeyPath: z.string().optional(),
    knownHostFingerprintSha256: z.string().optional(),
  }).optional(),                                          // ausente = sin túnel
  loadLimits: z.object({
    maxConnections: z.number().int().min(1).max(64).default(4),
    maxMbPerSecond: z.number().positive().optional(),
    maxRowsPerSecond: z.number().positive().optional(),
  }).prefault({}),
  extraOptions: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}), // validadas por el plugin
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const TableStrategy = z.enum(['create', 'staging_swap', 'drop_and_create', 'truncate_and_load', 'append', 'upsert']);
export const ColumnTransform = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('trim') }),
  z.object({ kind: z.literal('lowercase') }),
  z.object({ kind: z.literal('uppercase') }),
  z.object({ kind: z.literal('null_if_empty') }),
  z.object({ kind: z.literal('mask'), keepFirst: z.number().int().min(0).max(16).default(0),
             keepLast: z.number().int().min(0).max(16).default(4), maskChar: z.string().length(1).default('*') }),
  z.object({ kind: z.literal('hash_sha256') }),          // HMAC-SHA256 con sal por Run; salida hex en minúsculas
  z.object({ kind: z.literal('constant'), value: z.string().nullable() }),
]);

export const MigrationPlan = z.object({
  planSchemaVersion: z.literal(1),                        // versionado del formato para exportar/importar
  id: z.uuid(),
  name: z.string().trim().min(1).max(200),
  sourceProfileId: z.uuid(),
  targetProfileId: z.uuid(),
  mode: z.enum(['schema_only', 'data_only', 'schema_and_data']),
  tables: z.array(z.object({
    source: z.object({ schema: z.string().nullable(), name: z.string().min(1) }),
    target: z.object({ schema: z.string().nullable(), name: z.string().min(1) }),
    strategy: TableStrategy,
    whereFilter: FilterExpression.optional(),              // AST restringido; SQL libre solo como modo avanzado validado
    columns: z.array(z.object({
      source: z.string().min(1),
      target: z.string().min(1),
      targetNativeType: z.string().min(1),
      transform: ColumnTransform.default({ kind: 'none' }),
      isExcluded: z.boolean().default(false),
    })).min(1),
  })).min(1),
  options: MigrationOptions,                              // Sección 11.6 (único esquema de opciones)
  createdAt: z.iso.datetime(),
}).superRefine(/* origen ≠ destino, nombres destino únicos, al menos una columna no excluida por tabla */);
```

Reglas de las transformaciones:
- Se aplican en el worker, sobre el valor canónico, **antes** del hash en vuelo; por eso la validación L2 compara contra el valor transformado. El reporte indica qué columnas fueron transformadas.
- `mask` y `hash_sha256` solo aplican a texto; sobre otros tipos la validación del plan las rechaza.
- `mask` sobre una cadena más corta que `keepFirst + keepLast` enmascara la cadena completa.
- `hash_sha256` usa HMAC con una sal aleatoria por Run guardada en el `SecretVault` (no en el plan exportado).
- Una transformación que cambia la longitud valida contra la longitud de la columna destino en el preflight.
