# Matriz de pruebas de DBMigrator

**Para quién**: quien escribe o revisa pruebas, y quien decide si un motor o un par de motores está cubierto.
**Qué supone**: conocer las técnicas de pruebas de `CLAUDE.md` (sección «Tests») y la diferencia entre unit, contract e integración.
**Para qué**: saber qué prueba cubre cada motor y cada par origen × destino, y qué queda sin cubrir. Un hueco en esta matriz se ve aquí, no en un informe final.

## Inventario generado

Lo que está entre las marcas lo escribe `npm run test:inventory`. No se edita a mano.

<!-- inventario:inicio -->
Generado por `npm run test:inventory` (§16.7); no editar a mano entre las marcas.

Símbolos: 79 · con prueba: 79 · excepciones: 0 · sin prueba: 0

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
| `parseIdentifier` | `src/backend/domain/value-objects/Identifier.ts:80` | `tests/unit/domain/value-objects/Identifier.adversarial.test.ts`<br>`tests/unit/domain/value-objects/Identifier.test.ts`<br>`tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts`<br>`tests/unit/support/test-doubles.test.ts` |
| `createEngineParts` | `src/backend/engine-host/composition-root.ts:30` | `tests/unit/engine-host/composition-root.test.ts` |
| `runEngine` | `src/backend/engine-host/engine.ts:29` | `tests/unit/engine-host/engine.test.ts` |
| `startHeartbeat` | `src/backend/engine-host/heartbeat.ts:16` | `tests/unit/engine-host/heartbeat.test.ts` |
| `systemRepeatingTimer` | `src/backend/engine-host/heartbeat.ts:26` | `tests/unit/engine-host/heartbeat.test.ts` |
| `decodeEngineCommand` | `src/backend/engine-host/protocol.ts:121` | `tests/unit/engine-host/protocol.adversarial.test.ts`<br>`tests/unit/engine-host/protocol.test.ts` |
| `decodeEngineEvent` | `src/backend/engine-host/protocol.ts:135` | `tests/unit/engine-host/main.process.test.ts`<br>`tests/unit/engine-host/protocol.adversarial.test.ts`<br>`tests/unit/engine-host/protocol.test.ts` |
| `decodeVersioned` | `src/backend/engine-host/protocol.ts:154` | `tests/unit/engine-host/protocol.framing.test.ts` |
| `versionedEnvelope` | `src/backend/engine-host/protocol.ts:33` | `tests/unit/engine-host/protocol.framing.test.ts` |
| `StderrLogger.debug` | `src/backend/infrastructure/logging/StderrLogger.ts:27` | `tests/unit/infrastructure/logging/StderrLogger.test.ts` |
| `StderrLogger.error` | `src/backend/infrastructure/logging/StderrLogger.ts:39` | `tests/unit/infrastructure/logging/StderrLogger.test.ts` |
| `StderrLogger.info` | `src/backend/infrastructure/logging/StderrLogger.ts:31` | `tests/unit/infrastructure/logging/StderrLogger.test.ts` |
| `StderrLogger.warn` | `src/backend/infrastructure/logging/StderrLogger.ts:35` | `tests/unit/infrastructure/logging/StderrLogger.test.ts` |
| `launchChild` | `src/backend/infrastructure/system/ChildProcessLauncher.ts:28` | `tests/unit/infrastructure/system/ChildProcessLauncher.test.ts` |
| `minimalEnv` | `src/backend/infrastructure/system/ChildProcessLauncher.ts:50` | `tests/unit/infrastructure/system/ChildProcessLauncher.test.ts` |
| `FramedJsonChannel.listen` | `src/backend/infrastructure/system/FramedJsonChannel.ts:57` | `tests/unit/infrastructure/system/FramedJsonChannel.test.ts` |
| `FramedJsonChannel.send` | `src/backend/infrastructure/system/FramedJsonChannel.ts:73` | `tests/unit/infrastructure/system/FramedJsonChannel.test.ts` |
| `claimStdout` | `src/backend/infrastructure/system/StdoutGuard.ts:20` | `tests/unit/infrastructure/system/StdoutGuard.test.ts` |
| `SystemClock.now` | `src/backend/infrastructure/system/SystemClock.ts:19` | `tests/unit/infrastructure/system/SystemClock.test.ts` |
| `createSystemIdGenerator` | `src/backend/infrastructure/system/UuidV7IdGenerator.ts:65` | `tests/unit/infrastructure/system/UuidV7IdGenerator.adversarial.test.ts`<br>`tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts` |
| `UuidV7IdGenerator.next` | `src/backend/infrastructure/system/UuidV7IdGenerator.ts:45` | `tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts` |
| `raceAbort` | `src/backend/lib/abort/index.ts:24` | `tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/infrastructure/system/ChildProcessLauncher.test.ts`<br>`tests/unit/lib/abort/abort.test.ts` |
| `FrameDecoder.finish` | `src/backend/lib/framing/decoder.ts:49` | `tests/unit/lib/framing/decoder.property.test.ts`<br>`tests/unit/lib/framing/decoder.test.ts` |
| `FrameDecoder.next` | `src/backend/lib/framing/decoder.ts:39` | `tests/unit/lib/framing/decoder.property.test.ts`<br>`tests/unit/lib/framing/decoder.scale.test.ts`<br>`tests/unit/lib/framing/decoder.test.ts`<br>`tests/unit/lib/framing/writer.test.ts` |
| `FrameDecoder.push` | `src/backend/lib/framing/decoder.ts:31` | `tests/unit/lib/framing/decoder.property.test.ts`<br>`tests/unit/lib/framing/decoder.scale.test.ts`<br>`tests/unit/lib/framing/decoder.test.ts`<br>`tests/unit/lib/framing/writer.test.ts` |
| `FrameFormat.header` | `src/backend/lib/framing/format.ts:60` | `tests/unit/infrastructure/system/FramedJsonChannel.test.ts`<br>`tests/unit/lib/framing/format.test.ts` |
| `FrameFormat.magicByteMatches` | `src/backend/lib/framing/format.ts:56` | `tests/unit/lib/framing/format.test.ts` |
| `FrameFormat.magicLength` | `src/backend/lib/framing/format.ts:52` | `tests/unit/lib/framing/format.test.ts` |
| `readFrames` | `src/backend/lib/framing/reader.ts:23` | `tests/unit/lib/framing/reader.test.ts`<br>`tests/unit/main/composition-root.test.ts` |
| `FrameWriter.write` | `src/backend/lib/framing/writer.ts:39` | `tests/unit/lib/framing/writer.test.ts`<br>`tests/unit/main/composition-root.test.ts` |
| `createUuidV7Generator` | `src/backend/lib/uuid/index.ts:66` | `tests/unit/lib/uuid/uuid.test.ts` |
| `startCore` | `src/backend/main/composition-root.ts:49` | `tests/unit/main/composition-root.test.ts` |
| `parseCoreArgs` | `src/backend/main/core-args.ts:42` | `tests/unit/main/core-args.test.ts` |
| `runCore` | `src/backend/main/core.ts:40` | `tests/unit/main/core.test.ts` |
| `buildAppInfo` | `src/backend/main/ipc/controllers/app-info.ts:38` | `tests/unit/main/ipc/controllers/app-info.test.ts` |
| `createAppInfoHandler` | `src/backend/main/ipc/controllers/app-info.ts:52` | `tests/unit/main/core.test.ts`<br>`tests/unit/main/ipc/controllers/app-info.test.ts` |
| `declaredPath` | `src/backend/main/ipc/declaredPath.ts:25` | `tests/unit/main/ipc/declaredPath.test.ts` |
| `pathSegments` | `src/backend/main/ipc/declaredPath.ts:48` | `tests/unit/main/ipc/declaredPath.test.ts` |
| `isolateLogger` | `src/backend/main/ipc/isolatedLogger.ts:20` | `tests/unit/main/ipc/isolatedLogger.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts` |
| `createIpcRouter` | `src/backend/main/ipc/router.ts:60` | `tests/unit/main/core.test.ts`<br>`tests/unit/main/ipc/router.adversarial.test.ts`<br>`tests/unit/main/ipc/router.test.ts` |
| `guardHandler` | `src/backend/main/ipc/safeHandler.ts:114` | `tests/unit/main/ipc/safeHandler.test.ts` |
| `ipcFailure` | `src/backend/main/ipc/safeHandler.ts:68` | `tests/unit/main/ipc/router.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts` |
| `safeHandler` | `src/backend/main/ipc/safeHandler.ts:91` | `tests/unit/main/ipc/safeHandler.adversarial.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts` |
| `decodeCoreReply` | `src/backend/main/shell-protocol.ts:63` | `tests/unit/main/composition-root.test.ts`<br>`tests/unit/main/index.process.test.ts`<br>`tests/unit/main/shell-protocol.test.ts` |
| `decodeShellCommand` | `src/backend/main/shell-protocol.ts:59` | `tests/unit/main/shell-protocol.test.ts` |
| `isIpcChannel` | `src/backend/shared/contracts/ipc.ts:142` | `tests/unit/shared/contracts/ipc.test.ts` |
| `isIpcErrorCode` | `src/backend/shared/contracts/ipc.ts:129` | `tests/unit/shared/contracts/ipc.test.ts` |
| `err` | `src/backend/shared/result.ts:37` | `tests/unit/main/ipc/safeHandler.adversarial.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts`<br>`tests/unit/shared/result.test.ts` |
| `ok` | `src/backend/shared/result.ts:22` | `tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.permit.test.ts`<br>`tests/unit/main/ipc/router.adversarial.test.ts`<br>`tests/unit/main/ipc/router.test.ts`<br>`tests/unit/main/ipc/safeHandler.adversarial.test.ts`<br>`tests/unit/main/ipc/safeHandler.test.ts`<br>`tests/unit/shared/result.test.ts` |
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
| `applyTheme` | `src/frontend/app/theme.ts:140` | `src/frontend/app/theme.spec.ts` |
| `provideTheme` | `src/frontend/app/theme.ts:156` | `src/frontend/app/theme.spec.ts` |
| `resolveColor` | `src/frontend/app/theme.ts:61` | `src/frontend/app/theme.adversarial.spec.ts`<br>`src/frontend/app/theme.spec.ts` |
| `themeProperties` | `src/frontend/app/theme.ts:113` | `src/frontend/app/theme.adversarial.spec.ts`<br>`src/frontend/app/theme.spec.ts` |
| `toneOf` | `src/frontend/app/theme/palettes.ts:128` | `src/frontend/app/theme.spec.ts` |
| `materialShape` | `src/frontend/app/theme/scales.ts:124` | `src/frontend/app/theme.spec.ts` |
| `materialTypography` | `src/frontend/app/theme/scales.ts:95` | `src/frontend/app/theme.spec.ts` |
| `AppShell.focusContent` | `src/frontend/shared-ui/templates/app-shell/app-shell.ts:187` | `src/frontend/shared-ui/templates/app-shell/app-shell.adversarial.spec.ts`<br>`src/frontend/shared-ui/templates/app-shell/app-shell.spec.ts` |
<!-- inventario:fin -->

## Matriz por motor

Vacía. Una fila por motor con la versión mínima y máxima probadas. 004 T015 agrega su fila.

## Pares origen × destino

Vacía. 001 T052 completa la matriz sin huecos y 001 T055 lista cada par con su resultado.
