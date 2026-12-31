// Ruta anterior de la espera cancelable, que ahora es el módulo genérico `@lib/abort` (015 FR-042). Queda solo como
// reexportación para la prueba adversarial de RuleListAuthorizer que la importa por esta ruta; el código del producto
// importa `@lib/abort`.
export { raceAbort } from '@lib/abort';
