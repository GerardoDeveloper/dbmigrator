# Matriz de pruebas de DBMigrator

**Para quién**: quien escribe o revisa pruebas, y quien decide si un motor o un par de motores está cubierto.
**Qué supone**: conocer las técnicas de pruebas de `CLAUDE.md` (sección «Tests») y la diferencia entre unit, contract e integración.
**Para qué**: saber qué prueba cubre cada motor y cada par origen × destino, y qué queda sin cubrir. Un hueco en esta matriz se ve aquí, no en un informe final.

## Inventario generado

Lo que está entre las marcas lo escribe `npm run test:inventory`. No se edita a mano.

<!-- inventario:inicio -->
Generado por `npm run test:inventory` (§16.7); no editar a mano entre las marcas.

Símbolos: 184 · con prueba: 184 · excepciones: 0 · sin prueba: 0

| Símbolo | Declaración | Pruebas que lo referencian |
|---|---|---|
| `auditedRequestOf` | `src/backend/application/policies/AuthorizationRequestCopy.ts:174` | `tests/unit/application/policies/AuthorizationRequestCopy.test.ts` |
| `copyRequest` | `src/backend/application/policies/AuthorizationRequestCopy.ts:157` | `tests/unit/application/policies/AuthorizationRequestCopy.test.ts` |
| `absentFields` | `src/backend/application/policies/OwnFields.ts:50` | `tests/unit/application/policies/OwnFields.test.ts` |
| `freezeOwn` | `src/backend/application/policies/OwnFields.ts:73` | `tests/unit/application/policies/OwnFields.test.ts` |
| `readOwn` | `src/backend/application/policies/OwnFields.ts:23` | `tests/unit/application/policies/OwnFields.test.ts` |
| `evaluateRule` | `src/backend/application/policies/RuleEvaluation.ts:67` | `tests/unit/application/policies/RuleEvaluation.test.ts` |
| `RuleListAuthorizer.authorize` | `src/backend/application/policies/RuleListAuthorizer.ts:103` | `tests/unit/application/policies/RuleListAuthorizer.adversarial.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.logger.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.permit.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.request.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.test.ts` |
| `isEnvironment` | `src/backend/domain/types/Environment.ts:29` | `tests/unit/domain/types/Environment.test.ts` |
| `parseIdentifier` | `src/backend/domain/value-objects/Identifier.ts:87` | `tests/unit/domain/value-objects/Identifier.adversarial.test.ts`<br>`tests/unit/domain/value-objects/Identifier.test.ts`<br>`tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts`<br>`tests/unit/support/test-doubles.test.ts` |
| `createEngineParts` | `src/backend/engine-host/composition-root.ts:123` | `tests/unit/engine-host/composition-root.test.ts` |
| `startEngineHost` | `src/backend/engine-host/composition-root.ts:91` | `tests/unit/engine-host/composition-root.watchdog.test.ts`<br>`tests/unit/main/composition-root.logging.native.test.ts` |
| `parseEngineArgs` | `src/backend/engine-host/engine-args.ts:64` | `tests/unit/engine-host/engine-args.adversarial.test.ts`<br>`tests/unit/engine-host/engine-args.logs-dir.test.ts`<br>`tests/unit/engine-host/engine-args.test.ts` |
| `runEngine` | `src/backend/engine-host/engine.ts:49` | `tests/unit/engine-host/engine.heartbeat-backlog.test.ts`<br>`tests/unit/engine-host/engine.test.ts`<br>`tests/unit/main/core.adversarial.test.ts` |
| `startHeartbeat` | `src/backend/engine-host/heartbeat.ts:31` | `tests/unit/engine-host/heartbeat.test.ts` |
| `systemRepeatingTimer` | `src/backend/engine-host/heartbeat.ts:53` | `tests/unit/engine-host/heartbeat.test.ts` |
| `decodeEngineCommand` | `src/backend/engine-host/protocol.ts:154` | `tests/unit/engine-host/protocol.adversarial.test.ts`<br>`tests/unit/engine-host/protocol.test.ts`<br>`tests/unit/infrastructure/system/FramedJsonChannel.adversarial.test.ts`<br>`tests/unit/main/core.adversarial.test.ts` |
| `decodeEngineEvent` | `src/backend/engine-host/protocol.ts:168` | `tests/unit/engine-host/main.process.test.ts`<br>`tests/unit/engine-host/protocol.adversarial.test.ts`<br>`tests/unit/engine-host/protocol.test.ts` |
| `decodeVersioned` | `src/backend/engine-host/protocol.ts:188` | `tests/unit/engine-host/protocol.framing.test.ts` |
| `versionedEnvelope` | `src/backend/engine-host/protocol.ts:57` | `tests/unit/engine-host/protocol.framing.test.ts` |
| `backupPath` | `src/backend/infrastructure/app-db/appDbBackup.ts:27` | `tests/unit/infrastructure/app-db/appDbBackup.native.test.ts` |
| `discard` | `src/backend/infrastructure/app-db/appDbBackup.ts:92` | `tests/unit/infrastructure/app-db/appDbBackup.native.test.ts` |
| `publishSnapshot` | `src/backend/infrastructure/app-db/appDbBackup.ts:74` | `tests/unit/infrastructure/app-db/appDbBackup.native.test.ts` |
| `sweepOrphanSnapshots` | `src/backend/infrastructure/app-db/appDbBackup.ts:115` | `tests/unit/infrastructure/app-db/instanceLock.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.native.test.ts` |
| `takeSnapshot` | `src/backend/infrastructure/app-db/appDbBackup.ts:52` | `tests/unit/infrastructure/app-db/appDbBackup.native.test.ts`<br>`tests/unit/infrastructure/app-db/openAppDb.concurrentOpen.native.test.ts` |
| `createOwnerOnlyFile` | `src/backend/infrastructure/app-db/appDbFile.ts:34` | `tests/unit/infrastructure/app-db/appDbFile.test.ts` |
| `prepareAppDbFile` | `src/backend/infrastructure/app-db/appDbFile.ts:51` | `tests/unit/infrastructure/app-db/appDbFile.race.test.ts`<br>`tests/unit/infrastructure/app-db/appDbFile.test.ts` |
| `restrictToOwner` | `src/backend/infrastructure/app-db/appDbFile.ts:124` | `tests/unit/infrastructure/app-db/appDbFile.test.ts` |
| `syncToDisk` | `src/backend/infrastructure/app-db/appDbFile.ts:144` | `tests/unit/infrastructure/app-db/appDbFile.test.ts` |
| `latestVersion` | `src/backend/infrastructure/app-db/AppDbMigration.ts:90` | `tests/unit/infrastructure/app-db/AppDbMigration.test.ts` |
| `isLockedByOther` | `src/backend/infrastructure/app-db/AppDbOpenError.ts:123` | `tests/unit/infrastructure/app-db/AppDbOpenError.test.ts` |
| `readFailure` | `src/backend/infrastructure/app-db/AppDbOpenError.ts:79` | `tests/unit/infrastructure/app-db/AppDbOpenError.test.ts` |
| `storageCodeOf` | `src/backend/infrastructure/app-db/AppDbOpenError.ts:41` | `tests/unit/infrastructure/app-db/AppDbOpenError.test.ts` |
| `storageConditionOf` | `src/backend/infrastructure/app-db/AppDbOpenError.ts:137` | `tests/unit/infrastructure/app-db/AppDbOpenError.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.adversarial.native.test.ts` |
| `withStorageCode` | `src/backend/infrastructure/app-db/AppDbOpenError.ts:59` | `tests/unit/infrastructure/app-db/AppDbOpenError.test.ts` |
| `applyMigration` | `src/backend/infrastructure/app-db/applyMigration.ts:43` | `tests/unit/infrastructure/app-db/applyMigration.native.test.ts`<br>`tests/unit/infrastructure/app-db/migrationConnectionState.native.test.ts`<br>`tests/unit/infrastructure/app-db/migrationSession.escape.native.test.ts`<br>`tests/unit/infrastructure/app-db/migrationSession.native.test.ts` |
| `holdAppDb` | `src/backend/infrastructure/app-db/instanceLock.ts:142` | `tests/unit/infrastructure/app-db/holdAppDb.native.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.adversarial.native.test.ts`<br>`tests/unit/main/lifecycle/storage.native.test.ts` |
| `InstanceLock.acquire` | `src/backend/infrastructure/app-db/instanceLock.ts:64` | `tests/unit/infrastructure/app-db/holdAppDb.native.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.native.test.ts`<br>`tests/unit/main/lifecycle/startServices.native.test.ts`<br>`tests/unit/main/lifecycle/startup.adversarial.native.test.ts`<br>`tests/unit/main/lifecycle/startup.native.test.ts`<br>`tests/unit/main/lifecycle/storage.native.test.ts` |
| `InstanceLock.held` | `src/backend/infrastructure/app-db/instanceLock.ts:108` | `tests/unit/infrastructure/app-db/instanceLock.native.test.ts` |
| `InstanceLock.release` | `src/backend/infrastructure/app-db/instanceLock.ts:117` | `tests/unit/infrastructure/app-db/holdAppDb.native.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.native.test.ts`<br>`tests/unit/main/lifecycle/startServices.native.test.ts`<br>`tests/unit/main/lifecycle/startup.adversarial.native.test.ts`<br>`tests/unit/main/lifecycle/startup.native.test.ts`<br>`tests/unit/main/lifecycle/storage.native.test.ts` |
| `restoreConnection` | `src/backend/infrastructure/app-db/migrationConnectionState.ts:34` | `tests/unit/infrastructure/app-db/migrationConnectionState.native.test.ts` |
| `suspendForeignKeys` | `src/backend/infrastructure/app-db/migrationConnectionState.ts:18` | `tests/unit/infrastructure/app-db/migrationConnectionState.native.test.ts` |
| `MigrationSession.close` | `src/backend/infrastructure/app-db/migrationSession.ts:82` | `tests/unit/infrastructure/app-db/migrationSession.native.test.ts` |
| `MigrationSession.failure` | `src/backend/infrastructure/app-db/migrationSession.ts:72` | `tests/unit/infrastructure/app-db/migrationSession.native.test.ts` |
| `isAllowedMigrationStatement` | `src/backend/infrastructure/app-db/migrationStatement.ts:44` | `tests/unit/infrastructure/app-db/migrationStatement.test.ts` |
| `openAppDb` | `src/backend/infrastructure/app-db/openAppDb.ts:71` | `tests/unit/infrastructure/app-db/appDbBackup.native.test.ts`<br>`tests/unit/infrastructure/app-db/applyMigration.native.test.ts`<br>`tests/unit/infrastructure/app-db/instanceLock.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/migrationConnectionState.native.test.ts`<br>`tests/unit/infrastructure/app-db/migrationSession.escape.native.test.ts`<br>`tests/unit/infrastructure/app-db/migrationSession.native.test.ts`<br>`tests/unit/infrastructure/app-db/openAppDb.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/openAppDb.concurrentOpen.native.test.ts`<br>`tests/unit/infrastructure/app-db/openAppDb.crash.native.test.ts`<br>`tests/unit/infrastructure/app-db/openAppDb.fsFaults.native.test.ts`<br>`tests/unit/infrastructure/app-db/openAppDb.killAtFsCall.native.test.ts`<br>`tests/unit/infrastructure/app-db/openAppDb.native.test.ts`<br>`tests/unit/infrastructure/app-db/schemaVersion.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteDraftRepository.adversarial2.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteDraftRepository.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.roundTrip.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteSettingsRepository.native.test.ts`<br>`tests/unit/main/lifecycle/storage.native.test.ts` |
| `createSchemaVersion` | `src/backend/infrastructure/app-db/schemaVersion.ts:79` | `tests/unit/infrastructure/app-db/schemaVersion.native.test.ts` |
| `readSchemaState` | `src/backend/infrastructure/app-db/schemaVersion.ts:27` | `tests/unit/infrastructure/app-db/applyMigration.native.test.ts`<br>`tests/unit/infrastructure/app-db/schemaVersion.native.test.ts` |
| `writeSchemaVersion` | `src/backend/infrastructure/app-db/schemaVersion.ts:99` | `tests/unit/infrastructure/app-db/schemaVersion.native.test.ts` |
| `SqliteDraftRepository.delete` | `src/backend/infrastructure/app-db/SqliteDraftRepository.ts:173` | `tests/unit/infrastructure/app-db/SqliteDraftRepository.adversarial2.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteDraftRepository.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.roundTrip.native.test.ts` |
| `SqliteDraftRepository.get` | `src/backend/infrastructure/app-db/SqliteDraftRepository.ts:118` | `tests/unit/infrastructure/app-db/SqliteDraftRepository.adversarial2.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteDraftRepository.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.roundTrip.native.test.ts` |
| `SqliteDraftRepository.list` | `src/backend/infrastructure/app-db/SqliteDraftRepository.ts:143` | `tests/unit/infrastructure/app-db/SqliteDraftRepository.adversarial2.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteDraftRepository.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.roundTrip.native.test.ts` |
| `SqliteDraftRepository.save` | `src/backend/infrastructure/app-db/SqliteDraftRepository.ts:95` | `tests/unit/infrastructure/app-db/SqliteDraftRepository.adversarial2.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteDraftRepository.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.roundTrip.native.test.ts` |
| `SqliteSettingsRepository.get` | `src/backend/infrastructure/app-db/SqliteSettingsRepository.ts:52` | `tests/unit/infrastructure/app-db/SqliteRepositories.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.roundTrip.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteSettingsRepository.native.test.ts` |
| `SqliteSettingsRepository.set` | `src/backend/infrastructure/app-db/SqliteSettingsRepository.ts:81` | `tests/unit/infrastructure/app-db/SqliteRepositories.adversarial.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteRepositories.roundTrip.native.test.ts`<br>`tests/unit/infrastructure/app-db/SqliteSettingsRepository.native.test.ts` |
| `encodeStoredJson` | `src/backend/infrastructure/app-db/storedJson.ts:20` | `tests/unit/infrastructure/app-db/storedJson.adversarial.test.ts`<br>`tests/unit/infrastructure/app-db/storedJson.test.ts` |
| `sameJson` | `src/backend/infrastructure/app-db/storedJson.ts:45` | `tests/unit/infrastructure/app-db/storedJson.adversarial.test.ts`<br>`tests/unit/infrastructure/app-db/storedJson.test.ts` |
| `isStorableText` | `src/backend/infrastructure/app-db/storedRows.ts:38` | `tests/unit/infrastructure/app-db/storedJson.test.ts` |
| `parseJson` | `src/backend/infrastructure/app-db/storedRows.ts:61` | `tests/unit/infrastructure/app-db/storedRows.test.ts` |
| `storageFailure` | `src/backend/infrastructure/app-db/storedRows.ts:48` | `tests/unit/infrastructure/app-db/storedRows.test.ts` |
| `storedNow` | `src/backend/infrastructure/app-db/storedRows.ts:22` | `tests/unit/infrastructure/app-db/storedJson.test.ts`<br>`tests/unit/infrastructure/app-db/storedRows.test.ts` |
| `createProcessLogging` | `src/backend/infrastructure/logging/createProcessLogging.ts:69` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts`<br>`tests/unit/infrastructure/logging/PinoLogger.adversarial.test.ts` |
| `createRendererLogging` | `src/backend/infrastructure/logging/createProcessLogging.ts:98` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts` |
| `LogFiles.close` | `src/backend/infrastructure/logging/LogFiles.ts:153` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts`<br>`tests/unit/infrastructure/logging/LogFiles.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/LogFiles.test.ts` |
| `LogFiles.closeRun` | `src/backend/infrastructure/logging/LogFiles.ts:142` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts`<br>`tests/unit/infrastructure/logging/LogFiles.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/LogFiles.test.ts` |
| `LogFiles.run` | `src/backend/infrastructure/logging/LogFiles.ts:119` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts`<br>`tests/unit/infrastructure/logging/LogFiles.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/LogFiles.test.ts` |
| `nodeLogFileSystem.mkdir` | `src/backend/infrastructure/logging/LogFileSystem.ts:59` | `tests/unit/infrastructure/logging/LogFileSystem.test.ts` |
| `nodeLogFileSystem.open` | `src/backend/infrastructure/logging/LogFileSystem.ts:80` | `tests/unit/infrastructure/logging/LogFileSystem.test.ts` |
| `copyLogFields` | `src/backend/infrastructure/logging/PinoLogger.ts:152` | `tests/unit/infrastructure/logging/redact.test.ts` |
| `PinoLogger.debug` | `src/backend/infrastructure/logging/PinoLogger.ts:90` | `tests/unit/infrastructure/logging/redact.test.ts` |
| `PinoLogger.error` | `src/backend/infrastructure/logging/PinoLogger.ts:120` | `tests/unit/infrastructure/logging/PinoLogger.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/redact.test.ts` |
| `PinoLogger.info` | `src/backend/infrastructure/logging/PinoLogger.ts:100` | `tests/unit/infrastructure/logging/PinoLogger.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/redact.test.ts` |
| `PinoLogger.warn` | `src/backend/infrastructure/logging/PinoLogger.ts:110` | `tests/unit/infrastructure/logging/redact.test.ts` |
| `PinoLogWriter.write` | `src/backend/infrastructure/logging/PinoLogWriter.ts:106` | `tests/unit/infrastructure/logging/PinoLogWriter.test.ts`<br>`tests/unit/infrastructure/logging/redact.test.ts` |
| `RendererLog.write` | `src/backend/infrastructure/logging/RendererLog.ts:44` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts` |
| `RotatingLogFile.close` | `src/backend/infrastructure/logging/RotatingLogFile.ts:116` | `tests/unit/infrastructure/logging/RotatingLogFile.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/RotatingLogFile.lifecycle.test.ts`<br>`tests/unit/infrastructure/logging/RotatingLogFile.test.ts` |
| `RotatingLogFile.flush` | `src/backend/infrastructure/logging/RotatingLogFile.ts:104` | `tests/unit/infrastructure/logging/RotatingLogFile.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/RotatingLogFile.lifecycle.test.ts`<br>`tests/unit/infrastructure/logging/RotatingLogFile.test.ts` |
| `RotatingLogFile.release` | `src/backend/infrastructure/logging/RotatingLogFile.ts:109` | `tests/unit/infrastructure/logging/RotatingLogFile.lifecycle.test.ts` |
| `RotatingLogFile.write` | `src/backend/infrastructure/logging/RotatingLogFile.ts:91` | `tests/unit/infrastructure/logging/LogFiles.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/RotatingLogFile.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/RotatingLogFile.lifecycle.test.ts`<br>`tests/unit/infrastructure/logging/RotatingLogFile.test.ts` |
| `StderrLogger.debug` | `src/backend/infrastructure/logging/StderrLogger.ts:51` | `tests/unit/infrastructure/logging/StderrLogger.test.ts` |
| `StderrLogger.error` | `src/backend/infrastructure/logging/StderrLogger.ts:78` | `tests/unit/infrastructure/logging/StderrLogger.test.ts` |
| `StderrLogger.info` | `src/backend/infrastructure/logging/StderrLogger.ts:60` | `tests/unit/infrastructure/logging/StderrLogger.test.ts`<br>`tests/unit/main/core-args.adversarial.test.ts` |
| `StderrLogger.warn` | `src/backend/infrastructure/logging/StderrLogger.ts:69` | `tests/unit/infrastructure/logging/StderrLogger.test.ts`<br>`tests/unit/main/core-args.adversarial.test.ts` |
| `TeeLogger.debug` | `src/backend/infrastructure/logging/TeeLogger.ts:33` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts` |
| `TeeLogger.error` | `src/backend/infrastructure/logging/TeeLogger.ts:63` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts` |
| `TeeLogger.info` | `src/backend/infrastructure/logging/TeeLogger.ts:43` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts` |
| `TeeLogger.warn` | `src/backend/infrastructure/logging/TeeLogger.ts:53` | `tests/unit/infrastructure/logging/createProcessLogging.test.ts` |
| `LockedSecretVault.isUnlocked` | `src/backend/infrastructure/secrets/LockedSecretVault.ts:13` | `tests/unit/infrastructure/secrets/LockedSecretVault.test.ts` |
| `LockedSecretVault.lock` | `src/backend/infrastructure/secrets/LockedSecretVault.ts:25` | `tests/unit/infrastructure/secrets/LockedSecretVault.test.ts` |
| `launchChild` | `src/backend/infrastructure/system/ChildProcessLauncher.ts:52` | `tests/unit/infrastructure/system/ChildProcessLauncher.kill.adversarial.test.ts`<br>`tests/unit/infrastructure/system/ChildProcessLauncher.test.ts` |
| `minimalEnv` | `src/backend/infrastructure/system/ChildProcessLauncher.ts:122` | `tests/unit/infrastructure/system/ChildProcessLauncher.test.ts` |
| `FramedJsonChannel.listen` | `src/backend/infrastructure/system/FramedJsonChannel.ts:117` | `tests/unit/infrastructure/system/FramedJsonChannel.adversarial.test.ts`<br>`tests/unit/infrastructure/system/FramedJsonChannel.edges.test.ts`<br>`tests/unit/infrastructure/system/FramedJsonChannel.test.ts` |
| `FramedJsonChannel.send` | `src/backend/infrastructure/system/FramedJsonChannel.ts:159` | `tests/unit/infrastructure/system/FramedJsonChannel.adversarial.test.ts`<br>`tests/unit/infrastructure/system/FramedJsonChannel.edges.test.ts`<br>`tests/unit/infrastructure/system/FramedJsonChannel.test.ts` |
| `checkParent` | `src/backend/infrastructure/system/parent-watchdog.worker.ts:46` | `tests/unit/infrastructure/system/parent-watchdog.worker.test.ts` |
| `parseWatchdogConfig` | `src/backend/infrastructure/system/parent-watchdog.worker.ts:90` | `tests/unit/infrastructure/system/parent-watchdog.worker.adversarial.test.ts`<br>`tests/unit/infrastructure/system/parent-watchdog.worker.test.ts` |
| `watchParent` | `src/backend/infrastructure/system/parent-watchdog.worker.ts:68` | `tests/unit/infrastructure/system/parent-watchdog.worker.adversarial.test.ts`<br>`tests/unit/infrastructure/system/parent-watchdog.worker.test.ts` |
| `startParentWatchdog` | `src/backend/infrastructure/system/ParentWatchdog.ts:40` | `tests/unit/infrastructure/system/ParentWatchdog.test.ts` |
| `claimStdout` | `src/backend/infrastructure/system/StdoutGuard.ts:36` | `tests/unit/infrastructure/system/StdoutGuard.test.ts`<br>`tests/unit/main/core-args.adversarial.test.ts` |
| `SystemClock.now` | `src/backend/infrastructure/system/SystemClock.ts:19` | `tests/unit/infrastructure/system/SystemClock.test.ts` |
| `createSystemIdGenerator` | `src/backend/infrastructure/system/UuidV7IdGenerator.ts:65` | `tests/unit/infrastructure/system/UuidV7IdGenerator.adversarial.test.ts`<br>`tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts` |
| `UuidV7IdGenerator.next` | `src/backend/infrastructure/system/UuidV7IdGenerator.ts:45` | `tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts` |
| `raceAbort` | `src/backend/lib/abort/index.ts:24` | `tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/infrastructure/system/ChildProcessLauncher.kill.adversarial.test.ts`<br>`tests/unit/infrastructure/system/ChildProcessLauncher.test.ts`<br>`tests/unit/lib/abort/abort.test.ts` |
| `sanitizeFileName` | `src/backend/lib/file-name/index.ts:92` | `tests/unit/lib/file-name/file-name.adversarial.test.ts`<br>`tests/unit/lib/file-name/file-name.property.test.ts`<br>`tests/unit/lib/file-name/file-name.scale.test.ts`<br>`tests/unit/lib/file-name/file-name.test.ts` |
| `FrameDecoder.finish` | `src/backend/lib/framing/decoder.ts:100` | `tests/unit/lib/framing/decoder.property.test.ts`<br>`tests/unit/lib/framing/decoder.test.ts`<br>`tests/unit/lib/framing/framing.adversarial.test.ts`<br>`tests/unit/lib/framing/framing.golden.test.ts` |
| `FrameDecoder.next` | `src/backend/lib/framing/decoder.ts:78` | `tests/unit/lib/framing/decoder.property.test.ts`<br>`tests/unit/lib/framing/decoder.scale.test.ts`<br>`tests/unit/lib/framing/decoder.test.ts`<br>`tests/unit/lib/framing/framing.adversarial.test.ts`<br>`tests/unit/lib/framing/framing.golden.test.ts`<br>`tests/unit/lib/framing/writer.test.ts` |
| `FrameDecoder.push` | `src/backend/lib/framing/decoder.ts:54` | `tests/unit/lib/framing/decoder.property.test.ts`<br>`tests/unit/lib/framing/decoder.scale.test.ts`<br>`tests/unit/lib/framing/decoder.test.ts`<br>`tests/unit/lib/framing/framing.adversarial.test.ts`<br>`tests/unit/lib/framing/framing.golden.test.ts`<br>`tests/unit/lib/framing/writer.test.ts` |
| `FrameFormat.header` | `src/backend/lib/framing/format.ts:107` | `tests/unit/infrastructure/system/FramedJsonChannel.adversarial.test.ts`<br>`tests/unit/infrastructure/system/FramedJsonChannel.edges.test.ts`<br>`tests/unit/infrastructure/system/FramedJsonChannel.test.ts`<br>`tests/unit/lib/framing/format.test.ts`<br>`tests/unit/lib/framing/framing.golden.test.ts`<br>`tests/unit/main/core.adversarial.test.ts`<br>`tests/unit/main/index.process.test.ts` |
| `FrameFormat.magicByteMatches` | `src/backend/lib/framing/format.ts:88` | `tests/unit/lib/framing/format.test.ts` |
| `FrameFormat.magicLength` | `src/backend/lib/framing/format.ts:72` | `tests/unit/lib/framing/format.test.ts` |
| `readFrames` | `src/backend/lib/framing/reader.ts:57` | `tests/unit/lib/framing/framing.adversarial.test.ts`<br>`tests/unit/lib/framing/reader.test.ts`<br>`tests/unit/main/composition-root.logging.native.test.ts`<br>`tests/unit/main/composition-root.native.test.ts` |
| `FrameWriter.write` | `src/backend/lib/framing/writer.ts:92` | `tests/unit/lib/framing/framing.adversarial.test.ts`<br>`tests/unit/lib/framing/writer.test.ts`<br>`tests/unit/main/composition-root.logging.native.test.ts`<br>`tests/unit/main/composition-root.native.test.ts` |
| `createRedactor` | `src/backend/lib/redaction/index.ts:45` | `tests/unit/infrastructure/logging/PinoLogger.adversarial.test.ts`<br>`tests/unit/infrastructure/logging/redact.test.ts`<br>`tests/unit/lib/redaction/redaction.test.ts` |
| `isRedactedRecord` | `src/backend/lib/redaction/index.ts:68` | `tests/unit/lib/redaction/redaction.test.ts` |
| `createUuidV7Generator` | `src/backend/lib/uuid/index.ts:66` | `tests/unit/lib/uuid/uuid.test.ts` |
| `createShellChannel` | `src/backend/main/channels.ts:49` | `tests/unit/main/channels.test.ts` |
| `launchEngine` | `src/backend/main/channels.ts:79` | `tests/unit/main/channels.test.ts` |
| `startCore` | `src/backend/main/composition-root.ts:62` | `tests/unit/main/composition-root.logging.native.test.ts`<br>`tests/unit/main/composition-root.native.test.ts`<br>`tests/unit/main/lifecycle/startup.adversarial.native.test.ts` |
| `parseCoreArgs` | `src/backend/main/core-args.ts:74` | `tests/unit/main/channels.test.ts`<br>`tests/unit/main/core-args.adversarial.test.ts`<br>`tests/unit/main/core-args.test.ts`<br>`tests/unit/main/lifecycle/startServices.native.test.ts` |
| `runCore` | `src/backend/main/core.ts:119` | `tests/unit/main/core.adversarial.test.ts`<br>`tests/unit/main/core.concurrency.test.ts`<br>`tests/unit/main/core.stop-engine.adversarial.test.ts`<br>`tests/unit/main/core.stop-engine.test.ts`<br>`tests/unit/main/core.test.ts` |
| `engineNodeOptions` | `src/backend/main/engine-node-options.ts:22` | `tests/unit/main/engine-node-options.test.ts` |
| `buildAppInfo` | `src/backend/main/ipc/controllers/app-info.ts:52` | `tests/unit/main/ipc/controllers/app-info.test.ts`<br>`tests/unit/main/lifecycle/startServices.native.test.ts` |
| `createAppInfoHandler` | `src/backend/main/ipc/controllers/app-info.ts:77` | `tests/unit/main/core.stop-engine.adversarial.test.ts`<br>`tests/unit/main/core.stop-engine.test.ts`<br>`tests/unit/main/core.test.ts`<br>`tests/unit/main/ipc/controllers/app-info.test.ts` |
| `createLogWriteHandler` | `src/backend/main/ipc/controllers/log-write.ts:47` | `tests/unit/main/ipc/controllers/log-write.adversarial.test.ts`<br>`tests/unit/main/ipc/controllers/log-write.test.ts` |
| `declaredPath` | `src/backend/main/ipc/declaredPath.ts:25` | `tests/unit/main/ipc/declaredPath.test.ts` |
| `pathSegments` | `src/backend/main/ipc/declaredPath.ts:48` | `tests/unit/main/ipc/declaredPath.test.ts` |
| `isolateLogger` | `src/backend/main/ipc/isolatedLogger.ts:20` | `tests/unit/main/ipc/isolatedLogger.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts` |
| `createIpcRouter` | `src/backend/main/ipc/router.ts:60` | `tests/unit/main/core.stop-engine.adversarial.test.ts`<br>`tests/unit/main/core.stop-engine.test.ts`<br>`tests/unit/main/core.test.ts`<br>`tests/unit/main/ipc/controllers/log-write.test.ts`<br>`tests/unit/main/ipc/router.adversarial.test.ts`<br>`tests/unit/main/ipc/router.test.ts` |
| `guardHandler` | `src/backend/main/ipc/safeHandler.ts:114` | `tests/unit/main/ipc/safeHandler.test.ts` |
| `ipcFailure` | `src/backend/main/ipc/safeHandler.ts:68` | `tests/unit/main/ipc/router.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts` |
| `safeHandler` | `src/backend/main/ipc/safeHandler.ts:91` | `tests/unit/main/ipc/safeHandler.adversarial.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts` |
| `appDbFailure` | `src/backend/main/lifecycle/startup-failure.ts:44` | `tests/unit/main/lifecycle/startup-failure.test.ts` |
| `holdFailure` | `src/backend/main/lifecycle/startup-failure.ts:73` | `tests/unit/main/lifecycle/startup-failure.test.ts` |
| `lockFailure` | `src/backend/main/lifecycle/startup-failure.ts:59` | `tests/unit/main/lifecycle/startup-failure.test.ts` |
| `startServices` | `src/backend/main/lifecycle/startup.ts:73` | `tests/unit/main/lifecycle/startServices.native.test.ts` |
| `openStorage` | `src/backend/main/lifecycle/storage.ts:55` | `tests/unit/main/lifecycle/storage.native.test.ts` |
| `UndoStack.push` | `src/backend/main/lifecycle/undo-stack.ts:40` | `tests/unit/main/lifecycle/undo-stack.test.ts` |
| `UndoStack.unwind` | `src/backend/main/lifecycle/undo-stack.ts:53` | `tests/unit/main/lifecycle/startServices.native.test.ts`<br>`tests/unit/main/lifecycle/storage.native.test.ts`<br>`tests/unit/main/lifecycle/undo-stack.test.ts` |
| `RequestSlots.settled` | `src/backend/main/request-slots.ts:87` | `tests/unit/main/request-slots.test.ts` |
| `RequestSlots.tryAdmit` | `src/backend/main/request-slots.ts:49` | `tests/unit/main/request-slots.test.ts` |
| `decodeCoreReply` | `src/backend/main/shell-protocol.ts:138` | `tests/unit/main/bundle.adversarial.native.test.ts`<br>`tests/unit/main/bundle.process.native.test.ts`<br>`tests/unit/main/composition-root.native.test.ts`<br>`tests/unit/main/index.process.test.ts`<br>`tests/unit/main/lifecycle/instance.adversarial.process.test.ts`<br>`tests/unit/main/lifecycle/instance.process.test.ts`<br>`tests/unit/main/lifecycle/instance.simultaneous.native.test.ts`<br>`tests/unit/main/lifecycle/termination.process.test.ts`<br>`tests/unit/main/shell-protocol.test.ts`<br>`tests/unit/main/sidecars.process.adversarial.test.ts` |
| `decodeShellCommand` | `src/backend/main/shell-protocol.ts:121` | `tests/unit/main/core.adversarial.test.ts`<br>`tests/unit/main/shell-protocol.test.ts` |
| `isIpcChannel` | `src/backend/shared/contracts/ipc.ts:173` | `tests/unit/shared/contracts/ipc.test.ts` |
| `isIpcErrorCode` | `src/backend/shared/contracts/ipc.ts:160` | `tests/unit/shared/contracts/ipc.test.ts` |
| `err` | `src/backend/shared/result.ts:37` | `tests/unit/main/ipc/safeHandler.adversarial.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts`<br>`tests/unit/shared/result.test.ts` |
| `ok` | `src/backend/shared/result.ts:22` | `tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.permit.test.ts`<br>`tests/unit/main/ipc/router.adversarial.test.ts`<br>`tests/unit/main/ipc/router.test.ts`<br>`tests/unit/main/ipc/safeHandler.adversarial.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts`<br>`tests/unit/shared/result.test.ts` |
| `chartTheme` | `src/frontend/app/charts/chart-theme.ts:20` | `src/frontend/app/charts/chart-theme.spec.ts`<br>`src/frontend/app/charts/charts.adversarial.spec.ts` |
| `preferredColorScheme` | `src/frontend/app/charts/color-scheme.ts:19` | `src/frontend/app/charts/charts.adversarial.spec.ts`<br>`src/frontend/app/charts/color-scheme.spec.ts` |
| `provideCharts` | `src/frontend/app/charts/provide-charts.ts:60` | `src/frontend/app/charts/provide-charts.spec.ts` |
| `AppErrorHandler.handleError` | `src/frontend/app/errors/app-error-handler.ts:78` | `src/frontend/app/errors/app-error-handler.adversarial.spec.ts`<br>`src/frontend/app/errors/app-error-handler.spec.ts` |
| `writeDiagnostic` | `src/frontend/app/errors/app-error-handler.ts:35` | `src/frontend/app/errors/app-error-handler.spec.ts` |
| `showBootFailure` | `src/frontend/app/errors/boot-failure.ts:27` | `src/frontend/app/errors/app-error-handler.adversarial.spec.ts`<br>`src/frontend/app/errors/boot-failure.spec.ts` |
| `describeError` | `src/frontend/app/errors/describe-error.ts:45` | `src/frontend/app/errors/describe-error.adversarial.spec.ts`<br>`src/frontend/app/errors/describe-error.spec.ts` |
| `provideErrorHandling` | `src/frontend/app/errors/provide-error-handling.ts:23` | `src/frontend/app/errors/provide-error-handling.spec.ts` |
| `UnexpectedErrorNotice.dismiss` | `src/frontend/app/errors/unexpected-error-notice.ts:46` | `src/frontend/app/errors/app-error-handler.adversarial.spec.ts`<br>`src/frontend/app/errors/app-error-handler.spec.ts`<br>`src/frontend/app/errors/unexpected-error-notice.spec.ts` |
| `UnexpectedErrorNotice.markRendered` | `src/frontend/app/errors/unexpected-error-notice.ts:32` | `src/frontend/app/errors/app-error-handler.adversarial.spec.ts`<br>`src/frontend/app/errors/app-error-handler.spec.ts`<br>`src/frontend/app/errors/provide-error-handling.spec.ts`<br>`src/frontend/app/errors/unexpected-error-notice.spec.ts` |
| `UnexpectedErrorNotice.rendered` | `src/frontend/app/errors/unexpected-error-notice.ts:25` | `src/frontend/app/errors/unexpected-error-notice.spec.ts` |
| `UnexpectedErrorNotice.show` | `src/frontend/app/errors/unexpected-error-notice.ts:39` | `src/frontend/app/errors/app-error-handler.adversarial.spec.ts`<br>`src/frontend/app/errors/unexpected-error-notice.spec.ts` |
| `CatalogLoader.getTranslation` | `src/frontend/app/i18n/catalog-loader.ts:43` | `src/frontend/app/i18n/catalog-loader.spec.ts` |
| `IcuTranspiler.onLangChanged` | `src/frontend/app/i18n/icu-transpiler.ts:89` | `src/frontend/app/i18n/icu-transpiler.spec.ts` |
| `IcuTranspiler.transpile` | `src/frontend/app/i18n/icu-transpiler.ts:71` | `src/frontend/app/i18n/icu-transpiler.adversarial.spec.ts`<br>`src/frontend/app/i18n/icu-transpiler.spec.ts` |
| `toMessageValues` | `src/frontend/app/i18n/icu-transpiler.ts:19` | `src/frontend/app/i18n/icu-transpiler.spec.ts` |
| `provideI18n` | `src/frontend/app/i18n/provide-i18n.ts:52` | `src/frontend/app/i18n/icu-transpiler.adversarial.spec.ts`<br>`src/frontend/app/i18n/provide-i18n.spec.ts` |
| `ariaKeyShortcuts` | `src/frontend/app/keyboard/key-combo.ts:112` | `src/frontend/app/keyboard/shortcuts.spec.ts` |
| `comboKey` | `src/frontend/app/keyboard/key-combo.ts:59` | `src/frontend/app/keyboard/shortcuts.spec.ts` |
| `eventComboKey` | `src/frontend/app/keyboard/key-combo.ts:73` | `src/frontend/app/keyboard/shortcuts.spec.ts` |
| `indexShortcuts` | `src/frontend/app/keyboard/key-combo.ts:91` | `src/frontend/app/keyboard/shortcuts.spec.ts` |
| `shortcutText` | `src/frontend/app/keyboard/key-combo.ts:126` | `src/frontend/app/keyboard/shortcuts.spec.ts` |
| `KeyboardShortcuts.register` | `src/frontend/app/keyboard/keyboard-shortcuts.ts:113` | `src/frontend/app/keyboard/keyboard-shortcuts.adversarial.spec.ts`<br>`src/frontend/app/keyboard/keyboard-shortcuts.dialog.spec.ts`<br>`src/frontend/app/keyboard/keyboard-shortcuts.spec.ts` |
| `shortcutById` | `src/frontend/app/keyboard/shortcuts.ts:98` | `src/frontend/app/keyboard/shortcuts.spec.ts` |
| `tabShortcutId` | `src/frontend/app/keyboard/shortcuts.ts:64` | `src/frontend/app/keyboard/shortcuts.spec.ts` |
| `applyTheme` | `src/frontend/app/theme.ts:140` | `src/frontend/app/theme.spec.ts` |
| `provideTheme` | `src/frontend/app/theme.ts:156` | `src/frontend/app/theme.spec.ts` |
| `resolveColor` | `src/frontend/app/theme.ts:61` | `src/frontend/app/charts/chart-theme.spec.ts`<br>`src/frontend/app/theme.adversarial.spec.ts`<br>`src/frontend/app/theme.spec.ts` |
| `themeProperties` | `src/frontend/app/theme.ts:113` | `src/frontend/app/theme.adversarial.spec.ts`<br>`src/frontend/app/theme.spec.ts` |
| `toneOf` | `src/frontend/app/theme/palettes.ts:128` | `src/frontend/app/theme.spec.ts` |
| `materialShape` | `src/frontend/app/theme/scales.ts:124` | `src/frontend/app/theme.spec.ts` |
| `materialTypography` | `src/frontend/app/theme/scales.ts:95` | `src/frontend/app/theme.spec.ts` |
| `provideIcons` | `src/frontend/shared-ui/atoms/icon/icon.ts:27` | `src/frontend/shared-ui/atoms/icon/icon.adversarial.spec.ts`<br>`src/frontend/shared-ui/atoms/icon/icon.spec.ts` |
| `moveTarget` | `src/frontend/shared-ui/organisms/tabs/tab-order.ts:48` | `src/frontend/shared-ui/organisms/tabs/tab-order.spec.ts` |
| `nextEnabled` | `src/frontend/shared-ui/organisms/tabs/tab-order.ts:29` | `src/frontend/shared-ui/organisms/tabs/tab-order.spec.ts` |
| `Tabs.activateNext` | `src/frontend/shared-ui/organisms/tabs/tabs.ts:177` | `src/frontend/shared-ui/organisms/tabs/tabs.adversarial.spec.ts`<br>`src/frontend/shared-ui/organisms/tabs/tabs.spec.ts` |
| `Tabs.activateNumber` | `src/frontend/shared-ui/organisms/tabs/tabs.ts:162` | `src/frontend/shared-ui/organisms/tabs/tabs.adversarial.spec.ts`<br>`src/frontend/shared-ui/organisms/tabs/tabs.spec.ts` |
| `Tabs.activatePrevious` | `src/frontend/shared-ui/organisms/tabs/tabs.ts:187` | `src/frontend/shared-ui/organisms/tabs/tabs.adversarial.spec.ts`<br>`src/frontend/shared-ui/organisms/tabs/tabs.spec.ts` |
| `Tabs.containsFocus` | `src/frontend/shared-ui/organisms/tabs/tabs.ts:197` | `src/frontend/shared-ui/organisms/tabs/tabs.spec.ts` |
| `AppShell.focusContent` | `src/frontend/shared-ui/templates/app-shell/app-shell.ts:187` | `src/frontend/shared-ui/templates/app-shell/app-shell.adversarial.spec.ts`<br>`src/frontend/shared-ui/templates/app-shell/app-shell.spec.ts` |
<!-- inventario:fin -->

## Matriz por motor

Vacía. Una fila por motor con la versión mínima y máxima probadas. 004 T015 agrega su fila.

## Pares origen × destino

Vacía. 001 T052 completa la matriz sin huecos y 001 T055 lista cada par con su resultado.
