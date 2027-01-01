# Quickstart: validación de la Fundación de la plataforma

Escenarios clave para validar la feature 001 (no son instrucciones de uso del producto final).

## Prerrequisitos
- Node.js de herramientas según `.nvmrc` (24.21.0 en el spec; ver NC-001.1) y Docker para integración.
- `npm ci` y la toolchain de Rust; los sidecars Node y Go se descargan con hash fijado (feature 012).
- La validación se hace en Docker: `make verify`.
- `npm run dev`, `npm run test:e2e` y `npm run dist:*` todavía no funcionan: solo avisan qué tarea falta. Los escenarios 1, 6 y 7 se validan cuando esas tareas estén hechas.

## Escenario 1 — El esqueleto arranca
1. `npm run dev` → se abre la ventana principal.
2. En los logs `engine-*.log` aparece un *heartbeat* cada ~2 s.
3. Resultado esperado: SC-001.

## Escenario 2 — La arquitectura se hace cumplir sola
1. Agregar temporalmente en `src/backend/domain/…` un `import '@tauri-apps/api'` o un driver.
2. `npm run depcruise` y `npm run lint` → ambos deben **fallar** con la regla violada.
3. Revertir el cambio.

## Escenario 3 — Las prohibiciones se automatizan
1. Agregar `// TODO`, `console.log`, `.only` o `@ts-ignore` en `src/` o `tests/`.
2. `npm run check:forbidden` → debe fallar.

## Escenario 4 — Inventario de tests
1. Exportar una función sin test.
2. `npm run test:inventory` → falla y la lista en `documentation/TEST_MATRIX.md`.

## Escenario 5 — Aislamiento del motor
1. Con la app corriendo, terminar el proceso motor (SIGKILL).
2. La UI y main siguen vivos; el supervisor registra el evento.

## Escenario 6 — Hardening
1. `npm run test:e2e` incluye la tabla FR-004 de la feature 012 y la ausencia de `require`/`process` en el WebView.

## Escenario 7 — Empaquetado
1. `npm run dist:win` / `npm run dist:linux` → instaladores generados; hashes SHA-256 publicados.
2. Smoke test: instalar, arrancar, ejecutar un Run de prueba, desinstalar.

## Escenario 8 — Ciclo de vida
1. Lanzar una segunda instancia → enfoca la primera.
2. Simular una migración de esquema de App DB que falle → diálogo claro y base intacta (`*.bak-<versión>`).
