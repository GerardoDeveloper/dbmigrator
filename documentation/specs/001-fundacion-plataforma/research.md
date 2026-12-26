# Investigación y decisiones: stack, compatibilidad de SO y alternativas

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §2 (líneas 94–139); §3 (líneas 143–166).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 2. STACK TECNOLÓGICO Y DECISIONES

### 2.1 Stack elegido (principal)

| Capa | Tecnología | Requisito de versión y criterio |
|---|---|---|
| Runtime de herramientas | **Node.js 24.21.0 LTS (Krypton)** | Es la última LTS publicada en nodejs.org al 05/10/2026. Fijar en `.nvmrc`, `.node-version`, CI y `engines`. No usar Node 26 porque figura como Current, no LTS. [web:7] |
| Runtime embebido | **Node.js provisto por Electron** | Electron estable 44.x integra Node 24.x; verificar la versión exacta tras cada actualización. [web:27][web:37] |
| Lenguaje | **TypeScript 7.0.2 estable** | Versión estable más reciente publicada al momento de esta revisión; fijar exacta y actualizar solo mediante PR con CI completa. [web:22] |
| Shell desktop | **Electron 44.6.0 estable** | Último build estable disponible al 05/10/2026; nunca usar alpha, beta o nightly en releases. [web:27] |
| Build | `electron-vite` + Vite | Entradas separadas para main, engine-host, preload y renderer Angular |
| UI/UX | **Angular 22.x** + Angular CDK/Material | Angular 22 es la línea más reciente; está en estado Active. Angular 21 permanece en LTS, pero no se elige porque el requisito pide la versión más reciente de LTS/estable: usar Angular 22 con política de actualización trimestral y fijación exacta. [web:2] |
| Estado UI | **NgRx Signals** (`@ngrx/signals`) | Stores por feature, estado inmutable y efectos explícitos; no usar estado global mutable |
| Formularios | Angular Reactive Forms tipados + Zod en bordes | Formularios dinámicos derivados del manifest del plugin |
| Componentes | Angular Material/CDK + estilos propios | Accesibilidad WCAG 2.2 AA, RTL preparado, sin depender de CDN |
| Tablas grandes | CDK Virtual Scroll | Nunca renderizar miles de filas simultáneamente |
| Validación | Zod 4 | Contratos compartidos y validación de IPC/protocolo |
| Logging | `pino` + rotación | Redacción obligatoria de secretos |
| Persistencia local | `better-sqlite3` | App DB y TraceStore separados |
| Cifrado de secretos | Electron `safeStorage` + fallback AES-256-GCM/scrypt | Ver Sección 10 |
| Tests | Vitest, fast-check, Stryker, Angular Testing Library, Playwright, axe, Docker, Toxiproxy | Cobertura por función y contract tests |
| Empaquetado | `electron-builder` | NSIS/MSI/portable para Windows; AppImage/deb/rpm para Linux |
| Calidad | ESLint flat config, `typescript-eslint`, Angular ESLint, Prettier, Husky, dependency-cruiser, knip | Cero warnings en CI |
| i18n | `@angular/localize` | Español por defecto, inglés preparado |

**Decisión tecnológica:** la interfaz se implementa con Angular 22, Angular Material/CDK, NgRx Signals, Reactive Forms tipados y Angular Localize. React, JSX, `@tabler/icons-react` y cualquier dependencia React están prohibidos. Angular Material/CDK y NgRx Signals son obligatorios en el renderer.

**Política de actualización:** las versiones se fijan exactas en `package.json` y `package-lock.json`. Un script `scripts/check-upstream-versions.ts` consulta únicamente durante una tarea explícita de actualización las páginas oficiales de Node.js, Angular, TypeScript y Electron; genera un ADR con fecha, versiones verificadas y compatibilidad. El build reproducible no depende de consultar Internet.

### 2.2 Alternativas evaluadas (sugerencia de lenguajes más eficientes)

| Opción | Ventajas | Desventajas | Veredicto |
|---|---|---|---|
| **Electron + Node/TS (elegido)** | Cumple el requisito; drivers maduros para todos los motores; una sola base de código | Binario pesado (~100–150 MB), más RAM | **Opción por defecto** |
| **Tauri 2 (Rust) + UI React/TS** | Binario pequeño (~10 MB), menos RAM, Rust muy eficiente para streaming y transformaciones | Drivers Rust para Oracle/MSSQL menos maduros (`tiberius`, `oracle`), curva de aprendizaje | Recomendado si el rendimiento y tamaño son críticos |
| **Go + Wails (UI React/TS)** | Excelente concurrencia (goroutines), binario único, drivers SQL maduros (`pgx`, `go-mssqldb`, `go-ora`, `go-sql-driver/mysql`) | Segundo lenguaje para el equipo | Muy buena alternativa para el motor de migración |
| **Híbrido: Electron + sidecar en Go/Rust** | UI en TS, motor de alto rendimiento nativo | Mayor complejidad de build y IPC | Evolución futura (v2) si los benchmarks lo justifican |

**Decisión:** implementar todo en Node/TS, pero diseñar `src/domain`, `src/application` y `src/plugins` **desacoplados de Electron** detrás de la interfaz `MigrationEngine` (Sección 9), para poder reemplazarlo por un sidecar Go/Rust sin tocar la UI.

### 2.3 Versionado de dependencias
- **Runtime real y de herramientas:** Node.js `24.21.0` es obligatorio en `.nvmrc`, `.node-version`, `engines`, CI y herramientas. Electron `44.6.0` define el Node embebido; la Fase 0 debe verificar con el binario y tipos instalados su versión exacta. Si no cumple los requisitos del proyecto, detener la implementación y registrar un ADR. Node.js 22 no está permitido.
- Usar la última versión estable de cada paquete al momento de iniciar el proyecto.
- Fijar versiones exactas en `package.json` (sin `^`) y commitear `package-lock.json`.
- Habilitar Renovate o Dependabot.
- `npm audit --omit=dev` debe quedar sin vulnerabilidades altas/críticas.

## 3. COMPATIBILIDAD DE SISTEMAS OPERATIVOS

> Aclaración importante: "todas las versiones" de Windows y Linux no es técnicamente alcanzable con ningún runtime moderno con soporte de seguridad. Se define la matriz realista más amplia posible.

### 3.1 Windows
- **Soportado:** Windows 10 (1809+) y Windows 11, x64 y ARM64. Windows Server 2016/2019/2022/2025.
- **No soportado:** Windows 7, 8 y 8.1 (Electron dejó de soportarlos desde la v23; Node 20+ tampoco los soporta oficialmente).
- Si se requiere Windows 7/8: documentar como **build legacy separado** con Electron 22 (sin parches de seguridad) — **no recomendado**, solo bajo pedido explícito.

### 3.2 Linux
- **Soportado:** distribuciones con **glibc ≥ 2.28** aprox. (Ubuntu 20.04+, Debian 10+, Fedora 32+, RHEL/Rocky/Alma 8+, openSUSE Leap 15.3+, Linux Mint 20+, Arch y derivadas). x64 y ARM64.
- Formatos: **AppImage** (universal), **.deb**, **.rpm**. Opcional: Flatpak.
- Distros con musl (Alpine): no soportadas por Electron oficial.
- Wayland y X11: soportar ambos (`--ozone-platform-hint=auto`).
- Si no hay keyring disponible (libsecret/kwallet), `safeStorage` cae a cifrado débil (`basic_text`): **detectarlo** con `safeStorage.getSelectedStorageBackend()` y en ese caso exigir **contraseña maestra** (Sección 10.3).

### 3.3 Reglas de código multiplataforma (obligatorias)
- Rutas: siempre `path.join` / `path.resolve`; nunca concatenar con `/` o `\\`.
- Directorios de la app: `app.getPath('userData')`, `app.getPath('logs')`, `app.getPath('temp')`.
- Finales de línea: `.gitattributes` con `* text=auto eol=lf`.
- Nombres de archivo: sanitizar (sin `<>:"/\|?*`, sin nombres reservados de Windows como `CON`, `NUL`).
- No usar comandos de shell (`exec`, `spawn` con shell). Si es imprescindible, `spawn` con `shell: false` y argumentos en array.
- Módulos nativos (`better-sqlite3`): usar `@electron/rebuild` vía `electron-builder install-app-deps` en `postinstall`. Compilar en CI por cada SO/arquitectura.
- Probar en CI sobre `windows-latest` y `ubuntu-latest` (y ubuntu 20.04/22.04 en contenedor para glibc antigua).
