// Estados del Run (001 data-model.md §6.3, NC-007.1): fuente única. La máquina de estados (007 T001), el catálogo
// `run_status` del TraceStore y la UI importan estas constantes; prohibido redefinir estados en otro lugar.
// Los tres estados de la feature 016 (`scheduled`, `missed`, `SCHEDULE_INVALIDATED`, 016 FR-017) los suma 016 T032.

/**
 * Los 22 estados del Run, en el orden de §6.3.
 */
export const RUN_STATUSES = [
  'draft',
  'validated',
  'confirmed',
  'preflight',
  'ready_to_run',
  'running',
  'throttled',
  'paused',
  'cancelling',
  'cancelled',
  'validating',
  'completed',
  'completed_with_warnings',
  'failed',
  'commit_uncertain',
  'recovery_required',
  'resuming',
  'rollback_pending',
  'rolling_back',
  'rolled_back',
  'rollback_failed',
  'manual_intervention_required',
] as const;

/**
 * Un estado del Run.
 */
export type RunStatus = (typeof RUN_STATUSES)[number];

/**
 * Estados terminales: «sin trabajo en curso»; de ellos solo se sale por un comando explícito del usuario (NC-007.1).
 */
export const TERMINAL_STATUSES: ReadonlySet<RunStatus> = new Set<RunStatus>([
  'cancelled',
  'completed',
  'completed_with_warnings',
  'failed',
  'rolled_back',
  'rollback_failed',
  'manual_intervention_required',
]);
