// Texto visible escrito en una plantilla de Angular (010 FR-003, NC-001.6): las piezas de la regla `dbm/no-literal-text`
// que leen plantillas y expresiones con el parser de @angular/compiler, nunca con expresiones regulares (L-010). La regla
// (no-literal-text.ts) las usa para las plantillas en línea, los `.html` y los metadatos `host`.
import {
  AST,
  ASTWithSource,
  Binary,
  BindingPipe,
  Conditional,
  ImplicitReceiver,
  Interpolation,
  Lexer,
  LiteralArray,
  LiteralMap,
  LiteralPrimitive,
  NonNullAssert,
  ParenthesizedExpression,
  ParseLocation,
  ParseSourceFile,
  ParseSourceSpan,
  Parser,
  PropertyRead,
  TaggedTemplateLiteral,
  TemplateLiteral,
  ThisReceiver,
  TmplAstRecursiveVisitor,
  parseTemplate,
  tmplAstVisitAll,
  type TmplAstBoundAttribute,
  type TmplAstBoundText,
  type TmplAstElement,
  type TmplAstIcu,
  type TmplAstLetDeclaration,
  type TmplAstTemplate,
  type TmplAstText,
  type TmplAstTextAttribute,
} from '@angular/compiler';

/** Un texto visible escrito en la plantilla: dónde empieza (desde el inicio de la plantilla) y qué dice. */
export interface LiteralText {
  readonly offset: number;
  readonly text: string;
}

/** Lo que devuelve la lectura de una plantilla: los textos escritos y los errores del parser. */
export interface TemplateTexts {
  readonly texts: readonly LiteralText[];
  readonly errors: readonly string[];
}

// Lista blanca de símbolos y números: un texto pasa si no tiene ninguna letra (categoría Unicode L). Así pasan «·», «—»,
// «→», «%», «12», «×» o «…», y cae todo lo que tenga una palabra en cualquier alfabeto.
const LETTER = /\p{L}/u;
// Operadores cuyo resultado puede ser uno de sus operandos (o los dos pegados, con «+»): sus literales se ven.
const VALUE_OPERATORS: ReadonlySet<string> = new Set(['??', '||', '&&', '+']);
// Última palabra de un atributo o una entrada que muestra texto. Cubre `aria-label`, `[attr.aria-label]`, `ariaLabel`,
// `title`, `alt`, `placeholder`, `matTooltip` y las entradas de texto de los componentes propios (`skipLinkLabel`,
// `retryLabel`, `message`, `text`).
const TEXT_WORDS: ReadonlySet<string> = new Set([
  'label',
  'title',
  'alt',
  'placeholder',
  'tooltip',
  'message',
  'text',
  'description',
  'roledescription',
  'valuetext',
  'badge',
]);
// Entradas técnicas de Angular Material cuyo nombre termina en una palabra de `TEXT_WORDS` pero reciben una opción, no
// un texto: `floatLabel` de mat-form-field ('always' | 'auto'). Lista cerrada: una entrada nueva se agrega acá.
const TECHNICAL_INPUTS: ReadonlySet<string> = new Set(['floatLabel']);
// Propiedades del DOM que muestran su valor como contenido del elemento cuando se enlazan (`[textContent]="…"`).
const DOM_TEXT_PROPERTIES: ReadonlySet<string> = new Set(['textContent', 'innerText', 'innerHTML', 'outerHTML']);
// Tipos de `<input>` que dibujan su `value` como rótulo del botón.
const BUTTON_INPUT_TYPES: ReadonlySet<string> = new Set(['submit', 'button', 'reset']);
// Blancos de la fuente que se saltean para apuntar el aviso al texto (no incluye entidades como `&nbsp;`).
const SOURCE_BLANKS: ReadonlySet<string> = new Set([' ', '\t', '\n', '\r']);
// Cierre de una interpolación.
const INTERPOLATION_END = '}}';
// Separadores de palabras en un nombre: guion, punto, guion bajo o el paso a mayúscula de camelCase.
const WORD_BREAK = /[-._]|(?=\p{Lu})/u;
// El pipe de Transloco: su entrada es una clave del catálogo, no un texto.
const TRANSLATE_PIPE = 'transloco';

/**
 * Indica si un texto tiene alguna letra, es decir, si no está en la lista blanca de símbolos y números.
 *
 * @param text - Texto a revisar.
 * @returns `true` si tiene al menos una letra.
 */
export function hasLetters(text: string): boolean {
  return LETTER.test(text);
}

/**
 * Indica si un atributo, una entrada o un destino de `host` muestra texto al usuario.
 *
 * @param name - Nombre tal como se escribe (`aria-label`, `attr.title`, `skipLinkLabel`).
 * @returns `true` si su última palabra es una de `TEXT_WORDS`.
 */
export function isTextName(name: string): boolean {
  if (TECHNICAL_INPUTS.has(name)) {
    return false;
  }
  const words = name.replace(/^attr\./u, '').split(WORD_BREAK);
  return TEXT_WORDS.has((words.at(-1) ?? '').toLowerCase());
}

/**
 * Indica si un enlace (`[nombre]="…"`) muestra texto: por su nombre (ver `isTextName`) o porque es una propiedad del DOM
 * que dibuja el contenido del elemento.
 *
 * @param name - Nombre del destino del enlace, sin corchetes.
 * @returns `true` si el valor enlazado se muestra.
 */
export function isTextBinding(name: string): boolean {
  return DOM_TEXT_PROPERTIES.has(name) || isTextName(name);
}

/**
 * Inicio de lo que se ve de un tramo de la fuente: saltea los blancos del principio.
 *
 * @param source - Texto de la plantilla.
 * @param from - Inicio del tramo.
 * @returns El primer índice desde `from` que no es un blanco.
 * Complejidad: O(b); b = blancos salteados.
 */
function skipBlanks(source: string, from: number): number {
  let index = from;
  while (index < source.length && SOURCE_BLANKS.has(source.charAt(index))) {
    index += 1;
  }
  return index;
}

/**
 * Partes fijas de una interpolación con el inicio de cada una en la fuente: la primera arranca con la interpolación y
 * cada siguiente después del `}}` de la expresión anterior.
 *
 * Porqué desde la fuente y no desde el largo del texto: las entidades (`&nbsp;`) cambian el largo al decodificarse.
 *
 * @param ast - Interpolación.
 * @param source - Texto de la plantilla (o de la expresión), en el que están medidos los inicios.
 * @returns Un texto por parte fija, con su inicio.
 * Complejidad: O(c); c = largo de la interpolación.
 */
function interpolationTexts(ast: Interpolation, source: string): LiteralText[] {
  return ast.strings.map((text, index) => {
    const previous = ast.expressions[index - 1];
    const end = previous === undefined ? -1 : source.indexOf(INTERPOLATION_END, previous.sourceSpan.end);
    const start = end < 0 ? ast.sourceSpan.start : end + INTERPOLATION_END.length;
    return { offset: skipBlanks(source, start), text };
  });
}

/**
 * Textos escritos que forman parte del valor del propio nodo: un literal de cadena, las partes fijas de una
 * interpolación o de un literal de plantilla, cada uno con su inicio.
 *
 * @param ast - Nodo de la expresión.
 * @param source - Texto en el que están medidos los inicios.
 * @returns Los textos del nodo; vacío si el nodo no tiene texto propio.
 */
function ownTexts(ast: AST, source: string): readonly LiteralText[] {
  if (ast instanceof LiteralPrimitive) {
    return typeof ast.value === 'string' ? [{ offset: ast.sourceSpan.start, text: ast.value }] : [];
  }
  if (ast instanceof Interpolation) {
    return interpolationTexts(ast, source);
  }
  if (ast instanceof TemplateLiteral) {
    return ast.elements.map((element) => ({ offset: element.sourceSpan.start, text: element.text }));
  }
  return [];
}

/**
 * Nombre de una lectura de variable de la plantilla (`{{ titulo }}`), si lo es: una lectura sin receptor escrito, que
 * puede ser un `@let`. `this.titulo` lee la clase y no cuenta.
 *
 * @param ast - Nodo de la expresión.
 * @returns El nombre leído, o `undefined`.
 */
function templateRead(ast: AST): string | undefined {
  const implicit =
    ast instanceof PropertyRead && ast.receiver instanceof ImplicitReceiver && !(ast.receiver instanceof ThisReceiver);
  return implicit ? ast.name : undefined;
}

/**
 * Indica si un nodo es el envoltorio de una expresión con su fuente.
 *
 * Porqué una guarda: `instanceof` sobre la clase genérica estrecha a `ASTWithSource<any>`; la guarda la deja en
 * `ASTWithSource<AST>`, que es lo que siempre envuelve.
 *
 * @param ast - Nodo de la expresión.
 * @returns `true` si es un `ASTWithSource`.
 */
function isWithSource(ast: AST): ast is ASTWithSource {
  return ast instanceof ASTWithSource;
}

/**
 * Hijos de un nodo cuyo valor puede llegar a verse: las ramas de un `?:`, los operandos de `??`, `||`, `&&` y `+`, lo
 * que envuelven paréntesis y `!`, la entrada de un pipe, y los elementos de arreglos y objetos literales.
 *
 * Porqué no todos los hijos: la condición de un `?:`, los argumentos de una llamada, la clave de un acceso o los
 * operandos de una comparación no se muestran. Del pipe de Transloco, la entrada es una clave y solo se miran los
 * parámetros del mensaje (su primer argumento), que sí se muestran.
 *
 * @param ast - Nodo de la expresión.
 * @returns Los hijos que hay que seguir revisando.
 */
function visibleChildren(ast: AST): readonly AST[] {
  if (isWithSource(ast)) {
    return [ast.ast];
  }
  if (ast instanceof Conditional) {
    return [ast.trueExp, ast.falseExp];
  }
  if (ast instanceof Binary) {
    return VALUE_OPERATORS.has(ast.operation) ? [ast.left, ast.right] : [];
  }
  if (ast instanceof ParenthesizedExpression || ast instanceof NonNullAssert) {
    return [ast.expression];
  }
  if (ast instanceof BindingPipe) {
    return ast.name === TRANSLATE_PIPE ? ast.args.slice(0, 1) : [ast.exp];
  }
  return collectionChildren(ast);
}

/**
 * Hijos visibles de las expresiones que agrupan otras: interpolaciones, literales de plantilla, arreglos y objetos.
 *
 * @param ast - Nodo de la expresión.
 * @returns Los hijos; vacío para una lectura, una llamada o cualquier otro nodo.
 */
function collectionChildren(ast: AST): readonly AST[] {
  if (ast instanceof Interpolation || ast instanceof TemplateLiteral || ast instanceof LiteralArray) {
    return ast.expressions;
  }
  if (ast instanceof TaggedTemplateLiteral) {
    return [ast.template];
  }
  if (ast instanceof LiteralMap) {
    return ast.values;
  }
  return [];
}

/** Lo que necesita la lectura de una expresión además del nodo: la fuente y los textos de los `@let` ya leídos. */
interface ExpressionScope {
  readonly source: string;
  readonly lets: ReadonlyMap<string, readonly LiteralText[]>;
}

/**
 * Textos con letras que una expresión puede mostrar, también los de un `@let` que la expresión muestra por su nombre.
 *
 * @param root - Expresión a revisar (con su envoltorio `ASTWithSource` o sin él).
 * @param scope - Fuente de la plantilla y textos de los `@let` declarados.
 * @param out - Lista donde se agrega cada texto, con su inicio.
 * Complejidad: O(e + t) en tiempo y O(e) en memoria; e = nodos de la expresión, t = textos de los `@let` que lee.
 */
function expressionTexts(root: AST, scope: ExpressionScope, out: LiteralText[]): void {
  const pending: AST[] = [root];
  for (let ast = pending.pop(); ast !== undefined; ast = pending.pop()) {
    for (const found of ownTexts(ast, scope.source)) {
      if (hasLetters(found.text)) {
        out.push(found);
      }
    }
    const read = templateRead(ast);
    for (const found of read === undefined ? [] : (scope.lets.get(read) ?? [])) {
      out.push(found);
    }
    for (const child of visibleChildren(ast)) {
      pending.push(child);
    }
  }
}

/**
 * Indica si un elemento es un `<input>` de tipo botón (`submit`, `button` o `reset`), que muestra su `value`.
 *
 * @param element - Elemento de la plantilla.
 * @returns `true` si el `type` fijo es de botón; un `type` enlazado no se sigue.
 */
function isButtonInput(element: TmplAstElement): boolean {
  const type = element.attributes.find((attribute) => attribute.name === 'type')?.value.toLowerCase();
  return element.name === 'input' && type !== undefined && BUTTON_INPUT_TYPES.has(type);
}

/**
 * Visitante que junta los textos escritos de una plantilla, también dentro de `@if`, `@for`, `@switch` y `@defer`.
 *
 * Patrón: Visitor, porque el árbol de plantillas de Angular ya lo ofrece (`TmplAstRecursiveVisitor`), igual que en el
 * control de estilos (`tests/unit/tooling/template-styles.ts`).
 */
class LiteralTextVisitor extends TmplAstRecursiveVisitor {
  /** Textos por inicio: un `*ngIf` repite los atributos de su elemento en el `<ng-template>` que lo envuelve. */
  readonly found = new Map<number, string>();
  /** Textos de cada `@let` por nombre: se informan recién donde la plantilla muestra ese nombre. */
  private readonly lets = new Map<string, readonly LiteralText[]>();
  /** Fuente y `@let` que reciben las expresiones. */
  private readonly scope: ExpressionScope;

  /**
   * Crea el visitante de una plantilla.
   *
   * @param source - Texto de la plantilla, en el que están medidos los inicios de los nodos.
   */
  constructor(source: string) {
    super();
    this.scope = { source, lets: this.lets };
  }

  /**
   * Revisa un nodo de texto fijo.
   *
   * @param text - Nodo de texto.
   */
  override visitText(text: TmplAstText): void {
    this.addText(text.sourceSpan.start.offset, text.value);
  }

  /**
   * Revisa una interpolación de texto (`Total: {{ n }}`): las partes fijas y los literales que puede mostrar.
   *
   * @param text - Nodo de texto con interpolación.
   */
  override visitBoundText(text: TmplAstBoundText): void {
    this.addExpression(text.value);
  }

  /**
   * Marca un mensaje ICU escrito en la plantilla: sin `i18n`, Angular lo descarta, y su lugar es el catálogo.
   *
   * @param icu - Nodo ICU.
   */
  override visitIcu(icu: TmplAstIcu): void {
    this.found.set(icu.sourceSpan.start.offset, icu.sourceSpan.toString());
  }

  /**
   * Guarda los textos del valor de un `@let` sin informarlos: cuentan solo si la plantilla muestra ese nombre (como en
   * `{{ titulo }}`), no si lo pasa al pipe de Transloco como clave.
   *
   * @param declaration - Declaración `@let`.
   */
  override visitLetDeclaration(declaration: TmplAstLetDeclaration): void {
    const texts: LiteralText[] = [];
    expressionTexts(declaration.value, this.scope, texts);
    this.lets.set(declaration.name, texts);
  }

  /**
   * Revisa los atributos y enlaces de texto de un elemento o componente, y sigue con sus hijos.
   *
   * @param element - Elemento de la plantilla.
   */
  override visitElement(element: TmplAstElement): void {
    this.addAttributes(element.attributes, element.inputs);
    if (isButtonInput(element)) {
      this.addButtonValue(element);
    }
    super.visitElement(element);
  }

  /**
   * Revisa los atributos y enlaces de texto de un `<ng-template>`, y sigue con sus hijos.
   *
   * @param template - Nodo de plantilla.
   */
  override visitTemplate(template: TmplAstTemplate): void {
    this.addAttributes(template.attributes, template.inputs);
    super.visitTemplate(template);
  }

  /**
   * Junta los atributos fijos y los enlaces cuyo nombre muestra texto (ver `isTextName`).
   *
   * @param attributes - Atributos fijos del nodo.
   * @param inputs - Enlaces del nodo.
   */
  private addAttributes(attributes: readonly TmplAstTextAttribute[], inputs: readonly TmplAstBoundAttribute[]): void {
    for (const attribute of attributes) {
      if (isTextName(attribute.name)) {
        this.addText((attribute.valueSpan ?? attribute.sourceSpan).start.offset, attribute.value);
      }
    }
    for (const input of inputs) {
      if (isTextBinding(input.name)) {
        this.addExpression(input.value);
      }
    }
  }

  /**
   * Junta el `value` fijo o enlazado de un `<input>` que dibuja su valor como rótulo de botón.
   *
   * @param element - Elemento `<input>` de tipo botón.
   */
  private addButtonValue(element: TmplAstElement): void {
    for (const attribute of element.attributes) {
      if (attribute.name === 'value') {
        this.addText((attribute.valueSpan ?? attribute.sourceSpan).start.offset, attribute.value);
      }
    }
    for (const input of element.inputs) {
      if (input.name === 'value') {
        this.addExpression(input.value);
      }
    }
  }

  /**
   * Guarda un texto fijo si tiene letras.
   *
   * @param offset - Inicio del texto en la plantilla.
   * @param text - Texto.
   */
  private addText(offset: number, text: string): void {
    if (hasLetters(text)) {
      this.found.set(offset, text);
    }
  }

  /**
   * Guarda los textos que una expresión puede mostrar.
   *
   * @param ast - Expresión.
   */
  private addExpression(ast: AST): void {
    const texts: LiteralText[] = [];
    expressionTexts(ast, this.scope, texts);
    for (const { offset, text } of texts) {
      this.found.set(offset, text);
    }
  }
}

/**
 * Textos visibles escritos en una plantilla de Angular.
 *
 * @param template - Texto de la plantilla.
 * @param file - Nombre del archivo, para los errores del parser.
 * @returns Los textos en orden de aparición y los errores del parser (una plantilla ilegible no se da por buena).
 * Complejidad: O(c log c) en tiempo y O(c) en memoria; c = largo de la plantilla (el orden final es sobre los textos).
 */
export function templateTexts(template: string, file: string): TemplateTexts {
  // Con los blancos tal cual: si Angular los colapsa, los inicios de las expresiones dejan de coincidir con la fuente.
  const parsed = parseTemplate(template, file, { preserveWhitespaces: true });
  const visitor = new LiteralTextVisitor(template);
  tmplAstVisitAll(visitor, parsed.nodes);
  const texts = [...visitor.found].map(([offset, text]) => ({ offset, text })).sort((a, b) => a.offset - b.offset);
  return { texts, errors: (parsed.errors ?? []).map((error) => error.msg) };
}

/**
 * Textos visibles de la expresión de un enlace de `host` (`'[attr.aria-label]': "'Cerrar'"`).
 *
 * @param expression - Texto de la expresión.
 * @param file - Nombre del archivo, para los errores del parser.
 * @returns Los textos, con su inicio dentro de la expresión, y los errores del parser.
 * Complejidad: O(c); c = largo de la expresión.
 */
export function bindingTexts(expression: string, file: string): TemplateTexts {
  const start = new ParseLocation(new ParseSourceFile(expression, file), 0, 0, 0);
  const parsed = new Parser(new Lexer()).parseBinding(expression, new ParseSourceSpan(start, start), 0);
  const texts: LiteralText[] = [];
  expressionTexts(parsed, { source: expression, lets: new Map() }, texts);
  return { texts, errors: parsed.errors.map((error) => error.msg) };
}
