// lint-staged (001 T004, §25.2): en el pre-commit, ESLint y Prettier sobre los archivos tocados y el typecheck
// completo una vez (tsc no compila archivos sueltos con la configuración del proyecto).
const config = {
  '*.{ts,mts,cts,js,mjs,cjs}': ['eslint --max-warnings=0', 'prettier --check'],
  '*.json': ['prettier --check'],
  /**
   * Devuelve el typecheck completo, que lint-staged corre una sola vez por commit y no por archivo.
   *
   * @returns El comando `npm run typecheck`. Ignora los archivos preparados: `tsc` no compila archivos sueltos con la
   * configuración del proyecto.
   */
  '*.{ts,mts,cts}': () => 'npm run typecheck',
};

export default config;
