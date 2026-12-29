// Reglas de texto de check:forbidden (001 T007, §28.3 #3 y #4, §28.5).
// Las expresiones se escriben con un escape Unicode o de punto en medio de la palabra («T\u004FDO», «console\.log»)
// para que el texto de este archivo no coincida consigo mismo: así el script se revisa a sí mismo sin excepciones.

export interface TextRule {
  readonly id: string;
  readonly pattern: RegExp;
  readonly extensions: ReadonlySet<string>;
  readonly message: string;
}

const SCRIPT_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs']);

// Código de cualquier lenguaje del repositorio (los marcadores de pendiente valen para todos).
export const CODE_EXTENSIONS: ReadonlySet<string> = new Set([
  ...SCRIPT_EXTENSIONS,
  '.html',
  '.css',
  '.scss',
  '.go',
  '.java',
  '.kt',
  '.kts',
  '.rs',
  '.proto',
  '.sh',
  '.bash',
  '.py',
]);

export const TEXT_RULES: readonly TextRule[] = [
  {
    id: 'pending-marker',
    // En mayúsculas a propósito: «todo» en minúsculas es una palabra común en los comentarios en castellano.
    pattern: /\b(?:T\u004FDO|F\u0049XME)\b/,
    extensions: CODE_EXTENSIONS,
    message:
      'marcador de pendiente prohibido en el código (§28.3 #3): resolvelo o registralo en documentation/IDEAS.md',
  },
  {
    id: 'focused-or-skipped-test',
    pattern: /\.(?:only|skip|skipIf|runIf|todo)\b(?=\s*[(.`])/,
    extensions: SCRIPT_EXTENSIONS,
    message: 'prueba enfocada, salteada o pendiente (§28.3 #4): ninguna prueba se saltea ni se aísla',
  },
  {
    id: 'console-log',
    pattern: /\bconsole\.log\b/,
    extensions: SCRIPT_EXTENSIONS,
    message: 'salida por consola prohibida: stdout es solo del protocolo (012 FR-005); usá el logger inyectado',
  },
  {
    id: 'ts-ignore',
    pattern: /@ts-(?:ign\u006Fre|noch\u0065ck)\b/,
    extensions: SCRIPT_EXTENSIONS,
    message: 'directiva que apaga el compilador de TypeScript: corregí el tipo en lugar de silenciarlo',
  },
  {
    id: 'unjustified-lint-suppression',
    // Vale si después de las reglas hay « -- <motivo>» en la misma línea (formato de descripción de ESLint).
    pattern: /\beslint-dis\u0061ble(?:-next-line|-line)?\b(?![^\n]*\s--\s*\S)/,
    extensions: SCRIPT_EXTENSIONS,
    message: 'desactivación de una regla de ESLint sin justificación: agregá « -- <motivo>» después de la regla',
  },
];
