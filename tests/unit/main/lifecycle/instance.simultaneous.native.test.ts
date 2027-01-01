// Dos core que arrancan a la vez sobre la misma carpeta de datos (001 T041 y T043, historia 6 escenario 1), como
// procesos reales y varias veces seguidas: la primera vez (sin App DB, con la migración pendiente), con una App DB vieja
// con datos (migración pendiente y copia) y con la App DB al día. Exactamente uno queda atendiendo; el otro sale con 2
// y un StartupFailed `already_running`; la base queda en la última versión, sana, con sus datos y sin temporales.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { FOUNDATION_MIGRATIONS } from '@infrastructure/app-db/migrations/foundation';
import { openAppDb } from '@infrastructure/app-db/openAppDb';
import { APP_DB_FILE_NAME } from '@main/lifecycle/startup';
import { decodeCoreReply } from '@main/shell-protocol';

import { raw } from '../../infrastructure/app-db/app-db-fixtures.ts';
import { CORE_ENTRY, coreArgs, ENGINE_ENTRY, freshDataDir, Sidecar } from '../../../support/sidecar-process.ts';

// Rondas por escenario: cada una es un arranque simultáneo nuevo. Con el choque al azar, varias rondas recorren
// distintos intercalados (los dos en la apertura, uno migrando mientras el otro copia, los dos tomando la base).
const ROUNDS = 6;
// Tope de la prueba entera: solo corta un cuelgue (cada ronda lanza cuatro procesos Node).
const SCENARIO_TIMEOUT_MS = 180_000;

const running: Sidecar[] = [];

afterEach(() => {
  for (const sidecar of running.splice(0)) sidecar.kill();
});

const envelope = (type: string, payload: unknown) => ({
  protocolVersion: 1,
  messageId: crypto.randomUUID(),
  type,
  payload,
});

// Qué contestó un core al primer pedido: `serving` si atiende, o el StartupFailed que mandó.
async function firstAnswer(sidecar: Sidecar): Promise<string> {
  await sidecar.send(envelope('Request', { channel: 'app:getInfo', request: {} }));
  const reply = decodeCoreReply(await sidecar.nextMessage());
  if (!reply.ok) return `invalid ${reply.error.code}`;
  if (reply.value.type === 'Response') return reply.value.payload.result.ok ? 'serving' : 'error response';
  return `failed ${JSON.stringify(reply.value.payload)}`;
}

// Un arranque simultáneo: los dos core salen a la vez y cada uno recibe enseguida un pedido.
async function simultaneousStart(dir: string): Promise<string> {
  const cores = [0, 1].map(() => new Sidecar(CORE_ENTRY, coreArgs(ENGINE_ENTRY, dir)));
  running.push(...cores);
  const answers = await Promise.all(cores.map(firstAnswer));
  const exits: string[] = [];
  for (const [index, core] of cores.entries()) {
    if (answers[index] === 'serving') await core.send(envelope('Shutdown', {}));
    const exit = await core.waitExit();
    exits.push(`${answers[index] ?? ''} -> ${String(exit.code)}`);
  }
  return exits.sort().join(' | ');
}

// App DB como la deja una app vieja: versión 0 y una tabla con datos del usuario.
function oldAppDb(dir: string): void {
  const db = raw(join(dir, APP_DB_FILE_NAME));
  db.exec('CREATE TABLE schema_version (version INTEGER NOT NULL); INSERT INTO schema_version VALUES (0);');
  db.exec("CREATE TABLE user_data (x TEXT); INSERT INTO user_data VALUES ('kept');");
  db.close();
}

// Cómo quedó la carpeta: versión, integridad, datos del usuario (si había) y temporales de copia.
function folderState(dir: string, withUserData: boolean): Record<string, unknown> {
  const db = raw(join(dir, APP_DB_FILE_NAME), true);
  try {
    return {
      version: db.prepare('SELECT version FROM schema_version').pluck().all(),
      integrity: db.pragma('integrity_check', { simple: true }),
      userData: withUserData ? db.prepare('SELECT x FROM user_data').pluck().all() : ['kept'],
      temporaries: readdirSync(dir).filter((name) => name.includes('.tmp-')),
    };
  } finally {
    db.close();
  }
}

const ONE_STAYS = 'failed {"code":"already_running"} -> 2 | serving -> 0';
const HEALTHY = { version: [1], integrity: 'ok', userData: ['kept'], temporaries: [] };

describe('two core started at the same time on the same data folder', () => {
  it(
    'the first time, without an App DB: one stays, the other says already_running',
    async () => {
      const outcomes: string[] = [];
      const states: Record<string, unknown>[] = [];
      for (let round = 0; round < ROUNDS; round += 1) {
        const dir = freshDataDir();
        outcomes.push(await simultaneousStart(dir));
        states.push(folderState(dir, false));
      }

      expect(outcomes).toEqual(Array.from({ length: ROUNDS }, () => ONE_STAYS));
      expect(states).toEqual(Array.from({ length: ROUNDS }, () => HEALTHY));
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'with an old App DB to migrate and back up: one stays, and the data and the copy survive',
    async () => {
      const outcomes: string[] = [];
      const states: Record<string, unknown>[] = [];
      for (let round = 0; round < ROUNDS; round += 1) {
        const dir = freshDataDir();
        oldAppDb(dir);
        outcomes.push(await simultaneousStart(dir));
        states.push({ ...folderState(dir, true), backup: readdirSync(dir).includes(`${APP_DB_FILE_NAME}.bak-0`) });
      }

      expect(outcomes).toEqual(Array.from({ length: ROUNDS }, () => ONE_STAYS));
      expect(states).toEqual(Array.from({ length: ROUNDS }, () => ({ ...HEALTHY, backup: true })));
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'with an App DB already up to date: one stays, the other says already_running',
    async () => {
      const outcomes: string[] = [];
      const dir = freshDataDir();
      const migrated = openAppDb({ path: join(dir, APP_DB_FILE_NAME), migrations: FOUNDATION_MIGRATIONS });
      if (!migrated.ok) throw new Error(migrated.error.code);
      migrated.value.connection.close();
      for (let round = 0; round < ROUNDS; round += 1) outcomes.push(await simultaneousStart(dir));

      expect(outcomes).toEqual(Array.from({ length: ROUNDS }, () => ONE_STAYS));
      expect(folderState(dir, false)).toEqual(HEALTHY);
    },
    SCENARIO_TIMEOUT_MS,
  );
});
