// Vitest para Stryker (001 T034, 015 T010): la configuración del repositorio sin tests/unit/tooling/. Esas pruebas
// revisan scripts/ y el repositorio entero (compilan el árbol, leen docker/ y documentation/), no el código que se muta,
// y dentro del sandbox de Stryker ven una copia incompleta e instrumentada. Ninguna importa código del backend: lo
// comprueba tests/unit/tooling/mutation-config.test.ts. Las demás pruebas, y los proyectos, quedan iguales.
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import base from './vitest.config.ts';

export default defineConfig(
  mergeConfig(base, { test: { exclude: [...configDefaults.exclude, 'tests/unit/tooling/**'] } }),
);
