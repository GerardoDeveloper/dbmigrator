// Muestras de código prohibido para las pruebas de check:forbidden. Se escriben con escapes Unicode («\u0044»)
// para que el texto de este archivo no tenga los patrones: check:forbidden revisa tests/ sin excepciones y estas
// muestras solo existen ya decodificadas, en los árboles temporales de las pruebas.
export const SAMPLES = {
  pendingUpper: '// T\u004FDO: completar\n',
  fixme: '// F\u0049XME revisar\n',
  focusedIt: "it\u002Eonly('x', () => {});\n",
  skippedDescribe: "describe\u002Eskip('x', () => {});\n",
  skipIf: "it\u002EskipIf(true)('x', () => {});\n",
  todoTest: "test\u002Etodo('x');\n",
  consoleLog: "console\u002Elog('x');\n",
  tsIgnore: '// @ts-ign\u006Fre\nconst x = 1;\n',
  tsNocheck: '// @ts-noch\u0065ck\n',
  unjustifiedDisable: '// eslint-dis\u0061ble-next-line no-console\n',
  justifiedDisable: '// eslint-dis\u0061ble-next-line no-console -- el CLI escribe su ayuda en stdout\n',
} as const;
