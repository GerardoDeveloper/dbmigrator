# Matriz de pruebas de DBMigrator

**Para quién**: quien escribe o revisa pruebas, y quien decide si un motor o un par de motores está cubierto.
**Qué supone**: conocer las técnicas de pruebas de `CLAUDE.md` (sección «Tests») y la diferencia entre unit, contract e integración.
**Para qué**: saber qué prueba cubre cada motor y cada par origen × destino, y qué queda sin cubrir. Un hueco en esta matriz se ve aquí, no en un informe final.

## Inventario generado

Lo que está entre las marcas lo escribe `npm run test:inventory`. No se edita a mano.

<!-- inventario:inicio -->
Generado por `npm run test:inventory` (§16.7); no editar a mano entre las marcas.

Símbolos: 28 · con prueba: 28 · excepciones: 0 · sin prueba: 0

| Símbolo | Declaración | Pruebas que lo referencian |
|---|---|---|
| `auditedRequestOf` | `src/backend/application/policies/AuthorizationRequestCopy.ts:129` | `tests/unit/application/policies/AuthorizationRequestCopy.test.ts` |
| `copyRequest` | `src/backend/application/policies/AuthorizationRequestCopy.ts:118` | `tests/unit/application/policies/AuthorizationRequestCopy.test.ts` |
| `absentFields` | `src/backend/application/policies/OwnFields.ts:37` | `tests/unit/application/policies/OwnFields.test.ts` |
| `freezeOwn` | `src/backend/application/policies/OwnFields.ts:51` | `tests/unit/application/policies/OwnFields.test.ts` |
| `readOwn` | `src/backend/application/policies/OwnFields.ts:16` | `tests/unit/application/policies/OwnFields.test.ts` |
| `evaluateRule` | `src/backend/application/policies/RuleEvaluation.ts:47` | `tests/unit/application/policies/RuleEvaluation.test.ts` |
| `RuleListAuthorizer.authorize` | `src/backend/application/policies/RuleListAuthorizer.ts:101` | `tests/unit/application/policies/RuleListAuthorizer.adversarial.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.logger.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.permit.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.request.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.test.ts` |
| `isEnvironment` | `src/backend/domain/types/Environment.ts:23` | `tests/unit/domain/types/Environment.test.ts` |
| `parseIdentifier` | `src/backend/domain/value-objects/Identifier.ts:80` | `tests/unit/domain/value-objects/Identifier.adversarial.test.ts`<br>`tests/unit/domain/value-objects/Identifier.test.ts`<br>`tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts`<br>`tests/unit/support/test-doubles.test.ts` |
| `SystemClock.now` | `src/backend/infrastructure/system/SystemClock.ts:19` | `tests/unit/infrastructure/system/SystemClock.test.ts` |
| `createSystemIdGenerator` | `src/backend/infrastructure/system/UuidV7IdGenerator.ts:65` | `tests/unit/infrastructure/system/UuidV7IdGenerator.adversarial.test.ts`<br>`tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts` |
| `UuidV7IdGenerator.next` | `src/backend/infrastructure/system/UuidV7IdGenerator.ts:45` | `tests/unit/infrastructure/system/UuidV7IdGenerator.test.ts` |
| `raceAbort` | `src/backend/lib/abort/index.ts:13` | `tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/lib/abort/abort.test.ts` |
| `createUuidV7Generator` | `src/backend/lib/uuid/index.ts:66` | `tests/unit/lib/uuid/uuid.test.ts` |
| `err` | `src/backend/shared/result.ts:37` | `tests/unit/shared/result.test.ts` |
| `ok` | `src/backend/shared/result.ts:22` | `tests/unit/application/policies/RuleListAuthorizer.permit.adversarial.test.ts`<br>`tests/unit/application/policies/RuleListAuthorizer.permit.test.ts`<br>`tests/unit/shared/result.test.ts` |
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
<!-- inventario:fin -->

## Matriz por motor

Vacía. Una fila por motor con la versión mínima y máxima probadas. 004 T015 agrega su fila.

## Pares origen × destino

Vacía. 001 T052 completa la matriz sin huecos y 001 T055 lista cada par con su resultado.
