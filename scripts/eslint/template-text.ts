// Texto visible escrito en una plantilla de Angular (010 FR-003, NC-001.6): las piezas de la regla `dbm/no-literal-text`
// que leen plantillas y expresiones con el parser de @angular/compiler, nunca con expresiones regulares (L-010). La regla
// (no-literal-text.ts) las usa para las plantillas en línea, los `.html` y los metadatos `host`.
import {
  AST,
  ASTWithSource,
  Binary,
  BindingPipe,
  Conditional,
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
  TaggedTemplateLiteral,
  TemplateLiteral,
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
]);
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
  const words = name.replace(/^attr\./u, '').split(WORD_BREAK);
  return TEXT_WORDS.has((words.at(-1) ?? '').toLowerCase());
}

/**
 * Textos escritos que forman parte del valor del propio nodo: un literal de cadena, las partes fijas de una
 * interpolación o de un literal de plantilla.
 *
 * @param ast - Nodo de la expresión.
 * @returns Los textos del nodo; vacío si el nodo no tiene texto propio.
 */
function ownTexts(ast: AST): readonly string[] {
  if (ast instanceof LiteralPrimitive) {
    return typeof ast.value === 'string' ? [ast.value] : [];
  }
  if (ast instanceof Interpolation) {
    return ast.strings;
  }
  if (ast instanceof TemplateLiteral) {
    return ast.elements.map((element) => element.text);
  }
  return [];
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

/**
 * Textos con letras que una expresión puede mostrar.
 *
 * @param root - Expresión a revisar (con su envoltorio `ASTWithSource` o sin él).
 * @param out - Lista donde se agrega cada texto, con el inicio del nodo que lo tiene.
 * Complejidad: O(e) en tiempo y memoria; e = nodos de la expresión.
 */
function expressionTexts(root: AST, out: LiteralText[]): void {
  const pending: AST[] = [root];
  for (let ast = pending.pop(); ast !== undefined; ast = pending.pop()) {
    for (const text of ownTexts(ast)) {
      if (hasLetters(text)) {
        out.push({ offset: ast.sourceSpan.start, text });
      }
    }
    for (const child of visibleChildren(ast)) {
      pending.push(child);
    }
  }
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
   * Revisa el valor de un `@let`, que la plantilla puede mostrar después.
   *
   * @param declaration - Declaración `@let`.
   */
  override visitLetDeclaration(declaration: TmplAstLetDeclaration): void {
    this.addExpression(declaration.value);
  }

  /**
   * Revisa los atributos y enlaces de texto de un elemento o componente, y sigue con sus hijos.
   *
   * @param element - Elemento de la plantilla.
   */
  override visitElement(element: TmplAstElement): void {
    this.addAttributes(element.attributes, element.inputs);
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
      if (isTextName(input.name)) {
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
    expressionTexts(ast, texts);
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
  const parsed = parseTemplate(template, file, { preserveWhitespaces: false });
  const visitor = new LiteralTextVisitor();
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
  expressionTexts(parsed, texts);
  return { texts, errors: parsed.errors.map((error) => error.msg) };
}
