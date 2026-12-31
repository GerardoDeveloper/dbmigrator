// OnPush en todo componente (015 FR-041, SC-011, T032 (b)): el equivalente de la regla
// `prefer-on-push-component-change-detection` de angular-eslint, en selectores de `no-restricted-syntax`. Es propia
// porque la de angular-eslint 22.9.0 deja pasar un `@Component` sin `changeDetection`, uno con las opciones en una
// variable y uno con un spread. En Angular 22 OnPush es el valor por defecto y la alternativa se llama `Eager`
// (`Default` queda como alias obsoleto); igual se exige escribirlo, para que un cambio del valor por defecto o un
// `Eager` no pasen callados y para que la revisión lo vea en el decorador.

import type { RestrictedSyntax } from './restricted-syntax.ts';

const RULE = 'prefer-on-push-component-change-detection';
const CORE = "ImportDeclaration[source.value='@angular/core']";
// La propiedad que cumple: `changeDetection: ChangeDetectionStrategy.OnPush`, con clave escrita (no computada).
const ON_PUSH_PROPERTY =
  "Property[computed=false][key.name='changeDetection'][value.type='MemberExpression']" +
  "[value.object.name='ChangeDetectionStrategy'][value.property.name='OnPush']";

/**
 * Selectores que hacen cumplir OnPush en los decoradores `@Component` de Angular.
 *
 * Qué se marca: un `@Component(…)` cuyo argumento no es un objeto literal con
 * `changeDetection: ChangeDetectionStrategy.OnPush` (falta, es `Eager` o `Default`, o llega en una variable o un
 * spread); y los alias de `Component` o `ChangeDetectionStrategy` o el import de todo `@angular/core`, que dejarían
 * pasar un componente sin que el selector lo reconozca.
 *
 * Límites: se juzga por la forma, sin tipos. Un decorador reexportado por otro módulo con otro nombre no se ve, y
 * tampoco un spread escrito después de `changeDetection`, que puede pisarlo.
 */
export const ON_PUSH: readonly RestrictedSyntax[] = [
  {
    // Cada «>» va en su propio :has: esquery 1.7 no casa un :has relativo con dos pasos («:has(> A > B)»).
    selector: `Decorator > CallExpression[callee.name='Component']:not(:has(> ObjectExpression:has(> ${ON_PUSH_PROPERTY})))`,
    message: `[${RULE}] Todo componente declara changeDetection: ChangeDetectionStrategy.OnPush (015 FR-041).`,
  },
  ...['Component', 'ChangeDetectionStrategy'].map((name) => ({
    selector: `${CORE} > ImportSpecifier[imported.name='${name}'][local.name!='${name}']`,
    message: `[${RULE}] Importá ${name} sin alias: con otro nombre, el control de OnPush no lo ve.`,
  })),
  {
    selector: `${CORE} > ImportNamespaceSpecifier`,
    message: `[${RULE}] Importá de @angular/core por nombre: con «* as», el control de OnPush no ve los componentes.`,
  },
];
