// Privacidad del usuario en TS y JS (015 T026, FR-035): un literal con un email que va a un User-Agent, a una cabecera
// HTTP o a una URL. Se mira el árbol, no el texto: el literal cuenta si su propio texto nombra el User-Agent o trae una
// URL con el email, o si su valor llega (por paréntesis, `as`, `+`, objetos, listas y `encodeURIComponent`) a una
// propiedad `headers`, `params` o `userAgent`, a una variable de URL o de User-Agent, o a un argumento de `fetch`,
// `new Headers`, `new URL`, `setHeader` o `headers.set`. Es un control contra descuidos: no sigue valores entre funciones ni variables.
import ts from 'typescript';

import { emailInUrl, hasEmail, mentionsUserAgent } from './emails.ts';
import { memberName, withoutParentheses } from './member-chain.ts';

// Nodos por los que el valor del literal sube sin dejar de ser el mismo dato.
const PASS_THROUGH: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.ParenthesizedExpression,
  ts.SyntaxKind.AsExpression,
  ts.SyntaxKind.SatisfiesExpression,
  ts.SyntaxKind.NonNullExpression,
  ts.SyntaxKind.TypeAssertionExpression,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.ArrayLiteralExpression,
  ts.SyntaxKind.ObjectLiteralExpression,
  ts.SyntaxKind.SpreadElement,
  ts.SyntaxKind.SpreadAssignment,
  ts.SyntaxKind.TemplateSpan,
  ts.SyntaxKind.TemplateExpression,
  ts.SyntaxKind.PropertyAssignment,
]);
// Operadores binarios que arman el mismo dato con otro: concatenación y valores por defecto.
const JOINING: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.BarBarToken,
]);
// Propiedades y destinos de asignación que son cabeceras o User-Agent («user-agent», «userAgent», «headers»).
// «params» es la consulta de la URL en HttpClient de Angular y en axios.
const HEADER_NAMES: ReadonlySet<string> = new Set(['useragent', 'headers', 'header', 'params']);
// Variables cuyo valor es un User-Agent, cabeceras o una URL de una petición.
const REQUEST_VARIABLE = /(?:user[\W_]?agent|headers?|url|uri|endpoint)$/iu;
// Receptores de `set`/`append` que arman una petición: cabeceras y parámetros de consulta.
const REQUEST_RECEIVER = /(?:headers|searchparams|params)$/iu;
// Constructores y funciones que reciben cabeceras o la URL de una petición.
const REQUEST_CONSTRUCTORS: ReadonlySet<string> = new Set([
  'Headers',
  'HttpHeaders',
  'HttpParams',
  'URL',
  'URLSearchParams',
  'Request',
]);
const REQUEST_FUNCTIONS: ReadonlySet<string> = new Set(['fetch', 'setHeader', 'setRequestHeader', 'appendHeader']);
const RECEIVER_METHODS: ReadonlySet<string> = new Set(['set', 'append']);
// Funciones que codifican el dato sin cambiarlo: el email sigue viajando en la URL.
const ENCODERS: ReadonlySet<string> = new Set(['encodeURIComponent', 'encodeURI', 'String']);
// Lo que ocupa una sustitución de una plantilla: no corta una URL (no es espacio ni comilla) y sí corta un email (no es
// carácter de parte local ni de dominio), así «https://x/\${id}?c=…» sigue siendo una URL con su consulta.
const SUBSTITUTION = '\u0000';
// Un enlace «mailto:» abre el cliente de correo del usuario: no es una petición a un servicio.
const MAILTO = /^\s*mailto:/iu;

/**
 * Devuelve el texto ya decodificado de un literal de texto o de una plantilla, o `undefined` si el nodo no es uno.
 *
 * @param node - Nodo del árbol.
 * @returns El texto; en una plantilla con sustituciones, sus partes fijas unidas por SUBSTITUTION.
 */
function literalText(node: ts.Node): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (!ts.isTemplateExpression(node)) {
    return undefined;
  }
  return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(SUBSTITUTION);
}

/**
 * Normaliza un nombre de propiedad para compararlo con `HEADER_NAMES`: minúsculas, sin guiones ni guiones bajos.
 *
 * @param name - Nombre de la propiedad, o `undefined` si no se puede leer sin ejecutar.
 * @returns El nombre normalizado, o una cadena vacía.
 */
const normalized = (name: string | undefined): string => (name ?? '').toLowerCase().replace(/[-_]/gu, '');

/**
 * Lee el nombre de una propiedad de un objeto literal: identificador, texto o número.
 *
 * @param name - Nombre de la propiedad.
 * @returns El texto del nombre, o `undefined` si es calculado («[clave]»).
 */
function propertyName(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name) ? name.text : undefined;
}

/**
 * Indica si el destino de una asignación es una cabecera, un User-Agent o una URL.
 *
 * @param target - Lado izquierdo de la asignación.
 * @returns `true` para «x.userAgent = …», «headers.From = …», «headers['From'] = …» o «url = …».
 */
function requestTarget(target: ts.Expression): boolean {
  const left = withoutParentheses(target);
  if (ts.isIdentifier(left)) {
    return REQUEST_VARIABLE.test(left.text);
  }
  if (!ts.isPropertyAccessExpression(left) && !ts.isElementAccessExpression(left)) {
    return false;
  }
  const receiver = withoutParentheses(left.expression);
  const receiverName = ts.isIdentifier(receiver) ? receiver.text : undefined;
  return HEADER_NAMES.has(normalized(memberName(left))) || REQUEST_RECEIVER.test(receiverName ?? '');
}

/**
 * Devuelve el nombre de lo que se llama: el identificador («fetch») o el miembro («res.setHeader» → `setHeader`).
 *
 * @param callee - Expresión llamada o construida.
 * @returns El nombre, o `undefined` si no se puede leer sin ejecutar.
 */
function calleeName(callee: ts.Expression): string | undefined {
  const target = withoutParentheses(callee);
  if (ts.isIdentifier(target)) {
    return target.text;
  }
  return ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target) ? memberName(target) : undefined;
}

/**
 * Indica si una llamada o un `new` arma una petición con sus argumentos.
 *
 * @param call - Llamada o construcción que recibe el literal como argumento.
 * @returns `true` para `fetch`, `setHeader`, `new Headers`, `new URL` y similares, y para `set`/`append` sobre unas
 * cabeceras o unos parámetros de consulta («init.headers.set(…)», «url.searchParams.append(…)», «new HttpHeaders().set(…)»).
 */
function requestCall(call: ts.CallExpression | ts.NewExpression): boolean {
  const name = calleeName(call.expression);
  if (name === undefined) {
    return false;
  }
  if (ts.isNewExpression(call)) {
    return REQUEST_CONSTRUCTORS.has(name);
  }
  if (REQUEST_FUNCTIONS.has(name)) {
    return true;
  }
  const callee = withoutParentheses(call.expression);
  if (!RECEIVER_METHODS.has(name) || !ts.isPropertyAccessExpression(callee)) {
    return false;
  }
  // «new HttpHeaders().set(…)»: el receptor es la construcción misma.
  const target = withoutParentheses(callee.expression);
  if (ts.isNewExpression(target)) {
    return REQUEST_CONSTRUCTORS.has(calleeName(target.expression) ?? '');
  }
  const receiver = calleeName(target);
  return receiver !== undefined && REQUEST_RECEIVER.test(receiver);
}

/**
 * Decide si una frontera del árbol (asignación, variable, llamada u otra) recibe el valor como parte de una petición.
 *
 * @param parent - Primer nodo, subiendo desde el literal, que no conserva su valor.
 * @param current - Hijo de `parent` por el que llegó el valor.
 * @returns `true` si el valor es el lado derecho de una asignación a una cabecera o URL, el valor inicial de una
 * variable de una petición, o un argumento de una llamada que la arma.
 */
function boundaryIsRequest(parent: ts.Node, current: ts.Node): boolean {
  if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    return parent.right === current && requestTarget(parent.left);
  }
  if (ts.isVariableDeclaration(parent)) {
    return parent.initializer === current && ts.isIdentifier(parent.name) && REQUEST_VARIABLE.test(parent.name.text);
  }
  return (ts.isCallExpression(parent) || ts.isNewExpression(parent)) && requestCall(parent);
}

/**
 * Indica si un nodo deja pasar el valor del literal sin cambiarlo: envoltorios, objetos, listas, plantillas,
 * concatenaciones, valores por defecto y codificadores («encodeURIComponent(…)»).
 *
 * @param node - Padre del nodo por el que viene el valor.
 * @returns `true` si hay que seguir subiendo.
 */
const passesValue = (node: ts.Node): boolean =>
  PASS_THROUGH.has(node.kind) ||
  (ts.isBinaryExpression(node) && JOINING.has(node.operatorToken.kind)) ||
  (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ENCODERS.has(node.expression.text));

/**
 * Sube desde un literal por los nodos que conservan su valor y dice si termina en una petición.
 *
 * @param literal - Literal con un email.
 * @returns `true` si el valor llega a una propiedad de cabeceras o User-Agent, a una variable o asignación de una
 * petición, o a un argumento de una llamada que la arma.
 *
 * Complejidad: O(p); p = nodos que envuelven al literal hasta la primera frontera (sentencia, función o llamada).
 */
function reachesRequest(literal: ts.Node): boolean {
  let current = literal;
  let parent = literal.parent;
  while (!(ts.isPropertyAssignment(parent) && HEADER_NAMES.has(normalized(propertyName(parent.name))))) {
    if (!passesValue(parent)) {
      return boundaryIsRequest(parent, current);
    }
    current = parent;
    parent = parent.parent;
  }
  return parent.initializer === current;
}

/**
 * Indica si un nodo es un literal con un email que viaja en un User-Agent, una cabecera o una URL.
 *
 * @param node - Nodo del árbol, con `parent` armado.
 * @returns `true` si hay que informar `user-data-in-request`. `false` para todo nodo que no es un literal de texto
 * o de plantilla, para un literal sin email y para un enlace `mailto:`.
 *
 * Por qué: un email en un comentario, en un `Co-Authored-By` o en un dato que no arma una petición no sale de la
 * máquina, así que no se marca.
 *
 * Límite: no sigue el valor entre funciones ni entre variables con otro nombre; un email armado en ejecución no se ve.
 *
 * Complejidad: O(c + p); c = caracteres del literal y p = nodos que lo envuelven.
 */
export function privacyRule(node: ts.Node): boolean {
  const text = literalText(node);
  if (text === undefined || MAILTO.test(text) || !hasEmail(text.replace(/%40/giu, '@'))) {
    return false;
  }
  return mentionsUserAgent(text) || emailInUrl(text) || reachesRequest(node);
}
